import type { D1Database } from '@cloudflare/workers-types';
import { BUILT_IN_RULES_ONLY, type StreamSafeOverrides, type StreamSafeVerdict } from '../music/claimRisk';
import { isStreamSafeVerdict } from '../music/streamSafeOverrides';
import { dashboardDatabase, dashboardEnv } from './access';
import type { StreamSafeChange, StreamSafeEdit } from './musicStreamSafe';

/* The table behind the admin Music tab (migrations/accounts/0042_music_stream_safe.sql). Server
   only; the shapes and the request check are in ./musicStreamSafe, which the tab imports. */

type Row = { track_id: string; verdict: string | null; note: string; revision: number; editor: string; updated_at: string };
const toEdit = (row: Row): StreamSafeEdit => ({
  trackId: row.track_id, verdict: isStreamSafeVerdict(row.verdict) ? row.verdict : null,
  note: row.note, revision: row.revision, editor: row.editor, updatedAt: row.updated_at,
});

export async function readStreamSafeEdits(db: D1Database): Promise<StreamSafeEdit[]> {
  const { results } = await db.prepare('SELECT track_id, verdict, note, revision, editor, updated_at FROM music_stream_safe ORDER BY updated_at DESC, track_id')
    .all<Row>();
  return results.map(toEdit);
}

/** Saves the change if nobody else saved this song since the editor loaded it; the saved row, or null. */
export async function saveStreamSafeEdit(db: D1Database, change: StreamSafeChange, actor: string): Promise<StreamSafeEdit | null> {
  const now = new Date().toISOString();
  const statement = change.revision === 0
    ? db.prepare('INSERT INTO music_stream_safe (track_id, verdict, note, revision, editor, updated_at) VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT DO NOTHING')
      .bind(change.trackId, change.verdict, change.note, actor, now)
    : db.prepare('UPDATE music_stream_safe SET verdict = ?, note = ?, revision = revision + 1, editor = ?, updated_at = ? WHERE track_id = ? AND revision = ?')
      .bind(change.verdict, change.note, actor, now, change.trackId, change.revision);
  if ((await statement.run()).meta.changes !== 1) return null;
  const row = await db.prepare('SELECT track_id, verdict, note, revision, editor, updated_at FROM music_stream_safe WHERE track_id = ?')
    .bind(change.trackId).first<Row>();
  return row ? toEdit(row) : null;
}

/** What readers get: the set verdicts only, never the notes or who set them. */
export function publicStreamSafeOverrides(edits: readonly StreamSafeEdit[]): StreamSafeOverrides {
  const out: Record<string, StreamSafeVerdict> = {};
  for (const edit of edits) if (edit.verdict) out[edit.trackId] = edit.verdict;
  return out;
}

/** The verdicts for the public list. An older database without the table (its additive migration
 *  not applied yet) has none; any other failure is thrown, so the list is not cached as empty. */
export async function readerStreamSafeOverrides(): Promise<StreamSafeOverrides> {
  const db = dashboardDatabase(dashboardEnv());
  if (!db) return BUILT_IN_RULES_ONLY;
  try { return publicStreamSafeOverrides(await readStreamSafeEdits(db)); }
  catch (error) {
    const message = error instanceof Error ? error.message + ' ' + String(error.cause ?? '') : '';
    if (/no such table: (?:main\.)?music_stream_safe\b/i.test(message)) return BUILT_IN_RULES_ONLY;
    throw error;
  }
}
