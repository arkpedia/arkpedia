import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { apiResolver } from 'next/dist/server/api-utils/node/api-resolver.js';
import updates from '@/pages/api/site-updates';
import visibility from '@/pages/api/page-visibility';
import sponsors from '@/pages/api/sponsor-campaigns';
import { createCloudAccountHandler } from '@/lib/cloud-account/api';
import { publicFeedOptions } from '@/lib/edition/liveApi';
import { expireReaderCampaigns } from '@/lib/dashboard/campaignCatalog';
import { invalidateCampaignEdits } from '@/lib/dashboard/campaignStore';
import { publishDraft } from '@/lib/site-updates/store';
import type { D1Database } from '@cloudflare/workers-types';

const secret = 'private-fixture-never-log';
const role = 'production';
const host = 'www.arkpedia.net';

test('only published anonymous requests on the public host omit incidental cookies', () => {
  const { signal } = new AbortController();
  assert.deepEqual(publicFeedOptions(signal, false, 'https://' + host), { signal, credentials: 'omit' });
  assert.equal(publicFeedOptions(signal, true, 'https://' + host).credentials, 'same-origin');
  for (const origin of ['https://cde91234-release-review-arkpedia.cloudflare-1ff.workers.dev', 'https://admin.arkpedia.net', 'http://localhost:3000']) {
    assert.equal(publicFeedOptions(signal, false, origin).credentials, 'same-origin');
  }
});

// Use the real Next resolver so 304s and error cache directives are tested on
// final responses. No network, real session, Cloudflare bindings or live writes.
async function call(handler: typeof updates, query: Record<string, string> = {}, headers: Record<string, string> = {}, method = 'GET') {
  let body = '';
  const values = new Map<string, string>();
  const req = { body: { secret }, method, url: '/api/fixture', headers: { host, ...headers } };
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200, finished: false,
    setHeader: (name: string, value: unknown) => values.set(name.toLowerCase(), String(value)),
    getHeader: (name: string) => values.get(name.toLowerCase()),
    removeHeader: (name: string) => values.delete(name.toLowerCase()),
    end(data?: string) { res.finished = true; body = data ?? ''; }, write() {},
  });
  await apiResolver(req as never, res as never, query, handler, {} as never, true, true);
  return { status: res.statusCode, cache: values.get('cache-control'), etag: values.get('etag'), data: body && JSON.parse(body) };
}

