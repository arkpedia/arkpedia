import assert from 'node:assert/strict';
import { simulatorObtainFlags, projectedObtainFlags, type bundledSimulatorCatalogue } from '../../lib/gacha/catalogueServer';
import { announcedFeaturedBanner } from '../../lib/gacha/announcedBanner';
import { globalBannerPreview, waitsForGlobal } from '../../lib/gacha/bannerSchedule';
import { isLineupPending } from '../../lib/gacha/bannerLineup';
import { fiveStarWeightedPool, simulatorPullable, sixStarWeightedPool } from '../../lib/gacha/gachaEngine';
import type { GachaItem } from '../../lib/gacha/gachaTypes';
import { buildEligiblePool, parseOperatorDate, poolDateFields, regionalPoolMethods } from '../../lib/gacha/gachaOperatorEligibility';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { bannerRun, parseBannerWindow, serverPoolInputs, selectedBannerConfig, simulatorBannerConfig, simulatorLineup } from '../../lib/gacha/realGachaBanners';
import type { HowToObtainInfo } from '../../lib/operators/operatorTypes';
import { plannerPools } from '../../lib/pulls/certificatePoolsServer';
import type { UpcomingBanner } from '../../lib/pulls/pulls';
import type { BannerOdds } from '../../lib/pulls/probability';
import { regionalBanners, type RegionalSchedules } from '../../lib/time/regional';
import { parseInstant } from '../../lib/time/servers.mjs';

type Catalogue = ReturnType<typeof bundledSimulatorCatalogue> & { __contentTables?: { 'regional-schedules'?: RegionalSchedules } };
interface Plan { scheduledBanners: UpcomingBanner[]; bannerOdds: Record<string, BannerOdds> }
const names = (items: GachaItem[]) => items.map(item => item.name);
const roster = (items: GachaItem[]) => names(items).sort();
const tiers = { six_stars: 'six', rate_up_six_stars: 'six', five_stars: 'five', four_stars: 'four' } as const;

function checkWeights(label: string, rows: { item: GachaItem; weight: number }[], expected: GachaItem[]) {
  assert.deepEqual(roster(rows.map(row => row.item)), roster(expected), label + ' unreachable operator');
  assert.equal(new Set(names(expected)).size, expected.length, label + ' duplicate');
  assert(rows.every(row => Number.isFinite(row.weight) && row.weight > 0), label + ' invalid share');
  assert(Math.abs(rows.reduce((total, row) => total + row.weight, 0) - 1) < 1e-8, label + ' shares do not sum to 1');
}

/** Run against the actual exported pages, before promoting the content.
 * Compare with the raw release catalogue, then exercise the same trimmed
 * fields, choices, draw weights and certificate groups as the site. */
