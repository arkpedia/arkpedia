import type { UpdateContent } from '@/lib/site-updates/types';

export const PREVIEW_ORIGIN = 'https://preview.arkpedia.net';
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
 * shows: in staged mode a build without a staged version, and any build last touched before
 * the latest publication. `current` is the build staged for review now, which is never one.
 */
export function overtakenReleases(entries: readonly ReleaseEntry[], current: string | undefined, staged: boolean): Set<string> {
  const latestPublishedAt = entries.reduce<number | null>(
    (latest, row) => row.state === 'published' && typeof row.updatedAt === 'number'
      ? (latest === null ? row.updatedAt : Math.max(latest, row.updatedAt))
      : latest,
    null,
  );
  const overtaken = new Set<string>();
  for (const row of entries) {
    if (row.source === current || !['queued', 'needs_review'].includes(row.state)) continue;
    if ((staged && !row.version) || (latestPublishedAt !== null && typeof row.updatedAt === 'number' && row.updatedAt < latestPublishedAt)) {
      overtaken.add(row.source);
    }
  }
  return overtaken;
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
    const url = new URL(path, PREVIEW_ORIGIN);
    const decoded = decodeURIComponent(url.pathname);
    if (url.origin !== PREVIEW_ORIGIN || decoded.startsWith('//') || decoded.includes('\\') ||
        /^\/(?:api|dashboard|dev|_next)(?:\/|$)/i.test(decoded)) throw Error('Use paths to reader-facing pages.');
    return url.pathname + url.search + url.hash;
  });
  return [...new Set(paths)];
}
