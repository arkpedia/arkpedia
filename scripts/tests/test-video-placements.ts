import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { applyVideoEdits, parseVideoLink, validVideoValue, type VideoDocument, type VideoValue } from '../../lib/dashboard/videoPlacements';
import { placementChanges } from '../../lib/dashboard/videoPlacementChange';
import { readVideoEdits, saveVideoEdits } from '../../lib/dashboard/videoPlacementStore';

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
