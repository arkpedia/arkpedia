import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import endpoint from '../../pages/api/music/standalone';
import { isOverlayKey } from '../../lib/music/overlayProtocol';
import type { StandaloneKeys, StandaloneState, StandaloneView } from '../../lib/music/standaloneProtocol';
import { invoke, translationDatabase } from './helpers/translationContext';

const origin = 'https://www.arkpedia.net';
const headers = { host: 'www.arkpedia.net', origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.18' };
const settings = { tracks: ['msr:123456', 'E6n1Ga3445o'], volume: 70, streamSafe: true, shuffle: false, repeat: 'all' };

async function session(t: TestContext) {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  const { db, sqlite } = translationDatabase();
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const name of ['0050_music_overlay', '0051_music_standalone']) {
    sqlite.exec(readFileSync(`migrations/accounts/${name}.sql`, 'utf8'));
  }
  const limits = { limit: async ({ key }: { key: string }) => ({ success: key.startsWith('music-standalone') }) };
  const env = {
    ARKPEDIA_AUTH_URL: origin, ARKPEDIA_ACCOUNTS_DB: db, BETTER_AUTH_SECRET: 'test-only'.repeat(4),
    ACCOUNT_TRAFFIC_LIMIT: limits, ACCOUNT_IP_LIMIT: limits,
  };
  const scope = globalThis as unknown as Record<symbol, unknown>;
  const context = Symbol.for('__cloudflare-context__');
  const before = scope[context];
  scope[context] = { env, ctx: {}, cf: {} };
  t.after(() => { scope[context] = before; sqlite.close(); });
  async function post(body: object, expected = 200) {
    const response = await invoke(endpoint, headers, {}, JSON.parse(JSON.stringify(body)));
    assert.equal(response.status, expected);
    assert.equal(response.headers['Cache-Control'], 'private, no-store');
    return response.data;
  }
  const { source, dock } = await post({ action: 'start', settings }) as StandaloneKeys;
  const read = async (includeSettings = false, version?: number) =>
    await post({ action: 'read', dock, includeSettings, version }) as StandaloneView;
  const load = async () => await post({ action: 'load', source }) as {
    state: StandaloneState; ack: number; settings: typeof settings; lease: string;
  };
  const command = (type: string, expected = 200, version = 1) => post({ action: 'command', dock, version, command: { type } }, expected);
  const advance = (elapsed: number) => { now += elapsed; };
  return { sqlite, post, load, source, dock, command, advance, read };
}

test('independent source and dock permissions, bounded inputs and permanent revocation', async t => {
  const { post, source, dock, load, sqlite, read } = await session(t);
  assert.ok(isOverlayKey(source) && isOverlayKey(dock) && source !== dock);
  assert.equal((await read()).online, false);
  await post({ action: 'load', source: dock }, 404);
  await post({ action: 'read', dock: source, includeSettings: true }, 404);
  await post({ action: 'command', version: 1, dock: source, command: { type: 'play' } }, 404);
  await post({ action: 'stop', dock: source });
  const { state, lease } = await load();
  const sync = { action: 'sync', source, state, lease, ack: 0 };
  await post({ ...sync, lease: source }, 409);
  await post({ ...sync, state: { ...state, url: origin } }, 400);
  await post({ ...sync, state: { ...state, volume: -1 } }, 400);
  await post({ ...sync, ack: 999 }, 400);
  for (const tracks of [[], [origin], Array(2001).fill('msr:123456')]) {
    await post({ action: 'start', settings: { ...settings, tracks } }, 400);
  }
  for (const command of [{ type: 'stop' }, { type: 'track', value: 2 }, { type: 'volume', value: 101 }, { type: 'seek', value: -1 }]) {
    await post({ action: 'command', version: 1, dock, command }, 400);
  }
  const stored = JSON.stringify(sqlite.prepare('SELECT * FROM music_standalone').all());
  for (const key of [source, dock, lease, headers['cf-connecting-ip']]) assert.ok(!stored.includes(key));
  await post({ action: 'stop', dock });
  await post(sync, 404);
  await post({ action: 'load', source }, 404);
  assert.equal(sqlite.prepare('SELECT * FROM music_standalone_queue').all().length, 0);
});

