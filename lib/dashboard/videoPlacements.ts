import { VIDEO_KIND_LABELS } from '../events/eventVideos';
import { VIDEO_TOPICS } from '../music/youtubeDiscovery';

export type VideoScope = 'community' | 'operator' | 'ccb' | 'hcm' | 'event';
export interface VideoTarget { id: string; label: string; scope: VideoScope; path?: string }
export interface VideoValue { videoId: string; title: string; creator: string; kind: string; startSeconds: number }
export interface VideoRow extends VideoValue { revision: number; customized: boolean; removed: boolean; imported?: boolean }
export interface VideoEdit { value: VideoValue; revision: number; removed: boolean }
export interface VideoOrder { videoIds: string[]; revision: number }
export interface VideoDocument { target: VideoTarget; rows: VideoRow[]; orderRevision?: number }

export function videoKinds(scope: VideoScope): ReadonlyArray<{value: string; label: string}> {
  if (scope === 'community') return VIDEO_TOPICS;
  if (scope === 'event') return Object.entries(VIDEO_KIND_LABELS).map(([value, label]) => ({ value, label }));
  if (scope === 'operator') return [{ value: 'guides', label: 'Operator guide' }];
  return [{ value: 'guides', label: 'Guide' }, { value: 'clears', label: 'Stage clear' }];
}

const VIDEO_ID = /^[\w-]{11}$/;
const MAX_START = 7 * 24 * 3600;
export function parseVideoLink(input: string): { videoId: string; startSeconds: number } | null {
  const text = input.trim();
  if (VIDEO_ID.test(text)) return { videoId: text, startSeconds: 0 };
  try {
    const url = new URL(text);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    let id: string | null = null;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    if (['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    if (!id || !VIDEO_ID.test(id)) return null;
    const t = url.searchParams.get('t') ?? url.searchParams.get('start') ?? new URLSearchParams(url.hash.slice(1)).get('t') ?? '0';
    const duration = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
    const seconds = /^\d+$/.test(t) ? Number(t) : t && duration
      ? Number(duration[1] ?? 0) * 3600 + Number(duration[2] ?? 0) * 60 + Number(duration[3] ?? 0) : NaN;
    return Number.isSafeInteger(seconds) && seconds <= MAX_START ? { videoId: id, startSeconds: seconds } : null;
  } catch { return null; }
}

export function validVideoValue(value: unknown, scope: VideoScope): value is VideoValue {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<VideoValue>;
  return typeof row.videoId === 'string' && VIDEO_ID.test(row.videoId)
    && typeof row.title === 'string' && row.title.trim().length > 0 && row.title.length <= 500
    && typeof row.creator === 'string' && row.creator.length <= 200 && videoKinds(scope).some(k => k.value === row.kind)
    && typeof row.startSeconds === 'number' && Number.isSafeInteger(row.startSeconds) && row.startSeconds >= 0 && row.startSeconds <= MAX_START;
}

export function videoWatchUrl(row: Pick<VideoValue, 'videoId' | 'startSeconds'>): string {
  return 'https://www.youtube.com/watch?v=' + row.videoId + (row.startSeconds ? '&t=' + row.startSeconds + 's' : '');
}

/** Order active placements by an explicit Admin sequence, keeping new or unordered items after it. */
export function applyVideoOrder<T>(items: readonly T[], order: readonly string[] | null | undefined, videoId: (item: T) => string): T[] {
  if (!order?.length || items.length < 2) return [...items];
  const rank = new Map(order.map((id, index) => [id, index]));
  const ordered: T[] = [];
  const unordered: T[] = [];
  for (const item of items) (rank.has(videoId(item)) ? ordered : unordered).push(item);
  if (!ordered.length) return [...items];
  ordered.sort((a, b) => rank.get(videoId(a))! - rank.get(videoId(b))!);
  return [...ordered, ...unordered];
}

/** Keep imported ordering and source-specific metadata. Additions precede ordinary imports unless ordered in Admin. */
export function applyVideoEdits<T>(base: readonly T[], edits: readonly VideoEdit[], videoId: (item: T) => string,
  render: (value: VideoValue, source?: T) => T, order?: readonly string[] | null): T[] {
  if (!edits.length) return applyVideoOrder(base, order, videoId);
  const pending = new Map(edits.map(edit => [edit.value.videoId, edit]));
  const result: T[] = [];
  for (const item of base) {
    const id = videoId(item);
    const edit = pending.get(id);
    if (!edit) result.push(item);
    else if (!edit.removed) result.push(render(edit.value, item));
  }
  const known = new Set(base.map(videoId));
  const merged = [...edits.filter(edit => !edit.removed && !known.has(edit.value.videoId)).map(edit => render(edit.value)), ...result];
  return applyVideoOrder(merged, order, videoId);
}
