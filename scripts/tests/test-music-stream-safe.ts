import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { BUILT_IN_RULES_ONLY, claimRiskReasons, hasMusicClaimRisk, streamSafeVerdict } from '../../lib/music/claimRisk';
import { refilterQueue, songAllowed } from '../../lib/music/songFilter';
import { loadStreamSafeOverrides, parseStreamSafeOverrides } from '../../lib/music/streamSafeOverrides';
import { parseStreamSafeChange } from '../../lib/dashboard/musicStreamSafe';
import { publicStreamSafeOverrides, readStreamSafeEdits, saveStreamSafeEdit } from '../../lib/dashboard/musicStreamSafeStore';

const flaggedArtist = { videoId: 'aaaaaaaaaaa', artist: 'Yuki Hayashi' };
const plain = { videoId: 'bbbbbbbbbbb', artist: 'Adam Gubman' };

test('an editor verdict beats the built-in rules in both directions', () => {
  assert.equal(hasMusicClaimRisk(flaggedArtist, BUILT_IN_RULES_ONLY), true);
  assert.equal(hasMusicClaimRisk(flaggedArtist, { aaaaaaaaaaa: 'cleared' }), false);
  // A flag baked into a published catalogue is a rule like any other.
  assert.equal(hasMusicClaimRisk({ ...plain, copyright: true }, { bbbbbbbbbbb: 'cleared' }), false);
  // A reported Monster Siren recording, cleared by its msr: id.
  assert.equal(hasMusicClaimRisk({ songId: '048708' }, BUILT_IN_RULES_ONLY), true);
  assert.equal(hasMusicClaimRisk({ songId: '048708' }, { 'msr:048708': 'cleared' }), false);
  assert.equal(hasMusicClaimRisk(plain, BUILT_IN_RULES_ONLY), false);
  assert.equal(hasMusicClaimRisk(plain, { bbbbbbbbbbb: 'blocked' }), true);
  // Even the hardcoded Miss You exception gives way to an editor.
  assert.equal(hasMusicClaimRisk({ songId: '514540' }, { 'msr:514540': 'blocked' }), true);
});

test('verdicts reach every shape a list filters: catalogue rows, queue tracks and album songs', () => {
  const overrides = { bbbbbbbbbbb: 'blocked', 'msr:123456': 'blocked' } as const;
  // A queue track names its song by id and carries the cid, not the videoId.
  assert.equal(streamSafeVerdict({ id: 'bbbbbbbbbbb', cid: '999999' }, overrides), 'blocked');
  // An album song names it by trackId.
  assert.equal(streamSafeVerdict({ trackId: 'bbbbbbbbbbb', songId: '999999' }, overrides), 'blocked');
  // A verdict on the Monster Siren recording covers its YouTube listing too.
  assert.equal(streamSafeVerdict({ id: 'ccccccccccc', cid: '123456' }, overrides), 'blocked');
  const safe = { excludeCopyrighted: true, includeEndfield: true, streamSafe: overrides };
  assert.equal(songAllowed(safe, { id: 'bbbbbbbbbbb' }), false);
  assert.equal(songAllowed({ ...safe, excludeCopyrighted: false }, { id: 'bbbbbbbbbbb' }), true);
});

test('verdicts that arrive after the queue was built move songs in and out of it', () => {
  const catalogue = [{ id: 'aaaaaaaaaaa', artist: 'Yuki Hayashi' }, { id: 'bbbbbbbbbbb', artist: 'Adam Gubman' }, { id: 'ccccccccccc' }];
  const rulesOnly = { excludeCopyrighted: true, includeEndfield: true, streamSafe: BUILT_IN_RULES_ONLY };
  const queue = catalogue.filter(song => songAllowed(rulesOnly, song));
  assert.deepEqual(queue.map(song => song.id), ['bbbbbbbbbbb', 'ccccccccccc']);
  const after = { ...rulesOnly, streamSafe: { aaaaaaaaaaa: 'cleared', bbbbbbbbbbb: 'blocked' } as const };
  const result = refilterQueue({ queue, queueIndex: 0, shuffleOrder: null, catalogue, before: rulesOnly, after, toTrack: song => song, playlistIds: null });
  assert.deepEqual(result.queue.map(song => song.id), ['ccccccccccc', 'aaaaaaaaaaa']);
  // With the verdicts on both sides (the refs already updated) the cleared song never joins: the bug this guards.
  const stale = refilterQueue({ queue, queueIndex: 0, shuffleOrder: null, catalogue, before: after, after, toTrack: song => song, playlistIds: null });
  assert.ok(!stale.queue.some(song => song.id === 'aaaaaaaaaaa'));
});

