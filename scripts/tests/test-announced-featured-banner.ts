import assert from 'node:assert/strict';
import test from 'node:test';
import { announcedFeaturedBanner } from '../../lib/gacha/announcedBanner';
import { withPublishedAnnouncements } from '../../lib/gacha/announcementServer';
import { bundledSimulatorCatalogue } from '../../lib/gacha/catalogueServer';
import { getBannerOdds } from '../../lib/pulls/bannerOdds';
import { checkBannerLineups } from '../content/check-banner-lineups';
import { plannerLineups } from '../../lib/pulls/certificatePoolsServer';
import { getFeaturedOperatorRates } from '../../lib/gacha/eventBannerRates';
import { createInitialState } from '../../lib/gacha/gachaTypes';
import { doSinglePull, featuredFourShare, simulatorPullable } from '../../lib/gacha/gachaEngine';
import { buildRealBannerConfig } from '../../lib/gacha/realGachaBanners';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { getPullSchedule } from '../../lib/pulls/schedule';

const source: HeadhuntingBanner = {
  name: 'Pending notice', year: 2027, cn_date: '2027/01/05–2027/01/19', global_date: null,
  cn_window: { timingSource: 'https://ak.hypergryph.com/news/5192' },
  linked_event: null, category: 'special', pull_type: 'featured', lineupSource: 'pending',
  six_stars: [], five_stars: [], four_stars: [], rate_up_six_stars: [],
  announcedLineup: { six: ['甲'], five: ['乙', '丙'], four: ['丁'], rateUpSix: [] },
  announcedRates: { six: .5, five: .5, four: .2, focusedAfter: 150 },
  announcedOperators: [
    { name: 'Six', cnName: '甲', rarity: 6, class: 'Caster', branch: 'Core', acquisition: 'featured' },
    { name: 'Five', cnName: '乙', rarity: 5, class: 'Sniper', branch: 'Flinger', acquisition: 'featured' },
    { name: 'Other', cnName: '丙', rarity: 5, class: 'Specialist', branch: 'Geek', acquisition: 'featured', existing: true },
    { name: 'Four', cnName: '丁', rarity: 4, class: 'Supporter', branch: 'Bard', acquisition: 'featured' },
    { name: 'Free', cnName: '戊', rarity: 5, class: 'Caster', branch: 'Core', acquisition: 'event' },
  ],
};

test('a complete notice supports an estimated goal and rate-ups without fabricating a client ID', () => {
  const view = announcedFeaturedBanner(source);
  assert.deepEqual(getFeaturedOperatorRates(view).map(op => [op.name, op.percent]), [
    ['Six', 50], ['Five', 25], ['Other', 25], ['Four', 20],
  ]);
  assert.equal(getFeaturedOperatorRates({ ...view, lineupSource: 'wiki', announcedLineup: undefined }).at(-1)?.percent, 20);
  assert.equal(source.lineupSource, 'pending');
  assert.deepEqual(source.six_stars, []);
  const [goal] = getPullSchedule([source]);
  assert.equal(goal.poolId, null);
  assert.deepEqual(goal.sixStars, ['Six']);
  assert.ok(goal.datesEstimated);
  for (const change of [{ globalLineupPending: true }, { announcedRates: undefined },
    { announcedOperators: source.announcedOperators!.filter(op => op.name !== 'Four') },
    { announcedOperators: source.announcedOperators!.filter(op => op.name !== 'Five') }]) {
    const pending = { ...source, ...change };
    assert.equal(announcedFeaturedBanner(pending), pending);
  }
});

test('draws respect the 20% within-rarity boundary and first six-star after 150 misses', t => {
  const banner = announcedFeaturedBanner(source);
  const items = [{ name: 'Off', icon: null }];
  const config = buildRealBannerConfig(banner, { six: items, five: items, four: items, three: [] },
    [], {}, { Off: '2020/01/01' }, new Set(), { Off: { 'Standard Headhunting': 'Yes' } });
  assert.ok(simulatorPullable(banner, config));
  assert.equal(featuredFourShare({ ...config, fourStarShare: undefined }), .5);
  const rolls = [.25, .19999, .25, .2, .01, .8, .01, .8];
  t.mock.method(Math, 'random', () => rolls.shift()!);
  const pull = (misses: number) => doSinglePull(config, { ...createInitialState(), pullsSinceFeatured6Star: misses }).items[0];
  assert.equal(pull(0).name, 'Four');
  assert.equal(pull(0).name, 'Off');
  assert.equal(pull(149).name, 'Off');
  assert.equal(pull(150).name, 'Six');
});

