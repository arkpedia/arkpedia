import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBannerLineups } from '../content/check-banner-lineups';
import { bundledSimulatorCatalogue, projectedObtainFlags, simulatorObtainFlags } from '../../lib/gacha/catalogueServer';
import { globalBannerPreview } from '../../lib/gacha/bannerSchedule';
import { buildEligiblePool, type BannerDates } from '../../lib/gacha/gachaOperatorEligibility';
import { simulatorBannerConfig, selectedBannerConfig } from '../../lib/gacha/realGachaBanners';
import { fiveStarWeightedPool, sixStarWeightedPool, simulatorPullable } from '../../lib/gacha/gachaEngine';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { deriveReleaseDatesFromBanners } from '../../lib/operators/operatorReleaseDates';
import { plannerLineups, plannerPools } from '../../lib/pulls/certificatePoolsServer';
import { getBannerOdds } from '../../lib/pulls/bannerOdds';
import { getPullSchedule } from '../../lib/pulls/schedule';
import type { GameServer } from '../../lib/time/servers.mjs';
import type { RegionalSchedules } from '../../lib/time/regional';
import schedules from '../../data/regional-schedules.json';
import records from '../../data/headhunting_banners.json';

const source = records as HeadhuntingBanner[];
const catalogue = bundledSimulatorCatalogue();
const schedule = getPullSchedule();
const odds = getBannerOdds(schedule);
const plan = { scheduledBanners: schedule, bannerOdds: odds };
const flags = simulatorObtainFlags(projectedObtainFlags(catalogue.banners, catalogue.releaseLookup, catalogue.howToObtainLookup));
const methods = new Map(Object.entries(catalogue.howToObtainLookup));
const table = schedules as RegionalSchedules;
const build = (b: HeadhuntingBanner) => simulatorBannerConfig(b, catalogue.pools, [], catalogue.kernelLookup, catalogue.releaseLookup,
  new Set(catalogue.kernelExclusiveNames), flags, catalogue.operatorSeriesMap);
const byName = (name: string) => catalogue.banners.find(row => row.name === name)!;

test('all exported lineups, selectable rosters, weighted draws and planner groups pass the publication gate', () => {
  const page = { ...catalogue, __contentTables: { 'regional-schedules': table } };
  const result = checkBannerLineups(source, page, plan, methods);
  assert.equal(result.banners, source.length);
  assert(result.playable > 400);
});

test('the publication gate rejects lost candidates, missing opening times, leaked forecasts and unknown mechanics', () => {
  const banner = byName('Kernel Locating #4 (Global)');
  const replace = (before: HeadhuntingBanner, next: HeadhuntingBanner) => ({
    ...catalogue, banners: catalogue.banners.map(row => row === before ? next : row),
  });
  assert.throws(() => checkBannerLineups(source, replace(banner, { ...banner, six_stars: banner.six_stars.slice(1) }), plan, methods), /six_stars/);
  const missing = { ...catalogue.howToObtainLookup, Aphrissa: { 'Standard Headhunting': 'Yes' } };
  assert.throws(() => checkBannerLineups(source, { ...catalogue, howToObtainLookup: missing }, plan, methods), /Aphrissa.*Addition Date/);
  const pending = { ...banner, globalLineupPending: true };
  assert.throws(() => checkBannerLineups(source.map(b => b.name === banner.name ? pending : b), replace(banner, pending), plan, methods), /six_stars/);
  const unknown = { ...banner, pull_type: 'unknown' as const };
  assert.throws(() => checkBannerLineups(source.map(b => b.name === banner.name ? unknown : b), replace(banner, unknown), plan, methods), /unreviewed mechanic/);
  assert(!simulatorPullable(unknown, build(unknown)));
});