test('the admin tab can say why the rules flag a song', () => {
  assert.deepEqual(claimRiskReasons({ artist: 'MSR & Yuki Hayashi', copyright: true }), [
    { reason: 'catalogue-flag' }, { reason: 'flagged-artist', detail: 'Yuki Hayashi' },
  ]);
  assert.deepEqual(claimRiskReasons({ songId: '514540', artist: 'ZOEE' }), [{ reason: 'cleared-recording' }]);
  assert.deepEqual(claimRiskReasons(plain), []);
});

test('the public list keeps well-formed rows and falls back to the rules when unavailable', async () => {
  assert.deepEqual(parseStreamSafeOverrides({ overrides: { bbbbbbbbbbb: 'blocked', 'msr:12': 'cleared', 'bad id!': 'blocked', ccccccccccc: 'maybe' } }),
    { bbbbbbbbbbb: 'blocked', 'msr:12': 'cleared' });
  assert.equal(parseStreamSafeOverrides(null), BUILT_IN_RULES_ONLY);
  assert.equal(await loadStreamSafeOverrides(async () => ({ ok: false, json: async () => ({}) })), BUILT_IN_RULES_ONLY);
  assert.equal(await loadStreamSafeOverrides(async () => { throw new Error('offline'); }), BUILT_IN_RULES_ONLY);
  assert.deepEqual(await loadStreamSafeOverrides(async () => ({ ok: true, json: async () => ({ overrides: { bbbbbbbbbbb: 'blocked' } }) })),
    { bbbbbbbbbbb: 'blocked' });
});

test('changes are checked before they reach the database', () => {
  const change = { trackId: 'bbbbbbbbbbb', verdict: 'blocked', note: ' Claimed on a stream ', revision: 0 };
  assert.deepEqual(parseStreamSafeChange(change), { ...change, note: 'Claimed on a stream' });
  assert.ok(parseStreamSafeChange({ ...change, verdict: null }));
  for (const bad of [{ ...change, trackId: 'not a track' }, { ...change, verdict: 'hidden' }, { ...change, revision: -1 },
    { ...change, revision: 1.5 }, { ...change, note: 'x'.repeat(501) }, null]) {
    assert.equal(parseStreamSafeChange(bad), null, JSON.stringify(bad));
  }
});

test('saves reject stale revisions and readers see only the verdicts that are set', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(readFileSync('migrations/accounts/0042_music_stream_safe.sql', 'utf8'));
    const statement = (sql: string, values: (string | number | null)[] = []) => ({
      all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
    });
    const db = { prepare: (sql: string) => ({ ...statement(sql), bind: (...values: (string | number | null)[]) => statement(sql, values) }) } as unknown as D1Database;

    const first = await saveStreamSafeEdit(db, { trackId: 'bbbbbbbbbbb', verdict: 'blocked', note: 'Claimed', revision: 0 }, 'editor-a');
    assert.equal(first?.revision, 1);
    assert.equal(await saveStreamSafeEdit(db, { trackId: 'bbbbbbbbbbb', verdict: 'cleared', note: '', revision: 0 }, 'editor-b'), null);
    await saveStreamSafeEdit(db, { trackId: 'msr:048708', verdict: 'cleared', note: 'Released', revision: 0 }, 'editor-a');
    assert.deepEqual({ ...publicStreamSafeOverrides(await readStreamSafeEdits(db)) }, { bbbbbbbbbbb: 'blocked', 'msr:048708': 'cleared' });

    const back = await saveStreamSafeEdit(db, { trackId: 'bbbbbbbbbbb', verdict: null, note: 'Back to the rules', revision: 1 }, 'editor-b');
    assert.deepEqual([back?.verdict, back?.revision, back?.editor, back?.note], [null, 2, 'editor-b', 'Back to the rules']);
    assert.deepEqual({ ...publicStreamSafeOverrides(await readStreamSafeEdits(db)) }, { 'msr:048708': 'cleared' });
    assert.throws(() => sqlite.exec("INSERT INTO music_stream_safe (track_id, verdict, editor, updated_at) VALUES ('x', 'maybe', 'a', 'b')"));
  } finally {
    sqlite.close();
  }
});
