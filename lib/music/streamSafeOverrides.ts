import { BUILT_IN_RULES_ONLY, type StreamSafeOverrides, type StreamSafeVerdict } from './claimRisk';
import { isStoredTrackId } from './trackId';

/**
 * The editors' Stream-safe verdicts, as the player reads them: a public, edge-cached list of
 * track id -> 'blocked' | 'cleared' (pages/api/music/stream-safe.ts), set from the admin Music tab.
 * It is not in the content release, so a claim reported today is out of Stream-safe mode within
 * minutes, with no new release or deployment. The built-in rules (lib/music/claimRisk.ts) are
 * the default under it, and stay the whole answer when the list cannot be had.
 */
export const STREAM_SAFE_OVERRIDES_PATH = '/api/music/stream-safe';

/** The longest editors' note a verdict keeps (admin only, never sent to readers). */
export const STREAM_SAFE_NOTE_MAX = 500;

export interface StreamSafeOverridesResponse {
  overrides: Record<string, StreamSafeVerdict>;
}

export function isStreamSafeVerdict(value: unknown): value is StreamSafeVerdict {
  return value === 'blocked' || value === 'cleared';
}

/** The response's verdicts, keeping only well-formed rows: one bad row never voids the rest. */
export function parseStreamSafeOverrides(data: unknown): StreamSafeOverrides {
  const rows = (data as { overrides?: unknown } | null)?.overrides;
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return BUILT_IN_RULES_ONLY;
  const out: Record<string, StreamSafeVerdict> = {};
  for (const [id, verdict] of Object.entries(rows)) {
    if (isStoredTrackId(id) && isStreamSafeVerdict(verdict)) out[id] = verdict;
  }
  return Object.freeze(out);
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;

/** The current verdicts, or none (the built-in rules alone) when the list cannot be loaded. */
export async function loadStreamSafeOverrides(fetcher: Fetcher = fetch, signal?: AbortSignal): Promise<StreamSafeOverrides> {
  try {
    const response = await fetcher(STREAM_SAFE_OVERRIDES_PATH, { signal });
    return response.ok ? parseStreamSafeOverrides(await response.json()) : BUILT_IN_RULES_ONLY;
  } catch {
    return BUILT_IN_RULES_ONLY;
  }
}
