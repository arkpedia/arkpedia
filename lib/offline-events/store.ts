import type { D1Database } from '@cloudflare/workers-types';
import type { CommunityEvent } from '@/lib/schedule/eventTypes';
import { offlineEventKey, type OfflineEventDraft } from './drafts';

interface Row extends Omit<OfflineEventDraft, 'event'> { payload: string }

export async function listOfflineEventDrafts(db: D1Database): Promise<OfflineEventDraft[]> {
  const { results } = await db.prepare(`SELECT id, revision, published_at AS publishedAt, payload
    FROM offline_events ORDER BY published_at IS NOT NULL, updated_at DESC, id`).all<Row>();
  return results.map(({ payload, ...draft }) => ({ ...draft, event: JSON.parse(payload) }));
}

export interface OfflineEventChange { id: string; name: string; publishedAt: number | null; updatedAt: number; actor: string }

/** The offline events last imported, saved or published, newest first: Admin's overview feed. */
export async function recentOfflineEventChanges(db: D1Database, limit: number): Promise<OfflineEventChange[]> {
  const { results } = await db.prepare(`SELECT id, json_extract(payload, '$.name') AS name, published_at AS publishedAt,
    updated_at AS updatedAt, actor FROM offline_events ORDER BY updated_at DESC, id LIMIT ?`).bind(limit).all<OfflineEventChange>();
  return results;
}

export async function readOfflineEventDraft(db: D1Database, id: string): Promise<OfflineEventDraft | null> {
  const row = await db.prepare(`SELECT id, revision, published_at AS publishedAt, payload
    FROM offline_events WHERE id = ?`).bind(id).first<Row>();
  if (!row) return null;
  const { payload, ...draft } = row;
  return { ...draft, event: JSON.parse(payload) };
}

export async function readPublishedOfflineEvents(db: D1Database): Promise<CommunityEvent[]> {
  const { results } = await db.prepare('SELECT payload FROM offline_events WHERE published_at IS NOT NULL')
    .all<{ payload: string }>();
  return results.map(({ payload }) => JSON.parse(payload));
}

export async function importOfflineEventDrafts(db: D1Database, events: CommunityEvent[], actor: string) {
  if (!events.length) return 0;
  const now = Date.now();
  const results = await db.batch(events.map(event => db.prepare(`INSERT INTO offline_events
    (id, event_key, payload, updated_at, actor) VALUES (?, ?, ?, ?, ?) ON CONFLICT(event_key) DO NOTHING`)
    .bind(crypto.randomUUID(), offlineEventKey(event), JSON.stringify(event), now, actor)));
  return results.reduce((count, result) => count + result.meta.changes, 0);
}

export async function saveOfflineEvent(db: D1Database, id: string, revision: number, event: CommunityEvent, actor: string, published: boolean) {
  const key = offlineEventKey(event);
  return db.prepare(`UPDATE offline_events SET event_key = ?, payload = ?, updated_at = ?, actor = ?, revision = revision + 1
    WHERE id = ? AND revision = ? AND (published_at IS NOT NULL) = ?
    AND NOT EXISTS (SELECT 1 FROM offline_events WHERE event_key = ? AND id <> ?) RETURNING id`)
    .bind(key, JSON.stringify(event), Date.now(), actor, id, revision, Number(published), key, id).first<{ id: string }>();
}

export async function decideOfflineEventDraft(db: D1Database, id: string, revision: number, action: 'publish' | 'discard', actor: string) {
  const now = Date.now();
  const pending = 'WHERE id = ? AND revision = ? AND published_at IS NULL RETURNING id';
  return action === 'publish'
    ? db.prepare(`UPDATE offline_events SET published_at = ?, updated_at = ?, actor = ?, revision = revision + 1 ${pending}`)
      .bind(now, now, actor, id, revision).first<{ id: string }>()
    : db.prepare(`DELETE FROM offline_events ${pending}`).bind(id, revision).first<{ id: string }>();
}

export async function removePublishedOfflineEvent(db: D1Database, id: string, revision: number) {
  return db.prepare('DELETE FROM offline_events WHERE id = ? AND revision = ? AND published_at IS NOT NULL RETURNING id')
    .bind(id, revision).first<{ id: string }>();
}