test('idle and playing heartbeats, ordered commands, lease takeover and offline expiry', async t => {
  const { post, load, source, dock, command, read, advance, sqlite } = await session(t);
  await command('play', 409);
  const { state, lease } = await load();
  const sync = { action: 'sync', source, lease, state, ack: 0 };
  const revision = () => Number(sqlite.prepare('SELECT revision FROM music_standalone').get()?.revision);
  assert.equal((await read()).online, true);
  assert.deepEqual((await read(true)).settings, settings);
  assert.equal((await read()).settings, undefined);
  const first = revision();
  advance(5000);
  await post(sync);
  assert.equal(revision(), first);
  advance(1000);
  await post(sync);
  assert.equal(revision(), first + 1);
  await command('play');
  for (const value of [14, 40]) await post({ action: 'command', version: 1, dock, command: { type: 'volume', value } });
  assert.deepEqual(await post(sync), { commands: [
    { seq: 1, action: { type: 'play' } }, { seq: 3, action: { type: 'volume', value: 40 } },
  ] });
  const playing = { ...state, playing: true, status: 'playing', volume: 40, duration: 180 };
  assert.deepEqual(await post({ ...sync, state: playing, ack: 3 }), { commands: [] });
  const last = revision();
  for (let position = 1; position <= 5; position++) {
    advance(1000);
    await post({ ...sync, state: { ...playing, position }, ack: 3 });
  }
  assert.equal(revision(), last);
  assert.deepEqual((await read()).state, playing);
  await command('next');
  const replacement = await load();
  assert.equal(replacement.ack, 4);
  await post(sync, 409);
  const fresh = { ...sync, state: replacement.state, ack: replacement.ack, lease: replacement.lease };
  assert.deepEqual(await post(fresh), { commands: [] });
  await command('next', 409);
  for (let i = 0; i < 16; i++) await command('next', 200, 2);
  await command('next', 429, 2);
  advance(10000);
  assert.deepEqual(await post(fresh), { commands: [] });
  advance(15000);
  assert.equal((await read()).online, false);
  await command('play', 409, 2);
  advance(30 * 86400_000);
  await post(fresh, 404);
  await post({ action: 'start', settings });
  assert.equal(sqlite.prepare('SELECT * FROM music_standalone_queue').all().length, 1);
});

test('playlist replacement preserves both links, refreshes the source and invalidates old commands', async t => {
  const { post, load, source, dock, read, command } = await session(t);
  const { state, lease } = await load();
  const old = { action: 'sync', source, lease, state, ack: 0 };
  await command('play');
  const replacement = { ...settings, tracks: Array(2000).fill('msr:123456789012') };
  await post({ action: 'replace', settings: replacement, dock });
  await post(old, 412);
  const view = await read(false, 1);
  assert.equal(view.online, false);
  assert.equal(view.version, 2);
  assert.deepEqual(view.settings, replacement);
  assert.equal((await read(false, 2)).settings, undefined);
  const current = await load();
  assert.deepEqual(current.settings, replacement);
  assert.equal(current.state.playing, false);
  assert.equal(current.ack, 1);
  await command('next', 409);
  assert.equal((await read()).version, 2);
  await post(old, 409);
  assert.deepEqual(await post({ ...old, lease: current.lease, state: current.state, ack: current.ack }), { commands: [] });
});

test('existing links opt into a game and retain the selection after a source reload', async t => {
  const { post, dock, source, load, read } = await session(t);
  const { lease, state } = await load();
  assert.equal(state.games, undefined);
  const command = { action: 'command', version: 1, dock, command: { type: 'games', value: 'endfield' } };
  await post({ ...command, command: { type: 'games', value: 'invalid' } }, 400);
  await post({ action: 'start', settings: { ...settings, games: 'invalid' } }, 400);
  await post(command);
  const sync = { action: 'sync', lease, source, ack: 0, state };
  assert.deepEqual(await post(sync), { commands: [{ seq: 1, action: command.command }] });
  await post({ ...sync, ack: 1, state: { ...state, games: 'endfield', status: 'size' } }, 400);
  await post({ ...sync, ack: 1, state: { ...state, games: 'endfield', status: 'hidden' } }, 400);
  await post({ ...sync, ack: 1, state: { ...state, games: 'endfield', status: 'playing', playing: true } });
  assert.equal((await read()).state.status, 'playing');
  assert.equal((await load()).state.games, 'endfield');
});
