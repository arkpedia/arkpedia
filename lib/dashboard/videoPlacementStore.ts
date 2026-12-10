import type { D1Database } from '@cloudflare/workers-types';
import { dashboardDatabase, dashboardEnv } from './access';
import type { VideoEdit, VideoOrder, VideoValue } from './videoPlacements';

function isMissingTable(error: unknown, table: string): boolean {
  const message = error instanceof Error ? error.message + ' ' + String(error.cause ?? '') : '';
  return new RegExp(`no such table: (?:main\\.)?${table}\\b`, 'i').test(message);
}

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
    if (isMissingTable(error, 'video_placement_edits')) return [];
    throw error;
  }
}

export async function readVideoOrder(db: D1Database, target: string): Promise<VideoOrder | null> {
  try {
    const { results } = await db.prepare('SELECT order_json, revision FROM video_placement_order WHERE target = ?')
      .bind(target).all<{ order_json: string; revision: number }>();
    const row = results[0];
    if (!row) return null;
    const parsed = JSON.parse(row.order_json);
    return Array.isArray(parsed) ? { videoIds: parsed.filter((id): id is string => typeof id === 'string'), revision: row.revision } : null;
  } catch (error) {
    if (isMissingTable(error, 'video_placement_order')) return null;
    throw error;
  }
}

export async function readerVideoOrder(target: string): Promise<string[] | null> {
  const db = dashboardDatabase(dashboardEnv());
  if (!db) return null;
  const order = await readVideoOrder(db, target);
  return order?.videoIds ?? null;
}

/** Save an explicit display order for one placement with optimistic revision locking. */
export async function saveVideoOrder(db: D1Database, target: string, videoIds: string[], expectedRevision: number, actor: string): Promise<boolean> {
  const json = JSON.stringify(videoIds);
  const now = new Date().toISOString();
  const statement = expectedRevision === 0
    ? db.prepare('INSERT INTO video_placement_order (target, revision, order_json, editor, updated_at) VALUES (?, 1, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(target, json, actor, now)
    : db.prepare('UPDATE video_placement_order SET order_json = ?, editor = ?, updated_at = ?, revision = revision + 1 WHERE target = ? AND revision = ?')
      .bind(json, actor, now, target, expectedRevision);
  return (await statement.run()).meta.changes === 1;
}

/** Delete an explicit display order for one placement with optimistic revision locking. */
export async function deleteVideoOrder(db: D1Database, target: string, expectedRevision: number): Promise<boolean> {
  if (expectedRevision <= 0) return false;
  try {
    const result = await db.prepare('DELETE FROM video_placement_order WHERE target = ? AND revision = ?')
      .bind(target, expectedRevision).run();
    return result.meta.changes === 1;
  } catch (error) {
    if (isMissingTable(error, 'video_placement_order')) return false;
    throw error;
  }
}

/** Delete a single video override row so an imported video reverts cleanly to its default. */
export async function deleteVideoEdit(db: D1Database, target: string, videoId: string, expectedRevision: number): Promise<boolean> {
  if (expectedRevision <= 0) return false;
  const result = await db.prepare('DELETE FROM video_placement_edits WHERE target = ? AND video_id = ? AND revision = ?')
    .bind(target, videoId, expectedRevision).run();
  return result.meta.changes === 1;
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
