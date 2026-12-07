import { publishedContentPointer } from '../content/release';
import { servedRelease } from './pageMaintenance';
import {
  isRunCommit, STORY_MAP_FOLLOW_MS, STORY_MAP_RUN_TITLE, STORY_MAP_STAGES, storyMapPhase,
  type ImportRun, type ImportsHead, type StoryMapRefreshStatus,
} from './storyMapRefresh';

/*
 * The GitHub side of the admin's story map refresh, server only. Calls go to
 * arkpedia/arkpedia-data's import workflow and branches, and to arkpedia/arkpedia's
 * prepare-content.yml workflow, with ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN (a fine-grained token
 * with Actions read/write + Contents read on arkpedia/arkpedia-data, and Actions read/write on
 * arkpedia/arkpedia). The workflows, refs and inputs are fixed here: the admin chooses nothing but
 * "now".
 */

const DATA = 'repos/arkpedia/arkpedia-data';
const WORKFLOW = `${DATA}/actions/workflows/import.yml`;
const APP = 'repos/arkpedia/arkpedia';
const COMPILE_WORKFLOW = `${APP}/actions/workflows/prepare-content.yml`;

export class StoryMapRefreshError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Request = typeof fetch;
interface RawRun {
  id: number; display_title?: string; name?: string; status: string; conclusion: string | null; html_url: string;
  created_at: string; updated_at: string; run_started_at?: string | null; event?: string;
}

