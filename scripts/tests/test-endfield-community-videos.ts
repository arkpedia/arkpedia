import assert from 'node:assert/strict';
import test, { beforeEach, afterEach } from 'node:test';
import { createHash } from 'node:crypto';
import { CONTENT_SCHEMA } from '../../lib/content/types';
import type { NextApiRequest, NextApiResponse } from 'next';
import { endfieldUploads, endfieldVideos, type EndfieldUpload } from '../../lib/music/endfieldVideos';
import { youtubeChannels } from '../../lib/music/youtubeConfig';
import handler from '../../pages/api/endfield/community-videos';

const env = ['ARKPEDIA_YOUTUBE_FEED_FIXTURE', 'YOUTUBE_API_KEY', 'ARKPEDIA_CONTENT_DISABLED', 'ARKPEDIA_EXPORT_CONTENT',
  'ARKPEDIA_CONTENT_URL', 'ARKPEDIA_CONTENT_CHANNEL', 'ARKPEDIA_CONTENT_PILOT_ORIGIN', 'ARKPEDIA_WORKER'];
const saved = { ...process.env };
beforeEach(() => { for (const name of env) delete process.env[name]; });
afterEach(() => {
  for (const name of env) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

const now = Date.parse('2026-07-14');
const entry = (videoId: string, title: string, date = '2026-07-11') =>
  `<entry><yt:videoId>${videoId}</yt:videoId><title>${title}</title><published>${date}</published>
  <media:thumbnail url="https://invalid.local/thumbnail"/><media:description>Other playlists • Endfield</media:description></entry>`;
const archive = (channelId: string): EndfieldUpload =>
  ({ videoId: 'archived001', title: 'Endfield crafting', publishedAt: '2026-07-09', channelId });

test('Endfield requires a matching title, keeps regional uploads and returns only canonical public links', async t => {
  process.env.YOUTUBE_API_KEY = 'dummy-test-key';
  const xml = [
    entry('arknights01', 'Arknights daily'),
    entry('arknights02', 'Aphrissa pulls | Arknights &amp; Endfield'),
    entry('endfield001', 'Guide | Arknights: Endfield'),
    entry('endfield002', '【エンドフィールド】', '2026-07-13'),
    entry('endfield003', '明日方舟：终末地'),
    entry('endfield004', '명일방주: 엔드필드'),
    entry('endfield005', 'An Endfielder'),
    entry('endfield006', 'Endfield broadcast'),
    entry('endfield007', '#ArknightsEndfield', '2030-01-01'),
    entry('endfield008', 'Endfield premiere'),
    entry('bad&id=1234', 'Endfield'),
  ].join('');
  const ids: string[][] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.hostname === 'www.youtube.com') return new Response(xml);
    ids.push(url.searchParams.get('id')!.split(','));
    return Response.json({ items: [
      { id: 'endfield006', liveStreamingDetails: {} },
      { id: 'endfield008', snippet: { liveBroadcastContent: 'upcoming' } },
    ] });
  });
  const source = [archive('mixed'), archive('removed'), { ...archive('mixed'), videoId: 'arknights01' }];
  const result = await endfieldVideos([{ id: 'mixed', label: 'Renamed channel' }], source, now);
  assert.ok(result.available);
  assert.deepEqual(result.videos.map(v => v.videoId), ['endfield002', 'endfield001', 'endfield003', 'endfield004', 'archived001']);
  assert.deepEqual(ids, [['endfield002', 'endfield001', 'endfield003', 'endfield004', 'endfield006', 'endfield008', 'archived001']]);
  for (const video of result.videos) {
    assert.equal(video.url, `https://www.youtube.com/watch?v=${video.videoId}`);
    assert.equal(video.thumbnail, `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`);
    assert.equal(video.channelLabel, 'Renamed channel');
    assert.equal(video.description, undefined);
  }
});