test('public feeds isolate editions and previews, do not cache faults and recover at once', async t => {
  const db = new DatabaseSync(':memory:');
  for (const file of readdirSync('migrations/accounts').filter(name => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync('migrations/accounts/' + file, 'utf8'));
  }
  let fail = '', queries = 0;
  const prepare = (sql: string, args: SQLInputValue[] = []) => {
    const run = (one: boolean) => {
      queries++;
      if (fail && sql.includes(fail)) throw Error('D1_ERROR: D1 DB is overloaded: SELECT ' + secret);
      const statement = db.prepare(sql);
      return one ? statement.get(...args) : { results: statement.all(...args) };
    };
    return { bind: (...values: SQLInputValue[]) => prepare(sql, values), first: async () => run(true), all: async () => run(false) };
  };
  const env = { ARKPEDIA_ACCOUNTS_DB: {prepare} as unknown as D1Database, ARKPEDIA_DEPLOYMENT_ROLE: role, ARKPEDIA_DASHBOARD_ORIGIN: 'https://admin.arkpedia.net' };
  const scope = globalThis as unknown as Record<symbol, unknown>, key = Symbol.for('__cloudflare-context__');
  const previous = scope[key], previousEnv = process.env;
  scope[key] = { env };
  process.env = { ...previousEnv, ARKPEDIA_CONTENT_DISABLED: '1', ARKPEDIA_PREVIEW: '', NODE_ENV: 'production' };
  const requests = t.mock.method(globalThis, 'fetch', async () => { throw Error('fixture only'); });
  const records: Record<string, unknown>[] = [];
  t.mock.method(console, 'info', (record: Record<string, unknown>) => { records.push(record); });
  t.after(() => {
    scope[key] = previous;
    process.env = previousEnv;
    expireReaderCampaigns();
    invalidateCampaignEdits();
    db.close();
  });

  const latest = {latest:'1'};
  const draft = await call(updates, latest);
  assert.deepEqual(draft.data, []);
  await publishDraft(env.ARKPEDIA_ACCOUNTS_DB, 'tools-and-guides', 1, secret);
  const first = await call(updates, latest);
  assert.equal(first.data[0].id, 'tools-and-guides');
  assert.equal(first.cache, 'public, max-age=60, s-maxage=60');
  assert.equal((await call(updates, latest, {'if-none-match':first.etag!})).status, 304);
  db.prepare("INSERT INTO site_updates VALUES('other',?,1,1,1,1,'fixture')").run(JSON.stringify({ title: 'Other', body: secret, major: true, edition: 'endfield', images: [] }));
  db.prepare("INSERT INTO site_updates VALUES('minor',?,0,1,2,2,'fixture')").run(JSON.stringify({ title: 'Minor', body: secret, major: false, images: [] }));
  assert.equal((await call(updates, {...latest,edition:'endfield'}, {'if-none-match':first.etag!})).data[0].id, 'other');
  assert.equal((await call(updates)).data.length, 2);
  assert.equal((await call(updates, latest)).data.length, 1);
  assert.equal((await call(updates, {lang:'ja',preview:'1'})).cache, 'private, no-store');
  assert.equal((await call(updates, {lang:'ja'})).cache, 'private, no-store');
  assert.equal((await call(updates, {preview:'1'})).cache, 'private, no-store');
  assert.equal((await call(updates, {edition:'bad'})).status, 400);
  assert.equal((await call(updates, {id:'invalid',image:'0'})).cache, 'private, no-store');
  const privateHeaders: Record<string, string>[] = [{cookie:secret}, {authorization:secret}, {'cf-access-jwt-assertion':secret}, {host:'admin.arkpedia.net'}];
  for (const handler of [updates, sponsors]) {
    for (const headers of privateHeaders) {
      assert.equal((await call(handler, {}, headers)).cache, 'private, no-store');
    }
    env.ARKPEDIA_DEPLOYMENT_ROLE = 'staging';
    assert.equal((await call(handler)).cache, 'private, no-store');
    env.ARKPEDIA_DEPLOYMENT_ROLE = role;
    assert.equal((await call(handler, {}, {}, secret)).status, 405);
    assert.equal(records.at(-1)?.method, 'OTHER');
  }

  const campaign = (id: string, status = 'active') => JSON.stringify({
    id, status, edition: id === 'other' ? 'endfield' : undefined, sponsor: 'Sample',
    image: '/api/sponsor-art/example', alt: 'Example', width: 100, height: 40,
    url: '/support', startAt: null, endAt: null, placements: ['header'],
  });
  const add = db.prepare('INSERT INTO campaign_editor_revisions VALUES(?,?,?,?,0,?)');
  for (const id of ['ours', 'other', 'draft']) add.run(id, 1, secret, 'now', campaign(id, id === 'draft' ? 'draft' : 'active'));
  db.prepare("INSERT INTO sponsor_rotations VALUES ('header',1,?,'editor','now')").run(JSON.stringify(['ours','other','draft'].map(id => ({id, seconds:8, enabled:true}))));
  queries = 0;
  const domestic = await call(sponsors);
  assert.equal(domestic.status, 200);
  assert.equal(queries, 2);
  assert.deepEqual(domestic.data.rotations.header.map((turn: {id:string}) => turn.id), ['ours']);
  assert.ok(!JSON.stringify(domestic.data.campaigns).includes('"id":"draft"'));
  const remote = await call(sponsors, {edition:'endfield'});
  assert.equal(queries, 2, 'the existing 15-second campaign window reuses the same read');
  assert.deepEqual(remote.data.rotations.header.map((turn: {id:string}) => turn.id), ['other']);
  assert.match(remote.data.campaigns.find((row: {id:string}) => row.id === 'other').image, /^https:\/\/www\.arkpedia\.net\//);
  add.run('ours', 2, secret, 'now', campaign('ours', 'ended'));
  expireReaderCampaigns();
  assert.deepEqual((await call(sponsors)).data.rotations.header, []);

  for (const [handler, table] of [[sponsors, 'campaign_editor_revisions'], [updates, 'site_updates']] as const) {
    expireReaderCampaigns();
    fail = table;
    const failure = await call(handler);
    assert.equal(failure.status, 503);
    assert.equal(failure.cache, 'no-store');
    assert.equal(records.at(-1)?.errorClass, 'd1-overload');
    assert.equal(records.at(-1)?.dependency, 'd1');
    fail = '';
    assert.equal((await call(handler)).status, 200);
  }
  for (const [table, stage] of [['navigation_settings','navigation'], ['page_visibility','visibility'], ['site_languages','languages']]) {
    fail = table;
    const fallback = await call(visibility);
    assert.equal(fallback.status, 200);
    assert.equal(fallback.cache, 'no-store');
    assert.equal(records.at(-1)?.outcome, 'fallback');
    assert.equal(records.at(-1)?.stage, stage);
  }
  fail = '';
  assert.equal((await call(visibility)).status, 200);
  assert.equal(records.at(-1)?.outcome, 'success');
  const account = await call(createCloudAccountHandler(() => null), {}, { cookie:secret }, 'PUT');
  assert.equal(account.status, 503);
  assert.equal(account.cache, 'private, no-store');
  assert.equal(records.at(-1)?.endpoint, 'cloud-account');
  assert.equal(records.at(-1)?.method, 'PUT');
  assert.equal(records.at(-1)?.stage, 'configure');
  assert.ok(records.every(row => Number.isFinite(row.durationMs)));
  assert.doesNotMatch(JSON.stringify(records), /private-fixture-never-log|SELECT|INSERT|\.net|D1_ERROR/);
  assert.equal(requests.mock.callCount(), 0);
});
