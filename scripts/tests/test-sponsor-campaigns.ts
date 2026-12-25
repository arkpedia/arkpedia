import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unifiedLootBarCampaigns, checkSponsorCampaigns, sitePath, sponsorCampaignFor, sponsorCampaignsFor, type SponsorCampaign } from '../../lib/sponsors/campaigns';
import { campaignBannerOptions, scheduledCampaigns } from '../../lib/sponsors/campaignSchedule';
import { mergeCampaigns } from '../../lib/dashboard/campaignStore';
import { resolveSponsorEvents } from '../../lib/sponsors/eventCampaigns';
import { lootBarAffiliate } from '../../lib/sponsors/lootBar';
import record from '../../data/sponsor-campaigns.json';

const campaign = (over: Partial<SponsorCampaign> = {}): SponsorCampaign => ({
  id: 'acme-sale', sponsor: 'Acme', status: 'active', url: 'https://example.com/a', startAt: '2026-11-01T00:00:00Z', endAt: '2026-12-01T00:00:00Z',
  placements: ['home'], image: '/advertisements/acme/sale.webp', width: 1920, height: 640, alt: 'Acme sale', ...over,
});
const table = (...campaigns: SponsorCampaign[]) => checkSponsorCampaigns({ version: 1, campaigns });
const at = (iso: string) => Date.parse(iso);

test('the published record is well formed', () => {
  checkSponsorCampaigns(record);
});

test('readers see a campaign only while it is active, linked and inside its window', () => {
  const t = table(campaign());
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-11-17T00:00:00Z'))?.id, 'acme-sale');
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-10-31T23:59:00Z')), null, 'before startAt');
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-12-01T00:00:00Z')), null, 'endAt is exclusive');
  assert.equal(sponsorCampaignFor(t, 'header', at('2026-11-17T00:00:00Z')), null, 'another placement');
  assert.equal(sponsorCampaignFor(table(campaign({ status: 'ended' })), 'home', at('2026-11-17T00:00:00Z')), null);
});

test('a draft is never shown to readers, and is shown in a preview whatever its link and dates', () => {
  const t = table(campaign({ status: 'draft', url: null, startAt: null, endAt: null }));
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-11-17T00:00:00Z')), null);
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-11-17T00:00:00Z'), true)?.id, 'acme-sale');
});

test('event campaigns follow exact Global openings and exclusive closings', () => {
  const eventCampaign = (id: string) => campaign({ id, eventActivityId: id, startAt: null, endAt: null, placements: ['header'] });
  const mobileArtwork = { image: '/advertisements/acme/mobile.webp', width: 900, height: 200, alt: 'Mobile sale' };
  const raw = table(eventCampaign('first'), { ...eventCampaign('next'), mobileArtwork }, eventCampaign('pending'));
  const boundary = '2026-12-01T15:00:00Z';
  const resolved = resolveSponsorEvents(raw, [
    { activityId: 'first', global: { startAt: '2026-11-21T15:00:00Z', endAt: boundary } },
    { activityId: 'next', global: { startAt: boundary, endAt: '2026-12-14T11:00:00Z' } },
    { activityId: 'pending', global: { startAt: boundary, endAt: '2026-12-14T11:00:00Z', note: 'Estimated' } },
  ]);
  assert.deepEqual(resolved.campaigns.map(c => c.id), ['first', 'next']);
  assert.equal(sponsorCampaignFor(raw, 'header', at(boundary)), null);
  assert.equal(sponsorCampaignFor(resolved, 'header', at(boundary) - 1)?.id, 'first');
  assert.equal(sponsorCampaignFor(resolved, 'header', at(boundary))?.image, '/advertisements/acme/sale.webp');
  assert.equal(sponsorCampaignFor(resolved, 'mobile-menu', at(boundary))?.image, mobileArtwork.image);
  assert.equal(sponsorCampaignFor(resolved, 'mobile-menu', at('2026-12-14T11:00:00Z')), null);
});

test('the first usable campaign listed for a placement wins', () => {
  const t = table(campaign({ id: 'over', endAt: '2026-11-10T00:00:00Z' }), campaign({ id: 'running' }));
  assert.equal(sponsorCampaignFor(t, 'home', at('2026-11-17T00:00:00Z'))?.id, 'running');
});

test('a malformed campaign stops the release, naming each problem', () => {
  const bad = (over: Record<string, unknown>, problem: RegExp) =>
    assert.throws(() => checkSponsorCampaigns({ version: 1, campaigns: [{ ...campaign(), ...over }] }), problem);
  bad({ url: 'http://example.com' }, /https link/);
  bad({ url: null }, /active campaign needs its url/);
  bad({ startAt: '2026-11-01' }, /startAt/);
  bad({ endAt: '2026-10-01T00:00:00Z' }, /endAt must be after startAt/);
  bad({ placements: ['sidebar'] }, /placements/);
  bad({ image: '/event-poster/x.webp' }, /image must be/);
  bad({ width: 0 }, /pixel size/);
  bad({ eventActivityId: 'act50side' }, /takes its dates from the event/);
  bad({ mobileArtwork: { image: '/bad.webp' }, placements: ['header'] }, /mobileArtwork: image must be/);
  bad({ alt: ' ' }, /alt is missing/);
  assert.throws(() => checkSponsorCampaigns({ version: 1, campaigns: [campaign(), campaign()] }), /used twice/);
  assert.throws(() => checkSponsorCampaigns({ campaigns: [] }), /version: 1/);
});

