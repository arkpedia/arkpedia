import type { D1Database } from '@cloudflare/workers-types';
import type { ReleaseCandidate, ReleaseEntry } from './types';
import type { UpdateContent } from '@/lib/site-updates/types';

const superseded = `(state IN ('queued', 'needs_review') AND EXISTS (
  SELECT 1 FROM release_queue published WHERE published.pull_request = release_queue.pull_request
  AND published.state = 'published' AND published.updated_at >= release_queue.updated_at))
  OR (state = 'needs_review' AND EXISTS (
  SELECT 1 FROM release_queue published WHERE published.state = 'published'
  AND published.updated_at > release_queue.updated_at))`;
const fields = `source, base, fingerprint, pull_request AS pullRequest, title, paths, note,
  CASE WHEN ${superseded} THEN 'superseded' ELSE state END AS state,
  target, revision, updated_at AS updatedAt, version, review_origin AS reviewOrigin`;
type Row = Omit<ReleaseEntry, 'paths' | 'note'> & { paths: string; note: string | null };

function decode(row: Row): ReleaseEntry {
  return { ...row, paths: JSON.parse(row.paths), note: row.note === null ? null : JSON.parse(row.note) };
}

export function releaseStore(db: D1Database) {
  return {
    async list() {
      const { results } = await db.prepare(`SELECT ${fields} FROM release_queue
        ORDER BY CASE WHEN release_queue.state = 'publishing' THEN 0
          WHEN release_queue.state = 'published' OR (${superseded}) THEN 2 ELSE 1 END,
          updated_at DESC, source LIMIT 50`).all<Row>();
      return results.map(decode);
    },
    async read(source: string) {
      const row = await db.prepare(`SELECT ${fields} FROM release_queue WHERE source = ?`).bind(source).first<Row>();
      return row ? decode(row) : null;
    },
    async queue(candidate: ReleaseCandidate, actor: string) {
      return db.prepare(`INSERT INTO release_queue (source, base, fingerprint, pull_request, title, paths, state, updated_at, actor, version, review_origin)
        VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?) ON CONFLICT(source) DO UPDATE SET
          base = excluded.base, fingerprint = excluded.fingerprint, paths = excluded.paths, version = excluded.version,
          review_origin = excluded.review_origin, state = 'queued', target = NULL, revision = release_queue.revision + 1,
          updated_at = excluded.updated_at, actor = excluded.actor
        WHERE excluded.version IS NOT NULL AND release_queue.state IN ('queued', 'needs_review')
          AND release_queue.version IS NOT excluded.version RETURNING source`)
        .bind(candidate.source, candidate.base, candidate.fingerprint, candidate.pullRequest, candidate.title,
          JSON.stringify(candidate.paths), Date.now(), actor, candidate.version ?? null, candidate.reviewOrigin ?? null).first();
    },
    async saveNote(entry: ReleaseEntry, note: UpdateContent | null, actor: string) {
      return db.prepare(`UPDATE release_queue SET note = ?, updated_at = ?, actor = ?, revision = revision + 1
        WHERE source = ? AND state = 'queued' AND revision = ? RETURNING source`)
        .bind(note && JSON.stringify(note), Date.now(), actor, entry.source, entry.revision).first();
    },
    async start(entry: ReleaseEntry, target: string, actor: string) {
      try {
        return await db.prepare(`UPDATE release_queue SET state = 'publishing', target = ?, updated_at = ?, actor = ?, revision = revision + 1
          WHERE source = ? AND state = 'queued' AND revision = ? RETURNING source`)
          .bind(target, Date.now(), actor, entry.source, entry.revision).first();
      } catch (error) {
        if (error instanceof Error && /UNIQUE constraint failed: release_queue.state/.test(error.message)) return null;
        throw error;
      }
    },
    async needsReview(entry: ReleaseEntry) {
      return db.prepare(`UPDATE release_queue SET state = 'needs_review', updated_at = ?, revision = revision + 1
        WHERE source = ? AND target = ? AND state = 'publishing' AND revision = ? RETURNING source`)
        .bind(Date.now(), entry.source, entry.target, entry.revision).first();
    },
    async returnToQueue(entry: ReleaseEntry) {
      return db.prepare(`UPDATE release_queue SET state = 'queued', target = NULL, updated_at = ?, revision = revision + 1
        WHERE source = ? AND target = ? AND state = 'publishing' AND revision = ? RETURNING source`)
        .bind(Date.now(), entry.source, entry.target, entry.revision).first();
    },
    async finish(entry: ReleaseEntry) {
      const now = Date.now();
      // The announcement and its release transition commit together. A second
      // verifier sees no publishing row, so it cannot republish the note.
      await db.batch([
        db.prepare(`INSERT INTO site_updates (id, payload, major, revision, published_at, updated_at, actor)
          SELECT 'release-' || source, note, json_extract(note, '$.major'), 1, ?, ?, actor FROM release_queue
          WHERE source = ? AND target = ? AND state = 'publishing' AND note IS NOT NULL`)
          .bind(now, now, entry.source, entry.target),
        db.prepare(`UPDATE release_queue SET state = 'published', updated_at = ?, revision = revision + 1
          WHERE source = ? AND target = ? AND state = 'publishing'`)
          .bind(now, entry.source, entry.target),
      ]);
    },
  };
}

export type ReleaseStore = ReturnType<typeof releaseStore>;

export interface ReleaseChange { title: string; pullRequest: number; state: ReleaseEntry['state']; updatedAt: number; actor: string }

/** The builds last touched, newest first, with who touched them: Admin's overview feed. */
export async function recentReleaseChanges(db: D1Database, limit: number): Promise<ReleaseChange[]> {
  const { results } = await db.prepare(`SELECT title, pull_request AS pullRequest,
    CASE WHEN ${superseded} THEN 'superseded' ELSE state END AS state, updated_at AS updatedAt, actor
    FROM release_queue ORDER BY updated_at DESC, source LIMIT ?`).bind(limit).all<ReleaseChange>();
  return results;
}
