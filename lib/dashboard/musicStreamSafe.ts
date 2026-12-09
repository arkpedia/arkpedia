import type { StreamSafeVerdict } from '../music/claimRisk';
import { isStreamSafeVerdict, STREAM_SAFE_NOTE_MAX } from '../music/streamSafeOverrides';
import { isStoredTrackId } from '../music/trackId';

/**
 * The admin Music tab's Stream-safe verdicts (migrations/accounts/0046_music_stream_safe.sql).
 * Editors read every row with its note; readers get only id -> verdict
 * (pages/api/music/stream-safe.ts). A verdict of null is "follow the built-in rules".
 */
export interface StreamSafeEdit {
  trackId: string;
  verdict: StreamSafeVerdict | null;
  note: string;
  revision: number;
  editor: string;
  updatedAt: string;
}

export interface StreamSafeChange {
  trackId: string;
  verdict: StreamSafeVerdict | null;
  note: string;
  /** The revision the editor saw: 0 for a song nobody has set yet. */
  revision: number;
}

/** The change as posted, or null when any part of it is malformed. */
export function parseStreamSafeChange(body: unknown): StreamSafeChange | null {
  const row = body as Partial<Record<keyof StreamSafeChange, unknown>> | null;
  if (!row || typeof row !== 'object') return null;
  const { trackId, verdict, note, revision } = row;
  if (!isStoredTrackId(trackId)) return null;
  if (verdict !== null && !isStreamSafeVerdict(verdict)) return null;
  if (typeof note !== 'string' || note.length > STREAM_SAFE_NOTE_MAX) return null;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) return null;
  return { trackId, verdict, note: note.trim(), revision };
}