test('all recorded Standard cutoffs are inclusive for entry and exclusive for removal, down to the instant', () => {
  let checked = 0;
  for (const [name, obtain] of Object.entries(flags)) {
    for (const [key, value] of Object.entries(obtain)) {
      if (!key.includes('Standard ') || !key.endsWith(' Date') || key.startsWith('Projected ') || typeof value !== 'string') continue;
      const server: GameServer = key.startsWith('JP ') ? 'jp' : key.startsWith('KR ') ? 'kr' : 'en';
      const opens = key.includes('Addition');
      for (const delta of [-1, 0, 1]) {
        const run: BannerDates = { start: new Date(Date.parse(value) + delta), end: null, server };
        const items = buildEligiblePool([{ name, icon: null }], flags, catalogue.releaseLookup, catalogue.kernelLookup, run, false);
        assert.equal(!!items.length, opens ? delta >= 0 : delta < 0, name + ' ' + key + ' ' + delta);
      }
      checked++;
    }
  }
  assert(checked >= 77);
});

test('Standard #99 drops the first 59 retirements and keeps all eight later transfers', () => {
  const config = build(byName('Standard Pool #99 (Global)'));
  const all = new Set([...config.otherSixStarPool, ...config.otherFiveStarPool, ...config.sixStarFeatured, ...config.fiveStarFeatured].map(op => op.name));
  const groups = [0, 0];
  for (const [name, obtain] of Object.entries(flags)) {
    const date = String(obtain['Standard Removal Date']).slice(0, 10);
    if (!['2023-10-13', '2023-10-24'].includes(date)) continue;
    const retained = date === '2023-10-24';
    assert.equal(all.has(name), retained, name);
    groups[Number(retained)]++;
  }
  assert.deepEqual(groups, [59, 8]);
});

test('older planner exports mask only pending Global lineups, including Kernel Celebration', () => {
  const confirmed = schedule.find(b => b.name === 'Celebration - Kernel #3')!;
  const name = 'Test Kernel Celebration';
  const raw = { ...byName(confirmed.name), name, aliases: [] };
  const pending = { ...confirmed, name, aliases: [], globalLineupPending: true, poolId: null, image: null,
    sixStars: [], alsoRatedUp: [], ruleType: null, freeDaily: 0, freeTicket: 0, freePulls: 0 };
  const stale = { ...pending, globalLineupPending: false, poolId: 'CLASSIC_ATTAIN_80_0_2', image: '/cn.webp',
    sixStars: ['Exusiai'], alsoRatedUp: ['SilverAsh'] };
  const oldOdds = { [name]: odds['Dithyramb Unending Rerun'] };
  const project = (banner: HeadhuntingBanner) => plannerLineups(
    { ...catalogue, banners: [banner, byName(confirmed.name)] }, [stale, confirmed], oldOdds, table);
  const result = project(globalBannerPreview({ ...raw, globalLineupPending: true }));
  assert.deepEqual(project(raw).scheduledBanners, [stale, confirmed]);
  assert.deepEqual(result.scheduledBanners, [pending, confirmed]);
  assert(confirmed.poolId?.startsWith('CLASSIC_ATTAIN_'));
  assert.equal(result.bannerOdds[pending.name], undefined);
  assert.equal(result.certPools[pending.name], undefined);
  assert.equal(stale.poolId, 'CLASSIC_ATTAIN_80_0_2');
  assert(oldOdds[pending.name]);
});

test('the planner and simulator respect separate EN and JP Standard openings and JP Kernel transfers', () => {
  for (const server of ['en', 'jp'] as const) {
    const { certPools } = plannerPools(catalogue, schedule, odds, server, table);
    for (const name of ['Aphrissa', 'Pedro']) {
      const gives = (banner: string) => certPools[banner].some(group => group.names.includes(name));
      assert(!gives('Standard Pool #182 (Global)'));
      assert.equal(gives('Dithyramb Unending Rerun'), server === 'jp');
      assert(gives('Standard Pool #183 (Global)'));
    }
    const jp = server === 'jp';
    const kernel = build({ ...byName('Kernel #63 (Global)'), timingServer: server,
      global_window: jp ? table.servers.jp!.banners!['Kernel #63 (Global)'] : byName('Kernel #63 (Global)').global_window });
    assert.equal(kernel.otherSixStarPool.some(op => op.name === 'Goldenglow'), !jp);
  }
});

