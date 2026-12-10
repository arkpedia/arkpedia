import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { applyVideoEdits, parseVideoLink, validVideoValue, type VideoDocument, type VideoValue } from '../../lib/dashboard/videoPlacements';
import { placementChanges, placementOrderChange, placementResetOrderChange, placementRevertChange, VideoChangeError } from '../../lib/dashboard/videoPlacementChange';
import { deleteVideoEdit, deleteVideoOrder, readVideoEdits, readVideoOrder, saveVideoEdits, saveVideoOrder } from '../../lib/dashboard/videoPlacementStore';
import { createVideoPlacementsDemo } from '../../components/dashboard/videoPlacementsDemo';

const value: VideoValue = { videoId: 'abcdefghijk', title: 'First guide', creator: 'Guide maker', kind: 'guides', startSeconds: 83 };
const ccb = { id: 'ccb:1:site', label: 'CCB #1 · Site', scope: 'ccb' } as const;
const hcm = { id: 'hcm:2:site', label: 'HCM #2 · Site', scope: 'hcm' } as const;
const source: VideoDocument = { target: ccb, rows: [{ ...value, revision: 0, customized: false, removed: false }] };
const destination: VideoDocument = { target: hcm, rows: [] };

test('video links retain chapter offsets and only recognize YouTube hosts and IDs', () => {
  for (const link of ['https://www.youtube.com/watch?v=abcdefghijk&t=1m23s', 'https://youtu.be/abcdefghijk?t=83', 'https://www.youtube.com/embed/abcdefghijk?start=83']) {
    assert.deepEqual(parseVideoLink(link), { videoId: value.videoId, startSeconds: 83 });
  }
  for (const link of ['javascript:alert(1)', 'https://www.youtube.com.evil.example/watch?v=abcdefghijk',
    'https://youtu.be/abcdefghijk?t=garbage', 'https://youtu.be/abcdefghijk?t=-1', 'https://www.youtube.com@evil.test/watch?v=abcdefghijk']) {
    assert.equal(parseVideoLink(link), null);
  }
  assert.ok(!validVideoValue({ ...value, kind: 'music' }, 'ccb'));
  assert.ok(!validVideoValue({ ...value, startSeconds: -1 }, 'operator'));
});

test('move is atomic at both revisions, survives refreshed imports and keeps other appearances', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = { prepare: (sql: string) => ({
    bind: (...args: (number | string)[]) => ({
      run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    }),
  }) } as unknown as D1Database;
  try {
    sqlite.exec(readFileSync('migrations/accounts/0041_video_placements.sql', 'utf8'));
    const move = { action: 'move', target: ccb.id, videoId: value.videoId, revision: 0, destination: hcm.id, value };
    const changes = placementChanges(move, source, destination);
    assert.ok(await saveVideoEdits(db, changes, 'editor'));
    assert.equal(await saveVideoEdits(db, changes, 'second editor'), false);
    const imported = [{ ...value, title: 'Changed in next import' }];
    const projected = async (target: string, base: VideoValue[]) =>
      applyVideoEdits(base, await readVideoEdits(db, target), v => v.videoId, v => v);
    assert.deepEqual(await projected(ccb.id, imported), []);
    assert.deepEqual(await projected(hcm.id, []), [value]);
    assert.deepEqual(await projected('ccb:2:site', imported), imported);
    // A destination conflict must also leave the source untouched.
    const competing = { ...changes[0], target: 'ccb:2:site' };
    assert.equal(await saveVideoEdits(db, [competing, changes[1]], 'second editor'), false);
    assert.deepEqual(await readVideoEdits(db, competing.target), []);

    assert.throws(() => placementChanges({ ...move, action: 'add' }, source, source), /already exists/);
    assert.throws(() => placementChanges(move, source, { ...destination, rows: source.rows }), /already assigned/);
    const suppressed = { ...source, rows: [{ ...source.rows[0], revision: 1, removed: true, customized: true }] };
    assert.ok(await saveVideoEdits(db, placementChanges({ action: 'save', videoId: value.videoId, revision: 1, value }, suppressed, suppressed), 'editor'));
    assert.deepEqual(await projected(ccb.id, imported), [value]);
    const replace = { action: 'save', videoId: value.videoId, revision: 1, value: { ...value, videoId: 'anotherClip' } };
    const active = { ...destination, rows: [{ ...source.rows[0], customized: true, revision: 1 }] };
    assert.ok(await saveVideoEdits(db, placementChanges(replace, active, active), 'editor'));
    assert.deepEqual(await projected(hcm.id, imported), [replace.value]);
  } finally { sqlite.close(); }
});