test('a placement with several campaigns lists them all in the record\'s order, and the first is the one a single slot shows', () => {
  const t = table(campaign({ id: 'a', placements: ['header'] }), campaign({ id: 'b', placements: ['home'] }), campaign({ id: 'c', placements: ['header', 'support'] }), campaign({ id: 'd', status: 'ended', placements: ['header'] }));
  const now = at('2026-11-17T00:00:00Z');
  assert.deepEqual(sponsorCampaignsFor(t, 'header', now).map(c => c.id), ['a', 'c']);
  assert.equal(sponsorCampaignFor(t, 'header', now)?.id, 'a');
  assert.deepEqual(sponsorCampaignsFor(t, 'support', now).map(c => c.id), ['c']);
});

test('a link is an https address or a path on this site, never another scheme or host-relative', () => {
  checkSponsorCampaigns({ version: 1, campaigns: [campaign({ url: '/music/discover' })] });
  for (const url of ['//evil.example/a', 'http://example.com', 'javascript:alert(1)', 'music/discover', '/a b']) {
    assert.throws(() => checkSponsorCampaigns({ version: 1, campaigns: [campaign({ url })] }), /url must be/, url);
  }
  assert.equal(sitePath('/music/discover'), true);
  assert.equal(sitePath('https://example.com/a'), false);
});

test('legacy LootBar source, pre-resolved releases and Admin revisions follow the five Global pools without handoffs', () => {
  const ids = ['lootbar-violet-orchid', 'lootbar-kirin-yato', 'lootbar-joint-operation-lemuen-nymph', 'lootbar-aphrissa', 'lootbar-tragodia-rerun'];
  const pools = ['LINKAGE_EN_42_0_5', 'LINKAGE_EN_42_0_7', 'NORM_EN_42_0_8', 'SINGLE_EN_43_0_1', 'SINGLE_EN_43_0_3'];
  const startAt = '2026-12-26T15:00:00Z', endAt = '2027-01-09T11:00:00Z';
  const banners = campaignBannerOptions(pools.map(id => ({ name: id, globalPoolId: id,
    global_window: { startAt, endAt }, globalScheduleStatus: 'datamined' })));
  const records = ids.map(id => campaign({ id, sponsor: 'Lootbar', placements: ['header', 'home', 'support'] }));
  const tableBeforeMerge = table(...records, { ...records[0], id: 'lootbar-violet-orchid-main' }, { ...records[0], id: 'lootbar-top-up' });
  const base = unifiedLootBarCampaigns(tableBeforeMerge).campaigns;
  assert.deepEqual(base.map(c => c.id), ids);
  const edits = [
    { id: ids[3], followsRelease: true, revision: 1, campaign: { ...records[3], alt: 'Saved override' } },
    { id: ids[4], followsRelease: false, revision: 1, campaign: { ...records[4], eventActivityId: 'evt', replacesCampaignId: ids[3], startAt: null, endAt: null } },
  ];
  const events = [{ id: 'evt', name: 'Event', startAt: '2026-12-26T11:00:00Z', endAt: '2027-01-05T11:00:00Z' }];
  const resolved = scheduledCampaigns(mergeCampaigns(base, edits), { banners, events });
  assert.deepEqual(resolved.map(c => c.bannerPoolId), pools);
  assert.equal(resolved[3].alt, 'Saved override');
  assert.ok(resolved.every(c => c.startAt === startAt && c.endAt === endAt && !c.eventActivityId && !c.replacesCampaignId));
  for (const slot of ['header', 'mobile-menu', 'support'] as const) {
    const published = table(...resolved);
    assert.equal(sponsorCampaignFor(published, slot, at(startAt) - 1), null);
    assert.deepEqual(sponsorCampaignsFor(published, slot, at(startAt)).map(c => c.id), ids);
    assert.deepEqual(sponsorCampaignsFor(published, slot, at(endAt) - 1).map(c => c.id), ids);
    assert.equal(sponsorCampaignFor(published, slot, at(endAt)), null);
  }
  assert.deepEqual(scheduledCampaigns(base, { banners: [], events }), []);
});

