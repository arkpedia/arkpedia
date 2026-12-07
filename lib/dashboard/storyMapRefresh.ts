/*
 * The admin's story map refresh (Maintenance tab): it starts arkpedia-data's import with only the
 * story-map stage (import.yml `stages: story-map`), whose commit on the imports branch says
 * "patch", so the content watcher compiles it at once, and follows it until /story serves the
 * release that carries it. Client-safe: the shapes, the words and the one function that reads
 * what GitHub and the site say as a phase. The GitHub calls are in ./storyMapRefreshServer.
 */

export const STORY_MAP_STAGES = 'story-map';
/** The name import.yml gives a run of chosen stages (its run-name). */
export const STORY_MAP_RUN_TITLE = `Import stages: ${STORY_MAP_STAGES}`;
/** A run older than this is history, not something the tab is still following. */
export const STORY_MAP_FOLLOW_MS = 24 * 3_600_000;
export const STORY_MAP_REFRESH_PATH = '/api/dashboard/story-map-refresh';

export interface ImportRun {
  id: number;
  title: string;
  status: string;
  conclusion: string | null;
  url: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
}
export interface ImportsHead { sha: string; message: string; committedAt: string }

export type StoryMapPhase = 'unconfigured' | 'idle' | 'queued' | 'importing' | 'import-failed' | 'unchanged' | 'compiling' | 'published' | 'live';

export interface StoryMapRefreshStatus {
  configured: boolean;
  phase: StoryMapPhase;
  /** The latest run this button started, if any. */
  run: ImportRun | null;
  /** Another import (the nightly, a patch import) running now: a refresh waits for it. */
  busy: ImportRun | null;
  /** The release readers get, and the one /story serves now. */
  published: string | null;
  storyServed: string | null;
  checkedAt: string;
}

/** Whether an import commit is this run's: it names the stages in its body and came after the run started. */
export function isRunCommit(head: ImportsHead | null, run: ImportRun): boolean {
  if (!head) return false;
  const [subject, ...body] = head.message.split('\n');
  const started = Date.parse(run.startedAt ?? run.createdAt);
  return /^Import game records \([^)]*, patch\)$/.test(subject)
    && body.some(line => line.trim() === `Stages: ${STORY_MAP_STAGES}`)
    && Date.parse(head.committedAt) >= started - 60_000;
}

export interface PhaseFacts {
  configured: boolean;
  run: ImportRun | null;
  now: number;
  /** The imports branch's head, read once the run succeeded. */
  head?: ImportsHead | null;
  /** Whether the published content release was compiled from data that contains that head. */
  includesHead?: boolean;
  published?: string | null;
  storyServed?: string | null;
}

/** Where the latest refresh stands, from what GitHub and the site say now. */
export function storyMapPhase({ configured, run, now, head = null, includesHead = false, published = null, storyServed = null }: PhaseFacts): StoryMapPhase {
  if (!configured) return 'unconfigured';
  if (!run) return 'idle';
  if (run.status !== 'completed') return run.status === 'in_progress' ? 'importing' : 'queued';
  if (now - Date.parse(run.updatedAt) > STORY_MAP_FOLLOW_MS) return 'idle';
  if (run.conclusion !== 'success') return 'import-failed';
  if (!isRunCommit(head, run)) return 'unchanged';
  if (!includesHead) return 'compiling';
  return published && storyServed === published ? 'live' : 'published';
}

/** Whether the tab should ask again soon: something is still moving. */
export const storyMapPhaseMoving = (phase: StoryMapPhase) => ['queued', 'importing', 'compiling', 'published'].includes(phase);

/* The tab's words, kept together for the language layer. */
export const STORY_MAP_TEXT = {
  heading: 'Story map',
  intro: 'Re-import the Canva story map now instead of waiting for the nightly import. The import takes a few minutes; the site then compiles it (usually 20 to 40 minutes) and /story picks it up.',
  button: 'Refresh story map',
  starting: 'Starting…',
  unconfigured: 'Not set up on this site: it needs a GitHub token that can start arkpedia-data\'s import (ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN).',
  busy: 'Another import is running. A refresh can start once it finishes.',
  phase: {
    unconfigured: 'Not set up',
    idle: 'No refresh in progress',
    queued: 'Waiting to start',
    importing: 'Importing the board',
    'import-failed': 'Import failed',
    unchanged: 'Nothing changed',
    compiling: 'Compiling the release',
    published: 'Published, Story page updating',
    live: 'Live',
  } satisfies Record<StoryMapPhase, string>,
  detail: {
    unconfigured: '',
    idle: '',
    queued: 'GitHub has the run queued; it starts when a runner is free or the import before it ends.',
    importing: 'Reading the board from Canva and publishing any new pictures.',
    'import-failed': 'The import did not finish. The site keeps the last map; open the run for the reason.',
    unchanged: 'The import found nothing new on the board, so the site already shows the current map.',
    compiling: 'The new map is on the imports branch. The content watcher starts the compile within a few minutes.',
    published: 'The release with the new map is published. The Story page shows it at its next regeneration, or refresh it now.',
    live: 'The Story page serves the release with the new map.',
  } satisfies Record<StoryMapPhase, string>,
  runLink: 'Open the import run',
  refreshStory: 'Refresh the Story page',
  refreshingStory: 'Refreshing…',
} as const;