test('video reorder enforces revision locking, validates full active sets, and survives future imports', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = { prepare: (sql: string) => ({
    bind: (...args: (number | string)[]) => ({
      run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    }),
  }) } as unknown as D1Database;
  try {
    sqlite.exec(readFileSync('migrations/accounts/0041_video_placements.sql', 'utf8'));
    // Older staging DB without 0045 still returns null cleanly.
    assert.equal(await readVideoOrder(db, ccb.id), null);

    sqlite.exec(readFileSync('migrations/accounts/0045_video_placement_order.sql', 'utf8'));
    const v1: VideoValue = { videoId: 'imported001', title: 'First import', creator: 'A', kind: 'guides', startSeconds: 0 };
    const v2: VideoValue = { videoId: 'imported002', title: 'Second import', creator: 'B', kind: 'clears', startSeconds: 0 };
    const v3: VideoValue = { videoId: 'customAdd03', title: 'Custom pick', creator: 'C', kind: 'guides', startSeconds: 12 };
    const removedRow = { videoId: 'removedRow4', title: 'Removed', creator: 'D', kind: 'clears', startSeconds: 0, revision: 1, customized: true, removed: true };

    const doc: VideoDocument = {
      target: ccb,
      orderRevision: 0,
      rows: [
        { ...v3, revision: 1, customized: true, removed: false },
        { ...v1, revision: 0, customized: false, removed: false },
        { ...v2, revision: 0, customized: false, removed: false },
        removedRow,
      ],
    };

    // Reject partial list, duplicates, removed IDs, and stale revisions.
    assert.throws(() => placementOrderChange({ action: 'reorder', revision: 0, videoIds: [v2.videoId, v1.videoId] }, doc),
      (e: unknown) => e instanceof VideoChangeError && e.status === 409);
    assert.throws(() => placementOrderChange({ action: 'reorder', revision: 0, videoIds: [v2.videoId, v2.videoId, v1.videoId] }, doc),
      (e: unknown) => e instanceof VideoChangeError && e.status === 400);
    assert.throws(() => placementOrderChange({ action: 'reorder', revision: 1, videoIds: [v2.videoId, v1.videoId, v3.videoId] }, doc),
      (e: unknown) => e instanceof VideoChangeError && e.status === 409);
    assert.throws(() => placementOrderChange({ action: 'reorder', revision: 0, videoIds: [v1.videoId] }, { target: ccb, orderRevision: 0, rows: [doc.rows[1]] }),
      (e: unknown) => e instanceof VideoChangeError && e.status === 400);

    // Save initial reorder: imported v2 first, then custom v3, then imported v1.
    const firstOrder = placementOrderChange({ action: 'reorder', revision: 0, videoIds: [v2.videoId, v3.videoId, v1.videoId] }, doc);
    assert.equal(await saveVideoOrder(db, ccb.id, firstOrder.videoIds, firstOrder.revision, 'editor-a'), true);
    // Concurrent stale writer at revision 0 is rejected atomically.
    assert.equal(await saveVideoOrder(db, ccb.id, [v1.videoId, v2.videoId, v3.videoId], 0, 'editor-b'), false);
    assert.deepEqual(await readVideoOrder(db, ccb.id), { videoIds: [v2.videoId, v3.videoId, v1.videoId], revision: 1 });
    // Reordering imported videos leaves video_placement_edits untouched.
    assert.deepEqual(await readVideoEdits(db, ccb.id), []);

    // Second reorder increments revision to 2; stale revision 1 fails.
    assert.equal(await saveVideoOrder(db, ccb.id, [v1.videoId, v3.videoId, v2.videoId], 1, 'editor-a'), true);
    assert.equal(await saveVideoOrder(db, ccb.id, [v3.videoId, v1.videoId, v2.videoId], 1, 'editor-b'), false);
    const saved = await readVideoOrder(db, ccb.id);
    assert.deepEqual(saved, { videoIds: [v1.videoId, v3.videoId, v2.videoId], revision: 2 });

    // Future import updates v1's title and introduces a brand-new v4; explicit order stays intact with v4 after it.
    const v4: VideoValue = { videoId: 'freshImp004', title: 'Fresh import', creator: 'E', kind: 'clears', startSeconds: 0 };
    const edits = [{ value: v3, revision: 1, removed: false }];
    const rendered = applyVideoEdits([{ ...v1, title: 'Updated import title' }, v2, v4], edits, v => v.videoId, v => v, saved!.videoIds);
    assert.deepEqual(rendered.map(v => v.videoId), [v1.videoId, v3.videoId, v2.videoId, v4.videoId]);
    assert.equal(rendered[0].title, 'Updated import title');
  } finally { sqlite.close(); }
});

