import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { mergeOfflineEvents, parseOfflineEvent, parseOfflineEventBatch } from '../../lib/offline-events/drafts';
import {
  decideOfflineEventDraft,
  importOfflineEventDrafts,
  listOfflineEventDrafts,
  readOfflineEventDraft,
  readPublishedOfflineEvents,
  removePublishedOfflineEvent,
  saveOfflineEvent,
} from '../../lib/offline-events/store';

const event = {
  name: 'Sample Endfield pop-up', country: 'Japan', lat: 35.67, lng: 139.76,
  startTime: '2026-12-16T10:00:00+09:00', endTime: '2026-12-21T18:00:00+09:00',
  url: 'https://example.org/event', kind: 'collab',
};
const editor = 'editor@example.com';

test('draft batches validate every row before it can reach the editor', () => {
  assert.deepEqual(parseOfflineEventBatch({ events: [event] }), [event]);
  for (const invalid of [
    { lat: 99 }, { lng: '139' }, { startTime: '2026-12-16T10:00:00' }, { startTime: '2026-12-16T24:00:00+09:00' },
    { startTime: '2026-11-31T10:00:00+09:00' }, { endTime: event.startTime }, { url: 'javascript:alert(1)' },
    { url: 'https://user:pass@example.org/event' }, { kind: 'unknown' },
  ]) assert.throws(() => parseOfflineEventBatch({ events: [event, { ...event, ...invalid }] }), /Event 2/);
  assert.throws(() => parseOfflineEventBatch({ events: Array(26).fill(event) }), /1–25/);
});

test('duplicates and stale decisions are safe and World only receives approved events', async () => {
  const sqlite = new DatabaseSync(':memory:');
  type SqlValue = string | number | null;
  const db = {
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      return {
        all: async () => ({ results: statement.all() }),
        bind: (...args: SqlValue[]) => ({
          first: async () => statement.get(...args) ?? null,
          run: () => ({ meta: { changes: Number(statement.run(...args).changes) } }),
        }),
      };
    },
    async batch(statements: { run: () => unknown }[]) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
  try {
    sqlite.exec(readFileSync('migrations/accounts/0039_offline_events.sql', 'utf8'));
    const candidate = parseOfflineEvent(event);
    assert.equal(await importOfflineEventDrafts(db, [candidate, { ...candidate, name: candidate.name.toUpperCase() }], editor), 1);
    assert.equal(await importOfflineEventDrafts(db, [candidate], editor), 0);
    const [draft] = await listOfflineEventDrafts(db);
    assert.equal(draft.publishedAt, null);
    assert.deepEqual(await readPublishedOfflineEvents(db), []);

    const edited = { ...candidate, name: 'Reviewed Endfield pop-up' };
    assert.equal(await saveOfflineEvent(db, draft.id, 1, edited, editor, true), null);
    assert.ok(await saveOfflineEvent(db, draft.id, 1, edited, editor, false));
    assert.equal(await decideOfflineEventDraft(db, draft.id, 1, 'publish', editor), null);
    assert.ok(await decideOfflineEventDraft(db, draft.id, 2, 'publish', editor));
    assert.equal(await decideOfflineEventDraft(db, draft.id, 3, 'discard', editor), null);
    assert.equal(await saveOfflineEvent(db, draft.id, 3, edited, editor, false), null);
    assert.deepEqual(await readPublishedOfflineEvents(db), [edited]);
    assert.deepEqual(mergeOfflineEvents([candidate], [edited]), [candidate, edited]);
    const canonical = { ...edited, url: 'https://example.org/official' };
    assert.deepEqual(mergeOfflineEvents([canonical], [edited]), [canonical]);

    assert.equal(await importOfflineEventDrafts(db, [candidate], editor), 1);
    const [newDraft, published] = await listOfflineEventDrafts(db);
    assert.ok(published.publishedAt);
    assert.equal(await saveOfflineEvent(db, published.id, published.revision, candidate, editor, true), null);
    const corrected = { ...edited, url: 'https://example.org/updated-source', endTime: '2026-12-22T18:00:00+09:00' };
    assert.ok(await saveOfflineEvent(db, published.id, published.revision, corrected, editor, true));
    assert.equal(await saveOfflineEvent(db, published.id, published.revision, edited, editor, true), null);
    const [, updated] = await listOfflineEventDrafts(db);
    assert.deepEqual(updated, { ...published, revision: published.revision + 1, event: corrected });
    assert.equal(await decideOfflineEventDraft(db, updated.id, updated.revision, 'publish', editor), null);
    assert.equal(await removePublishedOfflineEvent(db, newDraft.id, newDraft.revision), null);
    assert.deepEqual(await readOfflineEventDraft(db, newDraft.id), newDraft);
    assert.ok(await decideOfflineEventDraft(db, newDraft.id, newDraft.revision, 'discard', editor));
    assert.equal(await readOfflineEventDraft(db, newDraft.id), null);
    assert.deepEqual(await readPublishedOfflineEvents(db), [corrected]);

    assert.equal(await removePublishedOfflineEvent(db, updated.id, updated.revision - 1), null);
    assert.ok(await removePublishedOfflineEvent(db, updated.id, updated.revision));
    assert.deepEqual(await readPublishedOfflineEvents(db), []);
    assert.deepEqual(await listOfflineEventDrafts(db), []);
  } finally { sqlite.close(); }
});
