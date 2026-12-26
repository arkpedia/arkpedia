import type { UpdateContent } from '@/lib/site-updates/types';

export const LIVE_ORIGIN = 'https://www.arkpedia.net';

export interface ReleaseCandidate {
  source: string;
  base: string;
  fingerprint: string;
  pullRequest: number;
  title: string;
  paths: string[];
  version?: string | null;
  reviewOrigin?: string | null;
}

export interface ReleaseEntry extends ReleaseCandidate {
  note: UpdateContent | null;
  state: 'queued' | 'publishing' | 'published' | 'needs_review' | 'superseded';
  target: string | null;
  revision: number;
  updatedAt?: number;
}

export interface SuggestedRelease {
  source: string;
  pullRequest: number;
  title: string;
  paths: string[];
}

export interface ReleaseQueueData {
  entries: ReleaseEntry[];
  /** Commit of the private review build. Retain the wire name for existing Admin tabs. */
  previewSource: string | null;
  readySource: string | null;
  liveSource?: string | null;
  publicationEnabled: boolean;
  staged?: boolean;
  build?: { source: string; state: 'checking' | 'staging' | 'needs_review' };
  suggested?: SuggestedRelease | null;
}

/**
 * Queued and needs-review builds a later publication has overtaken, as far as the table alone
 * shows: a build without a staged version, and any build last touched before
 * the latest publication. `current` is the build staged for review now, which is never one.
 */
export function overtakenReleases(entries: readonly ReleaseEntry[], current?: string): Set<string> {
  const latestPublishedAt = entries.reduce<number | null>(
    (latest, row) => row.state === 'published' && typeof row.updatedAt === 'number'
      ? (latest === null ? row.updatedAt : Math.max(latest, row.updatedAt))
      : latest,
    null,
  );
  const overtaken = new Set<string>();
  for (const row of entries) {
    if (row.source === current || !['queued', 'needs_review'].includes(row.state)) continue;
    if (!row.version || (latestPublishedAt !== null && typeof row.updatedAt === 'number' && row.updatedAt < latestPublishedAt)) {
      overtaken.add(row.source);
    }
  }
  return overtaken;
}

/** The road a change takes to readers, in order. */
export const RELEASE_STEPS = ['Merged', 'Checked', 'Staged', 'Queued', 'Live'] as const;

export type ReleaseStandingStep =
  | 'publishing' | 'ready' | 'suggested' | 'checking' | 'staging' | 'build_needs_review'
  | 'queued' | 'needs_review' | 'up_to_date' | 'unavailable';

export interface ReleaseStanding {
  /** The step of RELEASE_STEPS the newest build stands on; every step before it is done. -1 leaves the track idle. */
  at: number;
  /** `running`: a machine is working. `next`: it waits for a person. `stuck`: it stopped. */
  kind: 'running' | 'next' | 'stuck' | 'done' | 'idle';
  step: ReleaseStandingStep;
  /** The build it is about, where the queue holds one. */
  entry?: ReleaseEntry;
  /** A staged build that is not in the queue yet. */
  suggested?: SuggestedRelease;
}

export type ReleaseRowStatus = ReleaseEntry['state'] | 'ready' | 'checking' | 'staging';

/**
 * How the queue labels one of its rows. A queued row is ready once its staged build is the
 * one checked for release, takes the state of the build still being checked or staged, is
 * queued while it is the build on the review copy, and otherwise needs review: nothing an
 * editor could open matches it.
 */
export function releaseRowStatus(data: ReleaseQueueData, row: ReleaseEntry): ReleaseRowStatus {
  if (row.state !== 'queued') return row.state;
  if (row.source === data.readySource) return 'ready';
  if (data.build?.source === row.source) return data.build.state;
  return row.source === data.previewSource ? 'queued' : 'needs_review';
}

