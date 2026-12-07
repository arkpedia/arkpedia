import type { D1Database } from '@cloudflare/workers-types';
import { dashboardDatabase, dashboardEnv } from './access';
import type { VideoEdit, VideoValue } from './videoPlacements';

export async function readVideoEdits(db: D1Database, target: string): Promise<VideoEdit[]> {
  const result = await db.prepare('SELECT value_json, revision, removed FROM video_placement_edits WHERE target = ? ORDER BY updated_at DESC, video_id')
    .bind(target).all<{ value_json: string; revision: number; removed: number }>();
  return result.results.map(row => ({ value: JSON.parse(row.value_json), revision: row.revision, removed: row.removed === 1 }));
}

export interface VideoChange { target: string; title: string; removed: boolean; actor: string; updatedAt: string }

/** The video placements last changed, newest first: Admin's overview feed. */
export async function recentVideoChanges(db: D1Database, limit: number): Promise<VideoChange[]> {
  const { results } = await db.prepare(`SELECT target, json_extract(value_json, '$.title') AS title, removed,
    editor AS actor, updated_at AS updatedAt FROM video_placement_edits ORDER BY updated_at DESC, target, video_id LIMIT ?`)
    .bind(limit).all<Omit<VideoChange, 'removed'> & { removed: number }>();
  return results.map(row => ({ ...row, removed: row.removed === 1 }));
}

export async function readerVideoEdits(target: string) {
  const db = dashboardDatabase(dashboardEnv());
  if (!db) return [];
  try { return await readVideoEdits(db, target); }
  catch (error) {
    // An older staging database can still serve imports until its additive migration lands.
    const message = error instanceof Error ? error.message + ' ' + String(error.cause ?? '') : '';
    if (/no such table: (?:main\.)?video_placement_edits\b/i.test(message)) return [];
    throw error;
  }
}

export interface PlacementWrite { target: string; value: VideoValue; revision: number; removed: boolean }

/** A move or replacement changes both records in one SQLite statement. Snapshot every expected
 * revision before writing either row so concurrent editors cannot complete half of a move. */
export async function saveVideoEdits(db: D1Database, changes: PlacementWrite[], actor: string) {
  if (!changes.length || changes.length > 2) throw new Error('Invalid placement change');
  const sql = `WITH changes(target, video_id, expected, removed, value_json) AS (VALUES ${changes.map(() => '(?, ?, ?, ?, ?)').join(', ')}),
    matches(ok) AS MATERIALIZED (
      SELECT NOT EXISTS (SELECT 1 FROM changes c LEFT JOIN video_placement_edits e ON c.target = e.target AND c.video_id = e.video_id
        WHERE c.expected != coalesce(e.revision, 0))
    )
    INSERT INTO video_placement_edits (target, video_id, revision, removed, value_json, editor, updated_at)
    SELECT target, video_id, expected + 1, removed, value_json, ?, ? FROM changes WHERE (SELECT ok FROM matches)
    ON CONFLICT (target, video_id) DO UPDATE SET revision = excluded.revision, removed = excluded.removed,
      value_json = excluded.value_json, editor = excluded.editor, updated_at = excluded.updated_at`;
  const result = await db.prepare(sql).bind(...changes.flatMap(row =>
    [row.target, row.value.videoId, row.revision, Number(row.removed), JSON.stringify(row.value)]), actor, new Date().toISOString()).run();
  return result.meta.changes === changes.length;
}