export function storyMapGitHub(token: string, request: Request = fetch) {
  async function call(path: string, init?: RequestInit): Promise<Response> {
    if (!path.startsWith(DATA + '/') && !path.startsWith(APP + '/')) throw Error('Unexpected repository.');
    const response = await request('https://api.github.com/' + path, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json', 'user-agent': 'arkpedia-story-map-refresh',
        'x-github-api-version': '2022-11-28', authorization: 'Bearer ' + token,
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
      },
      redirect: 'manual', signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new StoryMapRefreshError(response.status, 'GitHub returned HTTP ' + response.status + '.');
    return response;
  }
  const json = async <T>(path: string) => (await call(path)).json() as Promise<T>;
  const toRun = (raw: RawRun): ImportRun => ({
    id: raw.id, title: raw.display_title ?? raw.name ?? '', status: raw.status, conclusion: raw.conclusion,
    url: raw.html_url, createdAt: raw.created_at, updatedAt: raw.updated_at, startedAt: raw.run_started_at ?? null,
  });

  return {
    /** The latest run this button started, and any import running now. */
    async runs() {
      const { workflow_runs: raw = [] } = await json<{ workflow_runs?: RawRun[] }>(`${WORKFLOW}/runs?per_page=30`);
      const runs = raw.map(toRun);
      const mine = raw.find(run => run.event === 'workflow_dispatch' && (run.display_title ?? '') === STORY_MAP_RUN_TITLE);
      return { run: mine ? toRun(mine) : null, active: runs.filter(run => run.status !== 'completed') };
    },
    /** Recent prepare-content.yml runs on arkpedia/arkpedia main. Degrades gracefully if the token lacks access. */
    async compileRuns(): Promise<{ configured: boolean; runs: ImportRun[]; active: ImportRun | null }> {
      try {
        const { workflow_runs: raw = [] } = await json<{ workflow_runs?: RawRun[] }>(`${COMPILE_WORKFLOW}/runs?branch=main&per_page=10`);
        const runs = raw.map(toRun);
        return { configured: true, runs, active: runs.find(run => run.status !== 'completed') ?? null };
      } catch (error) {
        if (error instanceof StoryMapRefreshError && [401, 403, 404].includes(error.status)) {
          return { configured: false, runs: [], active: null };
        }
        throw error;
      }
    },
    async importsHead(): Promise<ImportsHead | null> {
      try {
        const branch = await json<{ commit: { sha: string; commit: { message: string; committer?: { date?: string } } } }>(`${DATA}/branches/imports`);
        return { sha: branch.commit.sha, message: branch.commit.commit.message, committedAt: branch.commit.commit.committer?.date ?? '' };
      } catch (error) {
        if (error instanceof StoryMapRefreshError && error.status === 404) return null;
        throw error;
      }
    },
    /** Whether `revision` (the data commit a release was compiled from) contains `commit`. */
    async contains(revision: string, commit: string) {
      if (!/^[a-f0-9]{40}$/.test(revision) || !/^[a-f0-9]{40}$/.test(commit)) return false;
      if (revision === commit) return true;
      const compared = await json<{ status?: string }>(`${DATA}/compare/${commit}...${revision}?per_page=1`);
      return compared.status === 'ahead' || compared.status === 'identical';
    },
    async dispatch() {
      await call(`${WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { stages: STORY_MAP_STAGES } }) });
    },
    async dispatchCompile() {
      await call(`${COMPILE_WORKFLOW}/dispatches`, {
        method: 'POST',
        body: JSON.stringify({
          ref: 'main',
          inputs: { data_ref: 'imports', merge_main: 'true', refresh_upstream: 'true' },
        }),
      });
    },
  };
}
export type StoryMapGitHub = ReturnType<typeof storyMapGitHub>;

export interface SiteFacts {
  /** The published content release and the data commit it was compiled from. */
  pointer(): Promise<{ release: string; revision: string } | null>;
  storyServed(): Promise<string | null>;
}
export function siteFacts(origin: string | null): SiteFacts {
  return {
    pointer: () => publishedContentPointer().catch(() => null),
    storyServed: async () => origin ? servedRelease(new URL('/story', origin).href, '/story').catch(() => null) : null,
  };
}

export async function storyMapRefreshStatus(github: StoryMapGitHub | null, site: SiteFacts, now = Date.now()): Promise<StoryMapRefreshStatus> {
  const checkedAt = new Date(now).toISOString();
  if (!github) {
    return {
      configured: false, compileConfigured: false, phase: 'unconfigured',
      run: null, busy: null, compileRun: null, published: null, storyServed: null, checkedAt,
    };
  }
  const [{ run, active }, compile, pointer, storyServed] = await Promise.all([
    github.runs(), github.compileRuns(), site.pointer(), site.storyServed(),
  ]);
  const busy = active.find(entry => entry.id !== run?.id) ?? null;
  const published = pointer?.release ?? null;
  const runFresh = !!run && (run.status !== 'completed' || now - Date.parse(run.updatedAt) <= STORY_MAP_FOLLOW_MS);
  let head: ImportsHead | null = null, includesHead = false;
  if (runFresh && run?.status === 'completed' && run.conclusion === 'success') {
    head = await github.importsHead();
    if (head && pointer) includesHead = await github.contains(pointer.revision, head.sha);
  }
  const headCommitted = head && run && isRunCommit(head, run) ? Date.parse(head.committedAt) : NaN;
  const compileAfterHead = Number.isFinite(headCommitted)
    ? compile.runs.find(entry => Date.parse(entry.startedAt ?? entry.createdAt) >= headCommitted - 60_000) ?? null
    : null;
  const compileRun = compile.active ?? compileAfterHead;
  const phase = storyMapPhase({ configured: true, run, now, head, includesHead, compileRun, published, storyServed });
  return { configured: true, compileConfigured: compile.configured, phase, run, busy, compileRun, published, storyServed, checkedAt };
}

/** Starts the refresh unless any import is queued or running: GitHub's import concurrency group
 *  keeps one pending run, so a second one would cancel the nightly's or this one. */
export async function startStoryMapRefresh(github: StoryMapGitHub) {
  const { active } = await github.runs();
  if (active.length) {
    throw new StoryMapRefreshError(409, active[0].title === STORY_MAP_RUN_TITLE
      ? 'A story map refresh is already running.'
      : 'Another import is running. Start the refresh once it finishes.');
  }
  await github.dispatch();
}

/** Starts prepare-content.yml on arkpedia/arkpedia main unless an import or compile is already running. */
export async function startStoryMapCompile(github: StoryMapGitHub) {
  const [{ active }, compile] = await Promise.all([github.runs(), github.compileRuns()]);
  if (active.length) {
    throw new StoryMapRefreshError(409, 'An import is currently running. Wait for it to finish before compiling.');
  }
  if (!compile.configured) {
    throw new StoryMapRefreshError(403, 'GitHub refused access to arkpedia/arkpedia\'s Actions.');
  }
  if (compile.active) {
    throw new StoryMapRefreshError(409, 'A content release compile is already running.');
  }
  await github.dispatchCompile();
}