export function checkBannerLineups(source: HeadhuntingBanner[], page: Catalogue, plan: Plan, methods: ReadonlyMap<string, HowToObtainInfo>) {
  const sources = new Map(source.map(b => [b.name, b]));
  const scheduled = new Map(plan.scheduledBanners.map(b => [b.name, b]));
  assert(source.length && sources.size === source.length, 'Empty or duplicate banner catalogue');
  assert.deepEqual(page.banners.map(b => b.name).sort(), [...sources.keys()].sort(), 'Simulator banner coverage');
  assert.equal(scheduled.size, plan.scheduledBanners.length, 'Duplicate planner banner');
  const { pools, releaseLookup, kernelLookup, operatorSeriesMap } = page;
  const flags = simulatorObtainFlags(projectedObtainFlags(page.banners, releaseLookup, page.howToObtainLookup));
  const kernelOnly = new Set(page.kernelExclusiveNames);
  const regions = page.__contentTables?.['regional-schedules'];
  for (const [name, sourceFlags] of methods) {
    if (regionalPoolMethods.some(key => sourceFlags[key] !== undefined)) {
      for (const key of regionalPoolMethods) {
        const state = sourceFlags[key];
        assert(state === 'Yes' || state === 'No', name + ' invalid ' + key);
        assert.equal(flags[name]?.[key], state, name + ' missing or altered ' + key);
        const kernel = key.includes('Kernel');
        const date = key.slice(0, 3) + (kernel ? 'Kernel Addition Date' : 'Standard Removal Date');
        assert.equal(sourceFlags[date] !== undefined, state === (kernel ? 'Yes' : 'No'), name + ' inconsistent ' + date);
      }
    }
    for (const [key, value] of Object.entries(sourceFlags)) {
      if (key.endsWith(' Date') || (value === 'Yes' && ['Standard Headhunting', 'Kernel Headhunting', 'Limited'].includes(key))) {
        assert.equal(flags[name]?.[key], value, name + ' missing or altered ' + key);
      }
    }
  }
  for (const [name, obtain] of Object.entries(page.howToObtainLookup)) {
    for (const field of poolDateFields) for (const prefix of ['', 'JP ', 'KR ']) {
      const value = obtain[prefix + field];
      if (value !== undefined) assert(typeof value === 'string' && parseInstant(value), name + ' invalid ' + prefix + field);
    }
  }

  for (const banner of page.banners) {
    const source = sources.get(banner.name)!;
    const expected = announcedFeaturedBanner(globalBannerPreview(source));
    const planned = scheduled.get(banner.name);
    const provisional = source.lineupSource === 'pending' && expected.lineupSource === 'announcement';
    if (provisional) {
      assert.equal(banner.lineupSource, 'announcement', banner.name + ' projected lineup');
      assert.deepEqual(banner.announcedLineup, source.announcedLineup, banner.name + ' CN announcement');
      assert.deepEqual(banner.announcedRates, source.announcedRates, banner.name + ' announced rates');
      const featured = (ops: HeadhuntingBanner['announcedOperators']) => ops?.filter(op => op.acquisition === 'featured');
      assert.deepEqual(featured(banner.announcedOperators), featured(source.announcedOperators), banner.name + ' featured operator details');
      if (planned) {
        const odds = plan.bannerOdds[banner.name];
        const notice = source.cn_window?.timingSource;
        assert(notice && odds?.type === 'single' && odds.sources.includes(notice), banner.name + ' unverified forecast odds');
        assert.deepEqual(odds.operators.map(op => op.name), [...expected.six_stars, ...expected.five_stars], banner.name + ' forecast targets');
      }
    }
    assert.equal(banner.pull_type, source.pull_type, banner.name + ' mechanic');
    if (source.pull_type === 'unknown') {
      assert(['NORM_EN_4_1_2', 'NORM_EN_3_3_1'].includes(source.globalPoolId ?? ''), banner.name + ' unreviewed mechanic');
    }
    for (const [tier, key] of Object.entries(tiers) as [keyof typeof tiers, typeof tiers[keyof typeof tiers]][]) {
      const lineup = banner[tier] ?? [];
      assert.deepEqual(lineup, expected[tier] ?? [], banner.name + ' ' + tier);
      assert.equal(new Set(lineup).size, lineup.length, banner.name + ' duplicate ' + tier);
      for (const name of lineup) {
        const label = banner.name + ' ' + tier + ' ' + name;
        // A verified, unreleased operator has no client row yet. Check their
        // announced rarity and keep all catalogue checks for returning operators.
        const announced = provisional && source.announcedOperators?.find(op => op.name === name && op.acquisition === 'featured');
        if (announced && !announced.existing && !methods.has(name)) {
          assert.equal(announced.rarity, { six: 6, five: 5, four: 4 }[key], label + ' announced rarity');
          assert(!flags[name] && !releaseLookup[name], label + ' unverified obtain method or debut');
          continue;
        }
        assert(pools[key].some(op => op.name === name), label + ' missing or wrong rarity');
        assert(['Standard Headhunting', 'Kernel Headhunting', 'Limited'].some(k => flags[name]?.[k] === 'Yes'), label + ' missing headhunting method');
        const release = parseOperatorDate(releaseLookup[name]);
        assert(release && release <= parseBannerWindow(banner)!.start, label + ' before release');
      }
    }
    if (!source.globalForecastWithdrawn) assert(planned, banner.name + ' missing from planner');
    if (planned) {
      assert.deepEqual(planned.sixStars, expected.six_stars, banner.name + ' planner lineup');
      assert.deepEqual(planned.alsoRatedUp, expected.rate_up_six_stars ?? [], banner.name + ' planner returning');
    }
    if (waitsForGlobal(source)) {
      assert(banner.globalLineupPending && !banner.banner_image && !banner.announcedLineup && !('cnSixStars' in banner), banner.name + ' unconfirmed Global lineup');
      assert(!planned || (planned.globalLineupPending && !planned.poolId && !planned.image), banner.name + ' unconfirmed planner lineup');
    }
    assert.equal(isLineupPending(banner), isLineupPending(expected), banner.name + ' pending state');
    if (isLineupPending(banner)) assert(!plan.bannerOdds[banner.name], banner.name + ' pending odds');
  }

  let playable = 0;
  for (const server of ['en', 'jp', 'kr'] as const) {
    const local = regionalBanners(page.banners, regions?.servers[server], server).map(banner => simulatorLineup(banner, flags));
    const inputs = serverPoolInputs(local, server, regions?.servers[server], releaseLookup, flags, operatorSeriesMap);
    const { certPools, bannerOdds } = plannerPools(page, plan.scheduledBanners, plan.bannerOdds, server, regions);
    for (const banner of local) {
      const label = server + ' ' + banner.name;
      const config = simulatorBannerConfig(banner, pools, [], kernelLookup, inputs.releaseLookup, kernelOnly, inputs.howToObtainLookup, inputs.operatorSeriesMap);
      if (isLineupPending(banner)) {
        assert(!simulatorPullable(banner, config) && !certPools[banner.name], label + ' pending simulation');
        continue;
      }
      assert(simulatorPullable(banner, config), label + ' unsupported or unplayable');
      if (server === 'en') playable++;
      const { type } = config;
      const kernel = banner.pull_type === 'kernel';
      if (!(kernel && type === 'celebration')) assert.deepEqual(names(config.sixStarFeatured), banner.six_stars, label + ' 6★ candidates');
      assert.deepEqual(names(config.fiveStarFeatured), banner.five_stars, label + ' 5★ candidates');
      assert.deepEqual(names(config.fourStarFeatured ?? []), banner.four_stars ?? [], label + ' 4★ candidates');
      assert.deepEqual(names(config.rateUpSixStars ?? []), banner.rate_up_six_stars ?? [], label + ' returning');
      const choosing = type === 'orienteering' || type === 'kernelLocating';
      if (type === 'stronghold') assert.equal(config.sixStarFeatured.length, 10, label);
      if (type === 'joint') assert.deepEqual([config.sixStarFeatured.length, config.fiveStarFeatured.length], [4, 6], label);
      if (type === 'limited') assert.equal(config.sixStarFeatured.length, 2, label);
      if (choosing) assert.deepEqual([config.sixStarFeatured.length, config.fiveStarFeatured.length], kernel ? [12, 24] : [6, 6], label);
      const built = choosing ? selectedBannerConfig(config, config.sixStarFeatured.slice(0, kernel ? 2 : 3), config.fiveStarFeatured.slice(0, 3)) : config;
      const six = sixStarWeightedPool(built);
      const five = fiveStarWeightedPool(built);
      checkWeights(label + ' 6★', six, [...built.sixStarFeatured, ...(built.rateUpSixStars ?? []), ...built.otherSixStarPool]);
      checkWeights(label + ' 5★', five, [...built.fiveStarFeatured, ...built.otherFiveStarPool]);
      if (['stronghold', 'joint', 'trio', 'orienteering', 'celebration'].includes(type)) assert(!built.otherSixStarPool.length, label + ' exclusive 6★');
      const run = bannerRun(banner);
      const eligible = (items: GachaItem[], exclude: GachaItem[] = []) => buildEligiblePool(items, inputs.howToObtainLookup, inputs.releaseLookup, kernelLookup, run, kernel, new Set(names(exclude)));
      if (type === 'orienteering') {
        assert(five.slice(0, 3).every(row => Math.abs(row.weight - .2) < 1e-8), label + ' selected 5★ share');
      }
      if (!['joint', 'kernelLocating'].includes(type)) {
        // Unchosen Orienteering candidates join the ordinary pool even
        // when this client's Standard admission has no dated notice.
        const ordinary = type === 'orienteering'
          ? [...eligible(pools.five, config.fiveStarFeatured), ...config.fiveStarFeatured.slice(3)]
          : eligible(pools.five, built.fiveStarFeatured);
        assert.deepEqual(roster(built.otherFiveStarPool), roster(ordinary), label + ' 5★ eligibility');
      }
      if (!['joint', 'kernelLocating', 'stronghold', 'trio', 'orienteering', 'celebration'].includes(type)) {
        const ordinary = built.otherSixStarPool.filter(op => type !== 'limited' || flags[op.name]?.Limited !== 'Yes');
        assert.deepEqual(roster(ordinary), roster(eligible(pools.six, built.sixStarFeatured)), label + ' 6★ eligibility');
      }
      assert(built.fourStarPool.length && built.threeStarPool.length, label + ' empty 3★ or 4★');
      assert.deepEqual(roster(built.fourStarPool), roster(eligible(pools.four, built.fourStarFeatured)), label + ' 4★ eligibility');
      assert.deepEqual(roster(built.threeStarPool), roster(eligible(pools.three)), label + ' 3★ eligibility');
      for (const op of (server === 'en' ? plan.bannerOdds : bannerOdds)[banner.name]?.operators ?? []) {
        if (choosing) continue; // the planner applies the reader's choices on demand
        const share = (op.rarity === 6 ? six : five).find(row => row.item.name === op.name)?.weight;
        assert(share && Math.abs(share - op.share) < 1e-8, label + ' planner odds ' + op.name);
      }
      if (!kernel && !choosing && type !== 'celebration' && banner.six_stars.length && scheduled.has(banner.name)) {
        const groups = certPools[banner.name];
        assert(groups, label + ' missing certificate model');
        for (const [rarity, rows] of [[6, six], [5, five]] as const) {
          const ids = groups.filter(g => g.rarity === rarity).flatMap(g => g.names);
          assert.deepEqual(ids.sort(), roster(rows.map(row => row.item)), label + ' certificate roster');
        }
      }
    }
  }
  return { banners: source.length, playable, pending: source.length - playable };
}