test('only exact Global banner windows activate newly scheduled LootBar artwork', () => {
  const startAt = '2027-01-01T15:00:00Z', endAt = '2027-01-15T11:00:00Z';
  const source = { name: 'Selected', globalPoolId: 'SINGLE_EN_44', global_window: { startAt, endAt } };
  const next = campaign({ sponsor: ' LootBar ', bannerPoolId: source.globalPoolId, startAt: null, endAt: null });
  const schedule = (banners: ReturnType<typeof campaignBannerOptions>) => scheduledCampaigns(table(next).campaigns, { banners, events: [] });
  assert.equal(sponsorCampaignFor(table(next), 'home', at(startAt)), null);
  for (const change of [{ global_date_estimated: true }, { globalForecastWithdrawn: true }, { global_window: { startAt } },
    { global_window: { startAt: endAt, endAt: startAt } }, { globalPoolId: undefined }, { globalPoolId: 'OTHER' }]) {
    assert.deepEqual(schedule(campaignBannerOptions([{ ...source, ...change }])), []);
  }
  const [resolved] = schedule(campaignBannerOptions([source]));
  assert.equal(resolved.startAt, startAt);
  assert.equal(resolved.endAt, endAt);
  assert.throws(() => table({ ...next, eventActivityId: 'evt' }), /banner campaign/);
  assert.throws(() => table({ ...next, edition: 'endfield' }), /bannerPoolId/);
  assert.throws(() => table({ ...next, sponsor: 'Other' }), /bannerPoolId/);
  assert.throws(() => table({ ...next, bannerPoolId: 'invalid pool' }), /bannerPoolId/);
});

test('an editor handoff keeps both predecessor placements through delays and switches them together', () => {
  const previous = campaign({ id: 'previous', placements: ['header'], endAt: '2026-11-20T00:00:00Z' });
  const house = campaign({ id: 'music', placements: ['header'], url: '/music', endAt: null });
  const incoming = campaign({ id: 'next', placements: ['header'], eventActivityId: 'act_next', replacesCampaignId: previous.id,
    startAt: null, endAt: null, mobileArtwork: { image: '/advertisements/acme/menu.webp', width: 900, height: 200, alt: 'Phone banner' } });
  const opening = '2026-12-12T15:00:00Z', closing = '2026-12-22T11:00:00Z';
  const pending = { activityId: 'act_next', global: { startAt: opening, endAt: closing, status: 'datamined' } };
  const confirmed = { ...pending, global: { ...pending.global, status: 'announced' } };
  const raw = table(previous, incoming, house);
  for (const events of [[], [pending]]) {
    const waiting = resolveSponsorEvents(raw, events);
    assert.deepEqual(sponsorCampaignsFor(waiting, 'header', at(opening)).map(c => c.id), ['previous','music']);
  }
  for (const status of ['draft', 'ended'] as const) {
    const inactive = resolveSponsorEvents(table(previous, { ...incoming, status }, house), [confirmed]);
    assert.equal(inactive.campaigns.find(c => c.id === 'previous')?.endAt, previous.endAt);
  }
  const published = resolveSponsorEvents(raw, [confirmed]);
  for (const slot of ['header','mobile-menu'] as const) {
    assert.deepEqual(sponsorCampaignsFor(published, slot, at(opening) - 1).map(c => c.id), ['previous','music']);
    assert.deepEqual(sponsorCampaignsFor(published, slot, at(opening)).map(c => c.id), ['next','music']);
    assert.deepEqual(sponsorCampaignsFor(published, slot, at(closing)).map(c => c.id), ['music']);
  }
  assert.equal(sponsorCampaignFor(published, 'mobile-menu', at(opening))?.image, incoming.mobileArtwork?.image);
  const delayed = resolveSponsorEvents(raw, [{ ...confirmed, global: { ...confirmed.global, startAt: '2026-12-15T15:00:00Z' } }]);
  assert.equal(sponsorCampaignFor(delayed, 'header', at(opening))?.id, previous.id);
});

test('the home widget borrows artwork only from an eligible Arknights shop', () => {
  const shop = campaign({ id: 'lootbar-joint-operation-lemuen-nymph', sponsor: 'Lootbar',
    url: 'https://www.lootbar.com/shop/kukkikaze', placements: ['home', 'header', 'support'] });
  assert.equal(lootBarAffiliate('home', shop), 'kukkikaze');
  assert.equal(lootBarAffiliate('home', { ...shop, sponsor: '  LootBar  ' }), 'kukkikaze');
  for (const slot of ['header', 'mobile-menu', 'support'] as const) assert.equal(lootBarAffiliate(slot, shop), undefined);
  for (const change of [
    { status: 'ended' }, { status: 'draft' }, { edition: 'endfield' }, { sponsor: 'Other' },
    { url: null }, { url: '/music/discover' }, { url: 'https://www.lootbar.com.example/shop/acme' },
    { url: 'https://www.lootbar.com/shop/acme?next=other' }, { url: 'https://lootbar.gg/shop/a/b' },
  ] satisfies Partial<SponsorCampaign>[]) {
    assert.equal(lootBarAffiliate('home', { ...shop, ...change }), undefined);
  }
  const start = at(shop.startAt!);
  assert.equal(sponsorCampaignFor(table({ ...shop, mainArtwork: null }), 'home', start), null);
  assert.equal(sponsorCampaignFor(table({ ...shop, mainArtwork: null, mobileArtwork: shop }), 'home', start)?.id, shop.id);
  assert.equal(sponsorCampaignFor(table({ ...shop, placements: ['header'] }), 'home', start), null);
});