test('legacy exports keep their own forecast and use only a complete matching CN notice', async () => {
  const old = { ...source, announcedOperators: undefined, announcedRates: undefined,
    global_date: '2027/06/21–2027/07/05', global_date_estimated: true };
  const lookup = async () => announcedFeaturedBanner({ ...source, announcedBannerName: 'New banner', announcedEventName: 'New event' });
  const [notice] = await withPublishedAnnouncements([old], lookup);
  assert.equal(notice.global_date, old.global_date);
  assert.deepEqual(notice.announcedOperators?.map(op => op.name), ['Six', 'Five', 'Other', 'Four']);
  assert.deepEqual(old.six_stars, []);
  const [pending] = getPullSchedule([old]);
  const catalogue = { ...bundledSimulatorCatalogue(), banners: [notice] };
  const forecast = plannerLineups(catalogue, [pending], {});
  assert.deepEqual(forecast.scheduledBanners[0].sixStars, ['Six']);
  assert.equal(forecast.scheduledBanners[0].announcedEventName, 'New event');
  assert.equal(forecast.scheduledBanners[0].poolId, null);
  assert.deepEqual(forecast.bannerOdds[old.name].operators.map(op => op.share), [.5, .25, .25]);
  const settled = { ...pending, poolId: 'published', sixStars: ['Other'] };
  assert.deepEqual(plannerLineups(catalogue, [settled], {}).scheduledBanners, [settled]);

  const unchanged = [notice, { ...old, globalLineupPending: true }, { ...old, lineupSource: 'client' as const }];
  assert.equal(await withPublishedAnnouncements(unchanged, async () => assert.fail('already resolved or masked')), unchanged);
  for (const other of [{ ...old, cn_date: null }, { ...old, announcedLineup: { ...old.announcedLineup!, four: [] } }]) {
    assert.equal((await withPublishedAnnouncements([other], lookup))[0], other);
  }
  assert.equal((await withPublishedAnnouncements([old], async () => undefined))[0], old);
});

test('the publication gate verifies the projected lineup, returning operators and odds', () => {
  const raw = { ...source, announcedOperators: source.announcedOperators!.map(op => op.existing ? { ...op, name: 'Spuria' } : op) };
  const banner = { ...announcedFeaturedBanner(raw), global_date: '2027/06/21–2027/07/05', global_date_estimated: true };
  const page = { ...bundledSimulatorCatalogue(), banners: [banner] };
  const methods = new Map(Object.entries(page.howToObtainLookup));
  const scheduledBanners = getPullSchedule([raw]);
  const plan = { scheduledBanners, bannerOdds: getBannerOdds(scheduledBanners, page) };
  const verify = (changes: Partial<HeadhuntingBanner> = {}) =>
    checkBannerLineups([raw], { ...page, banners: [{ ...banner, ...changes }] }, plan, methods);
  assert.equal(verify().playable, 1);
  assert.throws(() => verify({ announcedRates: { ...raw.announcedRates!, four: .5 } }), /announced rates/);
  assert.throws(() => verify({ five_stars: ['Five', 'Free'] }), /five_stars/);
  assert.throws(() => verify({ four_stars: [] }), /four_stars/);
  assert.throws(() => checkBannerLineups([raw], page, { scheduledBanners, bannerOdds: {} }, methods), /unverified forecast odds/);
  const pools = { ...page.pools, five: page.pools.five.filter(op => op.name !== 'Spuria') };
  assert.throws(() => checkBannerLineups([raw], { ...page, pools }, plan, methods), /Spuria missing or wrong rarity/);
});
