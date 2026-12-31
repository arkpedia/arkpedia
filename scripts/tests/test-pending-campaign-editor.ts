import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { withSiteTables } from '../../lib/content/server';
import { editorCatalog, readerCampaigns } from '../../lib/dashboard/campaignCatalog';
import { mergeCampaigns } from '../../lib/dashboard/campaignStore';
import { CONTENT_SCHEMA } from '../../lib/content/types';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';

test('the editor retains unpublished event records while artwork waits for its original release window', async t => {
  const previousOrigin = process.env.ARKPEDIA_CONTENT_URL;
  process.env.ARKPEDIA_CONTENT_URL = 'https://campaign-fixture.test';
  const disabled = process.env.ARKPEDIA_CONTENT_DISABLED;
  delete process.env.ARKPEDIA_CONTENT_DISABLED;
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.ARKPEDIA_CONTENT_URL; else process.env.ARKPEDIA_CONTENT_URL = previousOrigin;
    if (disabled !== undefined) process.env.ARKPEDIA_CONTENT_DISABLED = disabled;
  });
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const release = 'a'.repeat(64), revision = 'b'.repeat(40);
  const campaign: SponsorCampaign = { id: 'incoming', sponsor: 'Sponsor', eventActivityId: 'act123', status: 'active',
    placements: ['header'], url: 'https://example.com', startAt: null, endAt: null,
    image: '/advertisements/test/header.webp', width: 1800, height: 400, alt: 'Header',
    mobileArtwork: { image: '/advertisements/test/mobile.webp', width: 900, height: 200, alt: 'Menu' } };
  const legacy = { ...campaign, id: 'lootbar-aphrissa', sponsor: 'Lootbar', eventActivityId: undefined,
    startAt: '2026-12-17T15:00:00Z', endAt: '2026-12-24T11:00:00Z' };
  const pool = { name: 'Deterministic Chaos', globalPoolId: 'SINGLE_EN_43_0_1',
    global_window: { startAt: legacy.startAt, endAt: '2026-12-31T11:00:00Z' } };
  const client = { startAt: legacy.startAt, endAt: '2027-01-07T11:00:00Z', status: 'datamined', timingSource: 'client' };
  const unrelated = { name: 'Another pool', globalPoolId: 'OTHER_EN_01', global_date_estimated: true };
  const banners = JSON.stringify([pool, unrelated]);
  const record = JSON.stringify({ version: 1, campaigns: [campaign] });
  const assets = { 'arkpedia-image-assets': revision, 'arkpedia-skin-assets': revision };
  const payloads: Record<string, string> = {};
  const pages = Object.fromEntries(Object.entries({
    support: { __contentTables: { 'sponsor-campaigns': { version: 1, campaigns: [legacy] } } },
    schedule: { events: [{ activityId: 'act123', name: 'Upcoming event', cn: {}, global: {} }],
      __contentTables: { 'regional-schedules': { servers: { en: {
        events: { 'Upcoming event': { ...client, activityId: 'act123' } },
        banners: { [pool.name]: { ...client, poolId: pool.globalPoolId }, [unrelated.name]: { ...client, poolId: 'OTHER_EN_02' } },
      } } } } },
  }).map(([name, props]) => {
    const path = 'pages/' + name + '.json';
    const text = JSON.stringify({ props });
    payloads['/' + revision + '/release/' + path] = text;
    return ['/' + name, { path, bytes: Buffer.byteLength(text), sha256: hash(text) }];
  }));
  const manifest = JSON.stringify({ schema: CONTENT_SCHEMA, release, pages, files: {}, assets, sourceHashes: { 'data/sponsor-campaigns.json': hash(record), 'data/headhunting_banners.json': hash(banners) } });
  payloads['/' + revision + '/release/manifest.json'] = manifest;
  payloads['/live/current.json'] = JSON.stringify({ schema: CONTENT_SCHEMA, release, revision, manifestSha256: hash(manifest) });
  payloads['/' + revision + '/source/data/sponsor-campaigns.json'] = record;
  payloads['/' + revision + '/source/data/headhunting_banners.json'] = banners;
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const value = payloads[new URL(input).pathname];
    return new Response(value ?? '', { status: value ? 200 : 404 });
  });

  const catalog = await editorCatalog();
  assert.deepEqual(catalog.base.map(c => c.id), [legacy.id, campaign.id]);
  assert.deepEqual(catalog.base[1], campaign);
  assert.equal(catalog.banners[0].id, pool.globalPoolId);
  assert.equal(catalog.banners[0].endAt, client.endAt);
  assert.equal(catalog.banners[0].datamined, true);
  assert.equal(catalog.banners[1].startAt, null, 'a similar name with a different pool ID cannot activate a campaign');
  assert.equal(catalog.events[0].startAt, null, 'event campaigns still wait for official dates');
  assert.equal(catalog.groups.incoming, 'Waiting for Global dates');
  const reader = await readerCampaigns();
  assert.deepEqual(reader.campaigns.map(c => c.id), [legacy.id]);
  assert.equal(reader.campaigns[0].endAt, client.endAt);
  const props = await withSiteTables({}) as { __contentTables: { 'sponsor-campaigns': typeof reader } };
  assert.equal(props.__contentTables['sponsor-campaigns'].campaigns[0].endAt, client.endAt);

  const { eventActivityId: _event, ...original } = campaign;
  const edit = { id: original.id, revision: 1, followsRelease: true, campaign: { ...original,
    image: '/advertisements/test/edited.webp', mobileArtwork: { ...original.mobileArtwork!, image: '/advertisements/test/edited-mobile.webp' } } };
  assert.deepEqual(mergeCampaigns([], [edit]), []);
  const confirmed = { ...original, startAt: '2027-01-10T10:00:00Z', endAt: '2027-01-20T10:00:00Z' };
  assert.deepEqual(mergeCampaigns([confirmed], [edit]), [{ ...edit.campaign, startAt: confirmed.startAt, endAt: confirmed.endAt }]);
  assert.deepEqual(mergeCampaigns([confirmed], [{ ...edit, campaign: null }]), [confirmed]);
});
