import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import endpoint from '../../pages/api/music/overlay';
import { isOverlayKey, OVERLAY_STALE_MS, type OverlayKeys } from '../../lib/music/overlayProtocol';
import { overlayStore } from '../../lib/music/overlayStore';
import { invoke, translationDatabase } from './helpers/translationContext';

const migration = readFileSync('migrations/accounts/0050_music_overlay.sql', 'utf8');
const headers = {
  host: 'www.arkpedia.net', origin: 'https://www.arkpedia.net',
  'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.7',
};
const state = { id: 'msr:123456', duration: 180, position: 3.5, playing: true };

function fixture(t: TestContext) {
  const { db, sqlite } = translationDatabase();
  sqlite.exec(migration);
  const limits = { limit: async ({ key }: { key: string }) => ({ success: key.startsWith('music-overlay') }) };
  const env = {
    ARKPEDIA_AUTH_URL: headers.origin, ARKPEDIA_ACCOUNTS_DB: db, BETTER_AUTH_SECRET: 'test-fixture'.repeat(4),
    ACCOUNT_TRAFFIC_LIMIT: limits, ACCOUNT_IP_LIMIT: limits,
  };
  const scope = globalThis as unknown as Record<symbol, unknown>;
  const context = Symbol.for('__cloudflare-context__');
  const before = scope[context];
  scope[context] = { env, ctx: {}, cf: {} };
  t.after(() => { scope[context] = before; sqlite.close(); });
  const request = (body: unknown) => invoke(endpoint, headers, {}, body);
  return { request, sqlite, db, env };
}

test('reader is view-only, only the current snapshot is visible, and revocation cannot be undone by a heartbeat', async t => {
  const { request, sqlite } = fixture(t);
  const start = await request({ action: 'start' });
  assert.equal(start.status, 200);
  assert.equal(start.headers['Cache-Control'], 'private, no-store');
  const { reader, writer } = start.data as OverlayKeys;
  assert.ok(isOverlayKey(reader) && isOverlayKey(writer) && reader !== writer);
  const read = () => request({ action: 'read', reader });
  const update = { action: 'update', writer, state, sentAt: Date.now() };
  assert.equal(((await read()).data as { state: unknown }).state, null);
  assert.equal((await request({ ...update, writer: reader })).status, 404);
  assert.equal((await request({ action: 'read', reader: writer })).status, 404);
  assert.equal((await request(update)).status, 200);
  await request({ action: 'stop', writer: reader });
  const result = (await read()).data as { state: unknown; ageMs: number };
  assert.ok(result.ageMs >= 0);
  assert.deepEqual(result, { state, ageMs: result.ageMs });
  const stored = JSON.stringify(sqlite.prepare('SELECT * FROM music_overlay').all());
  for (const privateValue of [reader, writer, headers['cf-connecting-ip']]) assert.ok(!stored.includes(privateValue));
  assert.equal((await request({ ...update, sentAt: update.sentAt + 1, state: null })).status, 200);
  assert.equal((await request(update)).status, 200);
  assert.equal(((await read()).data as { state: unknown }).state, null);
  const next = { ...state, id: 'E6n1Ga3445o' };
  assert.equal((await request({ ...update, sentAt: update.sentAt + 2, state: next })).status, 200);
  assert.deepEqual(((await read()).data as { state: unknown }).state, next);
  assert.equal((await request({ action: 'stop', writer })).status, 200);
  assert.equal((await read()).status, 404);
  assert.equal((await request({ ...update, sentAt: update.sentAt + 3 })).status, 404);
  assert.equal((await request({ action: 'stop', writer })).status, 200);
  assert.equal(sqlite.prepare('SELECT * FROM music_overlay').all().length, 0);
});

test('stale playback hides, the same source can resume, and inactivity expires both keys', async t => {
  const { db, sqlite } = fixture(t);
  for (const backend of [db, null]) {
    const now = Date.now();
    const store = (elapsed: number) => overlayStore(backend, now + elapsed);
    const { reader, writer } = await store(0).start();
    await store(0).update(writer, state, 1);
    assert.deepEqual(await store(250).read(reader), { state, ageMs: 250 });
    assert.deepEqual(await store(OVERLAY_STALE_MS).read(reader), { state: null, ageMs: OVERLAY_STALE_MS });
    await store(OVERLAY_STALE_MS).start();
    if (backend) assert.equal(sqlite.prepare('SELECT count(*) AS snapshots FROM music_overlay WHERE snapshot IS NOT NULL').get()?.snapshots, 0);
    const day = 86_400_000;
    assert.equal(await store(day).update(writer, state, 2), true);
    assert.deepEqual(await store(day).read(reader), { state, ageMs: 0 });
    assert.equal(await store(31 * day).update(writer, state, 3), false);
    assert.equal(await store(31 * day).read(reader), null);
    await store(31 * day).start();
  }
  const rows = sqlite.prepare('SELECT snapshot FROM music_overlay').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].snapshot, null);
});

test('bound the request surface and avoid storage when ingress protections are unavailable', async t => {
  const { request, env } = fixture(t);
  const start = { action: 'start' };
  assert.equal((await invoke(endpoint, headers, {})).status, 405);
  assert.equal((await invoke(endpoint, headers, { reader: 'unsafe' }, start)).status, 400);
  assert.equal((await invoke(endpoint, { ...headers, origin: 'https://example.com' }, {}, start)).status, 403);
  assert.equal((await invoke(endpoint, { ...headers, 'content-type': 'text/plain' }, {}, start)).status, 415);
  for (const input of [null, [], {}, { action: 'read', reader: 'bad' }, { ...start, writer: 'bad' }]) {
    assert.equal((await request(input)).status, 400);
  }
  const update = { action: 'update', writer: 'a'.repeat(64), state, sentAt: 1 };
  for (const invalid of [{ id: 'x' }, { position: -1 }, { position: Infinity }, { duration: 86401 },
    { playing: 1 }, { url: 'https://example.com' }, { title: 'Arbitrary text' }]) {
    assert.equal((await request({ ...update, state: { ...state, ...invalid } })).status, 400);
  }
  assert.equal((await request({ ...update, sentAt: null })).status, 400);
  env.ACCOUNT_IP_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await request(start)).status, 429);
  env.BETTER_AUTH_SECRET = '';
  assert.equal((await request(start)).status, 503);
});

test('bound link creation separately from polling and stopping existing sources', async t => {
  const { request } = fixture(t);
  t.mock.method(Date, 'now', () => 1_800_000_000_000);
  const { reader, writer } = (await request({ action: 'start' })).data as OverlayKeys;
  for (let i = 1; i < 12; i++) assert.equal((await request({ action: 'start' })).status, 200);
  assert.equal((await request({ action: 'start' })).status, 429);
  assert.equal((await request({ action: 'read', reader })).status, 200);
  assert.equal((await request({ action: 'stop', writer })).status, 200);
});