/** The queue's rows that wait, counted by the label the queue gives each. */
export function releaseCounts(data: ReleaseQueueData): { queued: number; publishing: number; needsReview: number } {
  const counts = { queued: 0, publishing: 0, needsReview: 0 };
  for (const row of data.entries) {
    const status = releaseRowStatus(data, row);
    if (status === 'publishing') counts.publishing += 1;
    else if (status === 'needs_review') counts.needsReview += 1;
    else if (status === 'ready' || status === 'queued') counts.queued += 1;
  }
  return counts;
}

/** The build readers are served: the one production reports, else the newest published. */
export function liveRelease(data: ReleaseQueueData): ReleaseEntry | null {
  const published = data.entries.filter(row => row.state === 'published')
    .sort((a, b) => b.pullRequest - a.pullRequest || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  if (data.liveSource) return published.find(row => row.source === data.liveSource) ?? null;
  return published[0] ?? null;
}

/** A staged build the queue has no queued row for: the next thing to queue. */
export function suggestedRelease(data: ReleaseQueueData): SuggestedRelease | null {
  return data.suggested && !data.entries.some(row => row.source === data.suggested?.source && row.state === 'queued')
    ? data.suggested
    : null;
}

/**
 * Where the newest build stands, from what the queue answered. The release queue draws its
 * pipeline from this and Admin's overview repeats it, so both say the same thing.
 */
export function releaseStanding(data: ReleaseQueueData): ReleaseStanding {
  const publishing = data.entries.find(row => row.state === 'publishing');
  if (publishing) return { at: 4, kind: 'running', step: 'publishing', entry: publishing };
  if (!data.publicationEnabled) return { at: -1, kind: 'idle', step: 'unavailable' };
  const ready = data.readySource ? data.entries.find(row => row.state === 'queued' && row.source === data.readySource) : undefined;
  if (ready) return { at: 4, kind: 'next', step: 'ready', entry: ready };
  const suggested = suggestedRelease(data);
  if (suggested) return { at: 3, kind: 'next', step: 'suggested', suggested };
  if (data.build) {
    return data.build.state === 'needs_review' ? { at: 1, kind: 'stuck', step: 'build_needs_review' }
      : data.build.state === 'staging' ? { at: 2, kind: 'running', step: 'staging' }
      : { at: 1, kind: 'running', step: 'checking' };
  }
  const waiting = data.entries.filter(row => row.state === 'queued' || row.state === 'needs_review');
  // A queued row is reviewable while it is the build on the review copy.
  const reviewable = waiting.find(row => row.state === 'queued' && row.source === data.previewSource);
  if (reviewable) return { at: 3, kind: 'next', step: 'queued', entry: reviewable };
  if (waiting.length) return { at: 3, kind: 'stuck', step: 'needs_review', entry: waiting[0] };
  return { at: RELEASE_STEPS.length, kind: 'done', step: 'up_to_date' };
}

export type ReleaseCommand =
  | { action: 'queue'; pullRequest: number; paths: string[] }
  | { action: 'save-note'; source: string; revision: number; note: UpdateContent | null }
  | { action: 'publish' | 'refresh'; source: string; revision: number };

export const validCommit = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);

export function matchesStagedReview(entry: ReleaseEntry, stage: Pick<ReleaseCandidate, 'source' | 'version' | 'fingerprint' | 'reviewOrigin'>) {
  return entry.source === stage.source && entry.version === stage.version && entry.fingerprint === stage.fingerprint
    && entry.reviewOrigin === stage.reviewOrigin;
}

export function reviewPaths(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) throw Error('Enter 1–12 page paths to review.');
  const paths = value.map(path => {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.length > 256 || /[\\\x00-\x20]/.test(path)) {
      throw Error('Use paths on Arkpedia, such as /pulls.');
    }
    const url = new URL(path, LIVE_ORIGIN);
    const decoded = decodeURIComponent(url.pathname);
    if (url.origin !== LIVE_ORIGIN || decoded.startsWith('//') || decoded.includes('\\') ||
        /^\/(?:api|dashboard|dev|_next)(?:\/|$)/i.test(decoded)) throw Error('Use paths to reader-facing pages.');
    return url.pathname + url.search + url.hash;
  });
  return [...new Set(paths)];
}