test('admin preview demo persists reorders and rejects stale revisions', async () => {
  const demo = createVideoPlacementsDemo();
  const initialRes = demo(new URL('https://admin.example/api/dashboard/videos?target=community'));
  const initial = await initialRes.json() as VideoDocument;
  assert.equal(initial.orderRevision, 0);
  assert.ok(initial.rows.length >= 3);
  const reorderedIds = [...initial.rows.map(r => r.videoId)].reverse();

  const saveRes = demo(new URL('https://admin.example/api/dashboard/videos'), {
    method: 'POST',
    body: JSON.stringify({ action: 'reorder', target: 'community', revision: 0, videoIds: reorderedIds }),
  });
  assert.equal(saveRes.status, 200);
  const saveBody = await saveRes.json() as { saved: boolean; orderRevision: number };
  assert.equal(saveBody.saved, true);
  assert.equal(saveBody.orderRevision, 1);

  const after = await demo(new URL('https://admin.example/api/dashboard/videos?target=community')).json() as VideoDocument;
  assert.equal(after.orderRevision, 1);
  assert.deepEqual(after.rows.map(r => r.videoId), reorderedIds);

  const staleRes = demo(new URL('https://admin.example/api/dashboard/videos'), {
    method: 'POST',
    body: JSON.stringify({ action: 'reorder', target: 'community', revision: 0, videoIds: reorderedIds }),
  });
  assert.equal(staleRes.status, 409);

  // Reset custom order restores revision 0 and default order.
  const resetRes = demo(new URL('https://admin.example/api/dashboard/videos'), {
    method: 'POST',
    body: JSON.stringify({ action: 'reset-order', target: 'community', revision: 1 }),
  });
  assert.equal(resetRes.status, 200);
  const afterReset = await demo(new URL('https://admin.example/api/dashboard/videos?target=community')).json() as VideoDocument;
  assert.equal(afterReset.orderRevision, 0);
});

test('video reset-order and revert-to-default validate revisions and delete D1 rows cleanly', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = { prepare: (sql: string) => ({
    bind: (...args: (number | string)[]) => ({
      run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    }),
  }) } as unknown as D1Database;
  try {
    sqlite.exec(readFileSync('migrations/accounts/0041_video_placements.sql', 'utf8'));
    sqlite.exec(readFileSync('migrations/accounts/0045_video_placement_order.sql', 'utf8'));

    assert.equal(await saveVideoOrder(db, ccb.id, [value.videoId], 0, 'editor'), true);
    const docWithOrder: VideoDocument = {
      target: ccb,
      orderRevision: 1,
      rows: [
        { ...value, revision: 1, customized: true, removed: false, imported: true },
        { ...value, videoId: 'adminOnly01', revision: 1, customized: true, removed: false, imported: false },
      ],
    };
    assert.throws(() => placementResetOrderChange({ action: 'reset-order', revision: 0 }, docWithOrder),
      (e: unknown) => e instanceof VideoChangeError && e.status === 400);
    assert.throws(() => placementResetOrderChange({ action: 'reset-order', revision: 2 }, docWithOrder),
      (e: unknown) => e instanceof VideoChangeError && e.status === 409);
    const reset = placementResetOrderChange({ action: 'reset-order', revision: 1 }, docWithOrder);
    assert.equal(await deleteVideoOrder(db, ccb.id, reset.revision), true);
    assert.equal(await readVideoOrder(db, ccb.id), null);

    // Revert rejects admin-only videos and stale revisions, succeeds on customized imported rows.
    assert.throws(() => placementRevertChange({ action: 'revert', videoId: 'adminOnly01', revision: 1 }, docWithOrder),
      (e: unknown) => e instanceof VideoChangeError && e.status === 400);
    assert.throws(() => placementRevertChange({ action: 'revert', videoId: value.videoId, revision: 2 }, docWithOrder),
      (e: unknown) => e instanceof VideoChangeError && e.status === 409);

    assert.equal(await saveVideoEdits(db, [{ target: ccb.id, value, revision: 0, removed: false }], 'editor'), true);
    const revert = placementRevertChange({ action: 'revert', videoId: value.videoId, revision: 1 }, docWithOrder);
    assert.equal(await deleteVideoEdit(db, ccb.id, revert.videoId, 99), false);
    assert.equal(await deleteVideoEdit(db, ccb.id, revert.videoId, revert.revision), true);
    assert.deepEqual(await readVideoEdits(db, ccb.id), []);
  } finally { sqlite.close(); }
});