test('empty, unavailable, archive fallback and removed creators have distinct outcomes', async t => {
  const trusted = [{ id: 'kept', label: 'Current name' }];
  t.mock.method(globalThis, 'fetch', async (input: string) => input.endsWith('unrelated')
    ? new Response(entry('arknights01', 'Arknights daily')) : new Response(null, { status: 503 }));
  assert.deepEqual(await endfieldUploads([{ id: 'unrelated', label: 'Other' }], [], now), { uploads: [], available: true });
  assert.deepEqual(await endfieldUploads(trusted, [archive('removed')], now), { uploads: [], available: false });
  const result = await endfieldVideos(trusted, [archive('kept')], now);
  assert.ok(result.available);
  assert.deepEqual(result.videos.map(v => v.channelLabel), ['Current name']);
  const many = Array.from({ length: 80 }, (_, i) => ({ ...archive('kept'), videoId: String(i).padStart(11, '0') }));
  assert.equal((await endfieldUploads(trusted, many, now)).uploads.length, 48);
});

test('the public API coalesces requests and uses the verified release archive during a feed outage', async t => {
  process.env.ARKPEDIA_WORKER = '1';
  process.env.ARKPEDIA_CONTENT_URL = 'https://example.test';
  process.env.YOUTUBE_API_KEY = 'dummy-test-key';
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const creators = { channels: [], endfieldChannels: [{ id: 'artist', label: 'Creator' }] };
  const page = JSON.stringify({ props: { __contentTables: { 'youtube-creators': creators } } });
  const source = JSON.stringify({ endfieldVideos: [archive('artist')] });
  const release = hash(source), revision = release.slice(0, 40);
  const manifest = JSON.stringify({ schema: CONTENT_SCHEMA, release, sourceHashes: { 'data/youtube-discovery.json': hash(source) },
    assets: { 'arkpedia-image-assets': revision, 'arkpedia-skin-assets': revision },
    pages: { '/community': { path: 'pages/community.json', bytes: Buffer.byteLength(page), sha256: hash(page) } }, files: {} });
  const pointer = JSON.stringify({ schema: CONTENT_SCHEMA, release, revision, manifestSha256: hash(manifest) });
  let requests = 0, channelRequests = 0;
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.pathname === '/live/current.json') return new Response(pointer);
    if (url.pathname === `/${revision}/release/manifest.json`) return new Response(manifest);
    if (url.pathname === `/${revision}/release/pages/community.json`) return new Response(page);
    if (url.pathname === `/${revision}/source/data/youtube-discovery.json`) return new Response(source);
    if (url.hostname === 'www.googleapis.com') { requests++; return Response.json({ items: [] }); }
    channelRequests++;
    return new Response(null, { status: 503 });
  });
  async function read(method: string) {
    let status = 0;
    let data: unknown;
    const res = { setHeader() {}, status(n: number) { status = n; return this; }, json(body: unknown) { data = body; }, end() {} };
    await handler({ method } as NextApiRequest, res as unknown as NextApiResponse);
    return { status, data };
  }
  assert.equal((await read('POST')).status, 405);
  assert.equal((await read('HEAD')).status, 200);
  assert.equal(requests, 0);
  const [first, second] = await Promise.all([read('GET'), read('GET')]);
  assert.equal(first.status, 200);
  assert.deepEqual(first, second);
  assert.deepEqual(await read('GET'), first);
  assert.equal(requests, 1);
  assert.equal(channelRequests, 1);
  assert.match(JSON.stringify(first.data), /archived001/);
  assert.doesNotMatch(JSON.stringify(first.data), /dummy-test-key/);
});

test('only Endfield combines extra creators and its ranking makes room for other recent uploads', async t => {
  const base = { id: 'base', label: 'Frequent' };
  const other = ['One', 'Two', 'Three', 'Old'].map(label => ({ id: label, label }));
  const registry = { channels: [base], endfieldChannels: [...other, base] };
  assert.deepEqual(await youtubeChannels(registry), [base]);
  const active = await youtubeChannels(registry, 'endfield');
  assert.deepEqual(active, [base, ...other]);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const rows = ['base', 'base', 'base', 'One', 'Two', 'Three', 'Old'].map((id, i) => ({
    ...archive(id), videoId: String(i).padStart(11, '0'),
    publishedAt: new Date(now - (i === 6 ? 35 : i) * 86_400_000).toISOString(),
  }));
  const { videos } = await endfieldVideos(active, rows, now);
  assert.deepEqual(videos.map(v => v.channelLabel), ['Frequent', 'One', 'Two', 'Three', 'Frequent', 'Frequent', 'Old']);
  assert.equal(new Set(videos.map(v => v.videoId)).size, rows.length);
});