test('Orienteering choices share the rest of Standard and Stronghold limits 6★ to the ten listed', () => {
  const choices = build(byName('Orienteering #7'));
  const picked = selectedBannerConfig(choices, choices.sixStarFeatured.slice(0, 3), choices.fiveStarFeatured.slice(0, 3));
  assert.equal(sixStarWeightedPool(picked).length, 3);
  assert(picked.otherFiveStarPool.length > 30);
  for (const { item, weight } of fiveStarWeightedPool(picked)) {
    const expected = picked.fiveStarFeatured.includes(item) ? .2 : .4 / picked.otherFiveStarPool.length;
    assert(Math.abs(weight - expected) < 1e-8);
  }
  const banner = catalogue.banners.find(b => b.pull_type === 'stronghold')!;
  const stronghold = build(banner);
  const six = sixStarWeightedPool(stronghold);
  assert.equal(six.length, 10);
  assert.deepEqual(six.map(row => row.item.name), banner.six_stars);
  assert(six.every(row => Math.abs(row.weight - .1) < 1e-8));
  assert.deepEqual(sixStarWeightedPool(build({ ...banner, pull_type: 'unknown' })), six);
});

test('forecast availability follows the estimated debut end without changing a confirmed roster', () => {
  const name = 'Test forecast';
  const releases = { [name]: '2027-01-02' };
  const forecast = { ...byName('Dithyramb Unending Rerun'), global_date: '2027/01/02–2027/01/16', global_date_estimated: true,
    global_window: undefined, six_stars: [name], five_stars: [] };
  const projected = projectedObtainFlags([forecast], releases, { [name]: { 'Standard Headhunting': 'Yes' } });
  const date = String(projected[name]['Projected Standard Addition Date']);
  assert(Number.isFinite(Date.parse(date)));
  for (const estimated of [true, false]) for (const delta of [-1, 0]) {
    const run = { estimated, start: new Date(Date.parse(date) + delta), end: null };
    const pool = buildEligiblePool([{ name, icon: null }], projected, releases, {}, run, false);
    assert.equal(pool.length, estimated && delta === 0 ? 1 : 0);
  }
});

test('a confirmed window does not expose a pending CN lineup, even after repeated reconciliation', () => {
  const global_window = { startAt: '2027-01-02T11:00:00Z', timingSource: 'client' };
  const preview = globalBannerPreview({ ...byName('Joint Operation #12'), global_window, globalLineupPending: true, cnSixStars: ['Exusiai'] });
  assert.deepEqual(globalBannerPreview(preview), preview);
  assert.equal(preview.global_window, global_window);
  assert.equal(preview.global_date_estimated, false);
  assert.equal(Object.hasOwn(preview, 'cnSixStars'), false);
  assert.deepEqual(preview.six_stars, []);
  assert(!simulatorPullable(preview, build(preview)));
});

test('estimated release dates and JP pool membership never use the device timezone', () => {
  const original = process.env.TZ;
  try {
    const raw = byName('Standard Pool #158 (Global)');
    const banner = { ...raw, timingServer: 'jp' as const, global_window: table.servers.jp!.banners![raw.name] };
    const expected = build(banner);
    for (const zone of ['Asia/Tokyo', 'Europe/Berlin', 'Pacific/Honolulu']) {
      process.env.TZ = zone;
      assert.deepEqual(build(banner), expected);
      assert.equal(deriveReleaseDatesFromBanners([{ ...banner, six_stars: ['Test'] }]).Test, banner.global_date!.slice(0, 10).replaceAll('/', '-'));
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
