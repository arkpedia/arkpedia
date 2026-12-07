/*
 * The admin's story map refresh (Maintenance tab): it starts arkpedia-data's import with only the
 * story-map stage (import.yml `stages: story-map`), whose commit on the imports branch says
 * "patch", and follows it through arkpedia/arkpedia's prepare-content.yml compile (started by the
 * watcher or manually via "Compile & release") until /story serves the release that carries it.
 * Client-safe: the shapes, the words and the one function that reads what GitHub and the site say
 * as a phase. The GitHub calls are in ./storyMapRefreshServer.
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

export type StoryMapPhase =
  | 'unconfigured'
  | 'idle'
  | 'queued'
  | 'importing'
  | 'import-failed'
  | 'unchanged'
  | 'waiting-compile'
  | 'compiling'
  | 'compile-failed'
  | 'published'
  | 'live';

export interface StoryMapRefreshStatus {
  configured: boolean;
  /** Whether the token can also read and dispatch arkpedia/arkpedia's prepare-content.yml. */
  compileConfigured: boolean;
  phase: StoryMapPhase;
  /** The latest run this button started, if any. */
  run: ImportRun | null;
  /** Another import (the nightly, a patch import) running now: a refresh waits for it. */
  busy: ImportRun | null;
  /** The active or latest relevant prepare-content.yml run on arkpedia/arkpedia main, if any. */
  compileRun: ImportRun | null;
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

function isCompileAfterHead(compileRun: ImportRun, head: ImportsHead | null): boolean {
  if (!head) return false;
  const started = Date.parse(compileRun.startedAt ?? compileRun.createdAt);
  const committed = Date.parse(head.committedAt);
  return Number.isFinite(started) && Number.isFinite(committed) && started >= committed - 60_000;
}

export interface PhaseFacts {
  configured: boolean;
  run: ImportRun | null;
  now: number;
  /** The imports branch's head, read once the run succeeded. */
  head?: ImportsHead | null;
  /** Whether the published content release was compiled from data that contains that head. */
  includesHead?: boolean;
  /** The active or latest prepare-content.yml run on arkpedia/arkpedia main. */
  compileRun?: ImportRun | null;
  published?: string | null;
  storyServed?: string | null;
}

/** Where the latest refresh stands, from what GitHub and the site say now. */
export function storyMapPhase({
  configured, run, now, head = null, includesHead = false, compileRun = null, published = null, storyServed = null,
}: PhaseFacts): StoryMapPhase {
  if (!configured) return 'unconfigured';
  if (run && run.status !== 'completed') return run.status === 'in_progress' ? 'importing' : 'queued';
  if (compileRun && compileRun.status !== 'completed') return 'compiling';
  if (!run) return 'idle';
  if (now - Date.parse(run.updatedAt) > STORY_MAP_FOLLOW_MS) return 'idle';
  if (run.conclusion !== 'success') return 'import-failed';
  if (!isRunCommit(head, run)) return 'unchanged';
  if (!includesHead) {
    if (compileRun && isCompileAfterHead(compileRun, head) && compileRun.conclusion !== 'success') return 'compile-failed';
    return 'waiting-compile';
  }
  return published && storyServed === published ? 'live' : 'published';
}

/** Whether the tab should ask again soon: something is still moving. */
export const storyMapPhaseMoving = (phase: StoryMapPhase) =>
  ['queued', 'importing', 'waiting-compile', 'compiling', 'published'].includes(phase);

/* The tab's words, kept together for the language layer. */
export const STORY_MAP_TEXT = {
  heading: 'Story map',
  intro: 'Re-import the Canva story map now instead of waiting for the nightly import. The import takes a few minutes; the site then compiles it (usually 20 to 40 minutes) and /story picks it up. You can also start the compile & release manually.',
  button: 'Refresh story map',
  starting: 'Starting…',
  compileButton: 'Compile & release',
  compilingStart: 'Starting compile…',
  unconfigured: 'Not set up on this site: it needs a GitHub token that can start arkpedia-data\'s import (ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN).',
  compileUnconfigured: 'Manual compile is unavailable until arkpedia/arkpedia (Actions: Read and write) is added to ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN.',
  busy: 'Another import is running. A refresh can start once it finishes.',
  phase: {
    unconfigured: 'Not set up',
    idle: 'No refresh in progress',
    queued: 'Waiting to start',
    importing: 'Importing the board',
    'import-failed': 'Import failed',
    unchanged: 'Nothing changed',
    'waiting-compile': 'Waiting to compile',
    compiling: 'Compiling the release',
    'compile-failed': 'Compile failed',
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
    'waiting-compile': 'The new map is on the imports branch, waiting for the scheduled watcher. Click Compile & release to start it now.',
    compiling: 'Compiling and publishing the content release from the imports branch (usually 20 to 40 minutes).',
    'compile-failed': 'The release compile did not finish. Open the compile run for the reason, or click Compile & release to retry.',
    published: 'The release with the new map is published. The Story page shows it at its next regeneration, or refresh it now.',
    live: 'The Story page serves the release with the new map.',
  } satisfies Record<StoryMapPhase, string>,
  track: 'Where the refresh stands',
  steps: {
    import: 'Import the board',
    compile: 'Compile the release',
    compileNote: 'Usually 20 to 40 minutes',
    story: 'Story page',
    storyNote: 'Serves the new map',
  },
  notice: {
    started: 'Story map refresh started',
    startedDetail: 'The import takes a few minutes; the compile follows.',
    notStarted: 'Story map refresh not started',
    compileStarted: 'Release compile started',
    compileNotStarted: 'Release compile not started',
    live: 'The new story map is live',
    unchanged: 'Story map: nothing changed',
    open: 'Open the Story page',
  },
  runLink: 'Open the import run',
  compileRunLink: 'Open the compile run',
  refreshStory: 'Refresh the Story page',
  refreshingStory: 'Refreshing…',
} as const;
