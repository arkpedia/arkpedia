import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBannerLineups } from '../content/check-banner-lineups';
import { bundledSimulatorCatalogue, projectedObtainFlags, simulatorObtainFlags } from '../../lib/gacha/catalogueServer';
import { globalBannerPreview } from '../../lib/gacha/bannerSchedule';
import { buildEligiblePool, type BannerDates } from '../../lib/gacha/gachaOperatorEligibility';
import { bannerRun, parseBannerWindow, serverPoolInputs, simulatorBannerConfig, selectedBannerConfig, simulatorLineup } from '../../lib/gacha/realGachaBanners';
import { packSimulatorPage, restoreSimulatorPage } from '../../lib/gacha/simulatorPageData';
import { unpackPageProps } from '../../lib/content/pageRows';
import { fiveStarWeightedPool, sixStarWeightedPool, simulatorPullable } from '../../lib/gacha/gachaEngine';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { deriveReleaseDatesFromBanners } from '../../lib/operators/operatorReleaseDates';
import { plannerLineups, plannerPools } from '../../lib/pulls/certificatePoolsServer';
import { getBannerOdds } from '../../lib/pulls/bannerOdds';
import { planningDeadline, planningWindowEnd } from '../../lib/pulls/planningWindows';
import { getPullSchedule } from '../../lib/pulls/schedule';
import type { GameServer } from '../../lib/time/servers.mjs';
import { regionalBanners, regionalPullBanners, type RegionalSchedules } from '../../lib/time/regional';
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
  assert(oldOdds[name]);
});

// The independent transfer checks also run against browser pins and prior
// releases with dates only. Supply local fixture operators for those tests.
function withLineups(server: 'jp' | 'kr', names: string[]) {
  const local = structuredClone(table.servers[server]!);
  const slots: Record<string, [string[], string[], string[]?]> = {
    'Deterministic Chaos': [['Aphrissa'], ['Pedro', 'Cairn']],
    '[Limited-Time] As In My Adumbration': [['Ines'], ['Cement', 'Windflit'], ['Humus']],
    'Dithyramb Unending Rerun': [['Tragodia'], ['Tippi', 'Wulfenite']],
    'Standard Pool #182 (Global)': [['Narantuya', 'Młynar'], ['Vendela', 'Bassline', 'Warmy']],
    // Hypothetical later opening. The real #183 currently has dates only.
    'Standard Pool #183 (Global)': [['Logos', 'Ascalon'], ['Almond', 'Leto', 'Warmy']],
  };
  for (const name of names) {
    const row = local.banners![name];
    const [six_stars, five_stars, four_stars = []] = slots[name];
    row.lineup ??= { lineupSource: 'client', six_stars, five_stars, four_stars, rate_up_six_stars: [] };
  }
  return { ...table, servers: { ...table.servers, [server]: local } };
}

test('Deterministic Chaos features its debut operators independently of EN and JP Standard admission dates', () => {
  const name = 'Deterministic Chaos';
  const regions = withLineups('jp', [name]);
  // Official notices Global 5338 and JP 5335 end at 03:59 inclusive, separately from the event stages.
  for (const [server, start, close, standard] of [
    ['en', '2026-12-17T08:00:00-07:00', '2026-12-31T04:00:00-07:00', '2026-12-31T04:00:00-07:00'],
    ['jp', '2026-12-17T16:00:00+09:00', '2026-12-31T04:00:00+09:00', '2026-12-24T04:00:00+09:00'],
  ] as const) {
    const [banner] = regionalBanners([byName(name)], regions.servers[server], server);
    const [planned] = regionalPullBanners([schedule.find(b => b.name === name)!], regions.servers[server], server);
    const window = parseBannerWindow(banner)!;
    assert.equal(window.start.getTime(), Date.parse(start));
    assert.equal(window.end.getTime(), Date.parse(close));
    assert.equal(Date.parse(planned.startAt!), Date.parse(start));
    assert.equal(planningWindowEnd(planned), Date.parse(close));
    assert.equal(planningDeadline(planned, planned.end).getTime(), Date.parse(close) - 1);
    const config = build(banner);
    const { certPools } = plannerPools(catalogue, [planned], odds, server, regions);
    assert(simulatorPullable(banner, config));
    for (const [operator, rarity, share] of [['Aphrissa', 6, .5], ['Pedro', 5, .25], ['Cairn', 5, .25]] as const) {
      if (operator !== 'Cairn') {
        const admission = flags[operator][server === 'jp' ? 'JP Standard Addition Date' : 'Standard Addition Date'];
        assert.equal(Date.parse(String(admission)), Date.parse(standard));
      }
      const pool = rarity === 6 ? sixStarWeightedPool(config) : fiveStarWeightedPool(config);
      const weight = pool.find(row => row.item.name === operator)?.weight ?? 0;
      assert(Math.abs(weight - share) < 1e-8, server + ' ' + operator);
      const rule = odds[name].operators.find(op => op.name === operator);
      assert.equal(rule?.kind, 'featured');
      assert.equal(rule?.share, share);
      assert(certPools[name].some(group => group.rarity === rarity && group.probability > 0 && group.names.includes(operator)));
    }
  }
});

test('the planner and simulator respect separate EN and JP Standard openings and JP Kernel transfers', () => {
  for (const server of ['en', 'jp', 'kr'] as const) {
    const regions = withLineups(server === 'kr' ? 'kr' : 'jp', ['[Limited-Time] As In My Adumbration',
      'Deterministic Chaos', 'Standard Pool #182 (Global)', 'Dithyramb Unending Rerun', 'Standard Pool #183 (Global)']);
    const { certPools } = plannerPools(catalogue, schedule, odds, server, regions);
    for (const legacy of ['Ines', 'Cement']) {
      assert(certPools['Standard Pool #182 (Global)'].some(group => group.names.includes(legacy)), server + ' ' + legacy);
    }
    for (const name of ['Aphrissa', 'Pedro']) {
      const gives = (banner: string) => certPools[banner].some(group => group.names.includes(name));
      assert(!gives('Standard Pool #182 (Global)'));
      assert.equal(gives('Dithyramb Unending Rerun'), server === 'jp');
      assert(gives('Standard Pool #183 (Global)'));
    }
    if (server === 'kr') continue;
    const jp = server === 'jp';
    const kernel = build({ ...byName('Kernel #63 (Global)'), timingServer: server,
      global_window: jp ? regions.servers.jp!.banners!['Kernel #63 (Global)'] : byName('Kernel #63 (Global)').global_window });
    assert.equal(kernel.otherSixStarPool.some(op => op.name === 'Goldenglow'), !jp);
  }
});

test('local rosters drive each weighted pool, notice, odds and pending state independently of Global', () => {
  const name = 'Deterministic Chaos';
  const base = table.servers.jp!.banners![name];
  const lineup = { six_stars: ['Saileach'], five_stars: ['Mulberry', 'Liskarm'], four_stars: ['Roberta'],
    rate_up_six_stars: [], lineupSource: 'announcement' as const };
  const time = { ...base, ruleType: 'SINGLE', lineup };
  const regions: RegionalSchedules = { version: 1, servers: {
    jp: { sources: {}, banners: { [name]: time } },
    kr: { sources: {}, banners: { [name]: { ...time, lineup: null } } },
  } };
  const raw = { ...byName(name), globalLineupPending: true };
  const [jp] = regionalBanners([raw], regions.servers.jp, 'jp');
  const [kr] = regionalBanners([raw], regions.servers.kr, 'kr');
  assert.deepEqual(jp.five_stars, lineup.five_stars);
  assert.deepEqual(jp.four_stars, lineup.four_stars);
  assert.deepEqual(kr.six_stars, []);
  assert.equal(kr.lineupSource, 'pending');
  const absent = regionalBanners([byName('[Celebration] Sealed With Time')], undefined, 'kr')[0];
  assert.deepEqual(build(absent).otherSixStarPool, []);
  assert.equal(absent.global_date, null);
  assert.equal(absent.cn_date, null);
  assert.equal(kr.global_window?.startAt, time.startAt);
  const local = plannerLineups({ ...catalogue, banners: [raw] }, [schedule.find(b => b.name === name)!], odds, regions);
  assert.deepEqual(local.regionalPools.jp!.bannerOdds[name].operators.map(op => op.name), ['Saileach', 'Mulberry', 'Liskarm']);
  assert(local.regionalPools.jp!.certPools[name].some(group => group.rarity === 4 && group.names.includes('Roberta')));
  assert.equal(local.regionalPools.kr!.certPools[name], undefined);
  assert.equal(local.regionalPools.kr!.bannerOdds[name], undefined);
  assert.equal(local.bannerOdds[name], undefined);
});

test('local afternoon debuts miss that morning’s Standard pool and enter the next rotation', () => {
  for (const server of ['jp', 'kr'] as const) {
    const local = structuredClone(table.servers[server]!);
    const fixtures = [
      ['[Celebration] Forget Me Not', 35, ['Mudrock', 'Whisperain', 'Jackie'], '2021-04-30'],
      ['[Limited-Time] Flame of Immaculacy', 71, ['Fiammetta', 'Kazemaru'], '2022-09-16'],
      ['[Limited-Time] Never Vowed', 85, ['Młynar', 'Proviso'], '2023-03-31'],
      ['[Limited-Time] The Glory of Silverash', 1, ['SilverAsh', 'Cliffheart', 'Matterhorn'], '2020-01-22'],
    ] as const;
    // The dates-only release misassigned #85 to Never Vowed's opening,
    // moved Never Vowed to #86's slot and omitted #86. Supply complete
    // windows for the old fixture. Exercise the new release unmodified.
    const windows = local.banners!;
    const datesOnly = !Object.values(windows).some(row => row.lineup);
    const poolName = (n: number) => 'Standard Pool #' + String(n).padStart(2, '0') + ' (Global)';
    const rotations = [
      [1, '2020-01-16T03:00:00Z', '2020-01-23', ['Exusiai', 'Angelina']],
      [2, '2020-01-23T19:00:00Z', '2020-02-06', ['Siege', 'Nightingale']],
      [35, '2021-04-29T19:00:00Z', '2021-05-13', ['Thorns', 'Siege']],
      [36, '2021-05-13T19:00:00Z', '2021-05-27', ['Angelina', 'Hellagur']],
      [71, '2022-09-15T19:00:00Z', '2022-09-29', ['Bagpipe', "Ch'en"]],
      [72, '2022-09-29T19:00:00Z', '2022-10-13', ['Suzuran', 'Eunectes']],
      [85, '2023-03-30T19:00:00Z', '2023-04-13', ['Pallas', 'Shining']],
      [86, '2023-04-13T19:00:00Z', '2023-04-27', ['Weedy', 'Ifrit']],
    ] as const;
    for (const [number, startAt, end, six] of rotations) {
      if (!datesOnly) {
        assert(windows[poolName(number)]?.lineup, server + ' #' + number + ' missing lineup');
        continue;
      }
      windows[poolName(number)] = { timingSource: 'fixture', startAt, endAt: end + 'T19:00:00Z',
        lineup: { lineupSource: 'client', six_stars: [...six], five_stars: [], four_stars: [], rate_up_six_stars: [] } };
    }
    for (const [name, number, [six, five, four], day] of fixtures) {
      if (datesOnly) {
        windows[name] = { timingSource: 'fixture', startAt: day + 'T07:00:00Z',
          endAt: number === 1 ? '2020-02-04T19:00:00Z' : windows[poolName(number + 1)].startAt,
          lineup: { lineupSource: 'announcement', six_stars: [six], five_stars: [five],
            four_stars: four ? [four] : [], rate_up_six_stars: [] } };
      }
      assert(windows[name]?.lineup, server + ' ' + name + ' missing lineup');
      if (number !== 1) {
        assert.equal(Date.parse(windows[name].startAt) - Date.parse(windows[poolName(number)].startAt), 12 * 3_600_000);
        assert.equal(Date.parse(windows[name].endAt), Date.parse(windows[poolName(number + 1)].startAt));
      }
    }
    const banners = regionalBanners(catalogue.banners, local, server);
    const inputs = serverPoolInputs(banners, server, local, catalogue.releaseLookup, flags, catalogue.operatorSeriesMap);
    const pool = (number: number) => {
      const banner = banners.find(row => row.name === poolName(number))!;
      const config = simulatorBannerConfig(banner, catalogue.pools, [], catalogue.kernelLookup,
        inputs.releaseLookup, new Set(catalogue.kernelExclusiveNames), inputs.howToObtainLookup, inputs.operatorSeriesMap);
      return new Set([...config.otherSixStarPool, ...config.otherFiveStarPool, ...config.fourStarPool].map(op => op.name));
    };
    for (const [name, number, operators] of fixtures) {
      const before = pool(number), after = pool(number + 1);
      for (const op of operators) {
        assert.equal(before.has(op), number === 1, server + ' #' + number + ' ' + op);
        if (number === 1) continue;
        assert.equal(inputs.releaseLookup[op], local.banners![name].startAt);
        assert(after.has(op), server + ' #' + (number + 1) + ' ' + op);
      }
    }
  }
});

test('a modeled KR entry follows its own debut close to the instant, never a Global or projected day', () => {
  const name = 'Deterministic Chaos';
  const local = withLineups('kr', [name]).servers.kr!;
  const end = '2027-01-03T19:00:00.000Z';
  local.banners![name].endAt = end;
  const banners = regionalBanners([byName(name)], local, 'kr');
  const inputs = serverPoolInputs(banners, 'kr', local, catalogue.releaseLookup, flags, catalogue.operatorSeriesMap);
  const eligible = (delta: number) => buildEligiblePool([{ name: 'Aphrissa', icon: null }, { name: 'Pedro', icon: null }],
    inputs.howToObtainLookup, inputs.releaseLookup, {}, { server: 'kr', start: new Date(Date.parse(end) + delta), end: null }, false);
  assert.equal(eligible(-1).length, 0);
  assert.equal(eligible(0).length, 2);
  assert.equal(flags.Aphrissa['KR Standard Addition Date'], undefined);
  assert.equal(inputs.releaseLookup.Ines, undefined);
});

test('JP and KR honor exact Kernel closes and Standard openings and never infer missing resets', () => {
  const kernel = byName('Kernel #63 (Global)'), standard = byName('Standard Pool #177 (Global)');
  for (const server of ['jp', 'kr'] as const) {
    const prefix = server.toUpperCase() + ' ';
    const eligible = (banner: HeadhuntingBanner, offset: number) => {
      const methods = { Test: {
        [prefix + 'Kernel Headhunting']: 'Yes',
        [prefix + 'Kernel Addition Date']: new Date(Date.parse('2026-10-20T04:00:00+09:00') - offset).toISOString(),
        [prefix + 'Standard Headhunting']: 'No',
        [prefix + 'Standard Removal Date']: new Date(Date.parse('2026-10-09T04:00:00+09:00') + offset).toISOString(),
      } };
      return buildEligiblePool([{ name: 'Test', icon: null }], methods,
        { Test: '2021/01/01' }, {}, bannerRun(banner), banner.pull_type === 'kernel').length > 0;
    };
    for (const pending of regionalBanners([kernel, standard], undefined, server)) {
      assert.equal(bannerRun(pending).start, null);
      assert.equal(bannerRun(pending).end, null);
      assert.equal(pending.lineupSource, 'pending');
    }
    const schedule = table.servers[server];
    if (schedule?.banners?.[kernel.name] && schedule.banners[standard.name]) {
      const [classic, regular] = regionalBanners([kernel, standard], schedule, server);
      assert.equal(bannerRun(classic).end?.toISOString(), '2026-10-19T19:00:00.000Z');
      assert.equal(bannerRun(regular).start?.toISOString(), '2026-10-08T19:00:00.000Z');
      assert(!eligible(classic, 0));
      assert(!eligible(regular, 0));
      assert(eligible(classic, 1));
      assert(eligible(regular, 1));
    }
  }
});

test('a JP or KR transfer can precede EN, including a gap between Standard removal and Kernel admission', () => {
  const removed = '2027-01-15T04:00:00+09:00';
  const added = '2027-01-26T04:00:00+09:00';
  const name = 'Test';
  for (const server of ['jp', 'kr'] as const) {
    const prefix = server.toUpperCase() + ' ';
    const obtain = simulatorObtainFlags({ [name]: {
      'Standard Headhunting': 'Yes', 'Kernel Headhunting': 'No',
      'JP Standard Headhunting': 'Yes', 'JP Kernel Headhunting': 'No',
      'KR Standard Headhunting': 'Yes', 'KR Kernel Headhunting': 'No',
      [prefix + 'Standard Headhunting']: 'No', [prefix + 'Standard Removal Date']: removed,
    } });
    const eligible = (region: GameServer, kernel: boolean, start: number, end: number) => buildEligiblePool(
      [{ name, icon: null }], obtain, { [name]: '2025/01/01' }, {},
      { start: new Date(start), end: new Date(end), server: region }, kernel).length > 0;
    const d = Date.parse(removed), k = Date.parse(added);
    assert(eligible(server, false, d - 1, k));
    assert(!eligible(server, false, d, k));
    assert(!eligible(server, true, k, k + 1));
    obtain[name][prefix + 'Kernel Headhunting'] = 'Yes';
    obtain[name][prefix + 'Kernel Addition Date'] = added;
    assert(!eligible(server, true, d, k));
    assert(eligible(server, true, d, k + 1));
    for (const other of ['en', server === 'jp' ? 'kr' : 'jp'] as const) {
      assert(eligible(other, false, k, k + 1));
      assert(!eligible(other, true, k, k + 1));
    }
  }
});

test('pending KR transfers survive simulator packing on confirmed local rotations', () => {
  const names = ['Młynar', 'Cantabile', 'Windscoot'];
  const info = { ...catalogue.howToObtainLookup };
  for (const [i, name] of names.entries()) {
    info[name] = {
      'Kernel Headhunting': 'Yes', 'Kernel Addition Date': '2027-01-15T04:00:00-07:00',
      'JP Kernel Headhunting': 'Yes', 'JP Kernel Addition Date': '2027-01-25T04:00:00+09:00',
      'KR Kernel Headhunting': 'No', 'KR Standard Headhunting': 'Yes',
      'Standard Headhunting': i === 2 ? 'Yes' : 'No', 'JP Standard Headhunting': i === 2 ? 'Yes' : 'No',
      ...(i < 2 && { 'Standard Removal Date': '2027-01-12T04:00:00-07:00', 'JP Standard Removal Date': '2027-01-22T04:00:00+09:00' }),
    };
  }
  const page = { ...catalogue, howToObtainLookup: info };
  const wire = JSON.parse(JSON.stringify(packSimulatorPage({ ...page, howToObtainLookup: simulatorObtainFlags(info),
    banners: catalogue.banners.map(b => ({ ...b, banner_image: b.banner_image ?? null,
      four_stars: b.four_stars ?? [], rate_up_six_stars: b.rate_up_six_stars ?? [] })) })));
  assert.equal(wire.__simulator, 1);
  const compact = restoreSimulatorPage(unpackPageProps(wire)).howToObtainLookup;
  assert.deepEqual(compact, simulatorObtainFlags(info));
  const window = { startAt: '2027-01-22T04:00:00+09:00', endAt: '2027-02-05T04:00:00+09:00', timingSource: 'fixture' };
  const future = (name: string) => ({ ...byName(name), global_window: window, global_date: '2027/01/22–2027/02/05' });
  const standard = future('Standard Pool #177 (Global)'), kernel = future('Kernel #63 (Global)');
  const rotation = (raw: HeadhuntingBanner) => ({ ...window, lineup: { six_stars: raw.six_stars, five_stars: raw.five_stars,
    four_stars: [], rate_up_six_stars: [], lineupSource: 'client' as const } });
  const fixtures = { sources: {}, banners: { [standard.name]: rotation(standard), [kernel.name]: rotation(kernel) } };
  const regions: RegionalSchedules = { version: 1, servers: { jp: fixtures, kr: fixtures } };
  const planned = plannerLineups({ ...page, banners: [standard] }, [schedule.find(b => b.name === standard.name)!], {}, regions);
  for (const server of ['en', 'jp', 'kr'] as const) {
    const [regular, classic] = regionalBanners([standard, kernel], regions.servers[server], server);
    const members = (b: HeadhuntingBanner) => {
      const config = simulatorBannerConfig(b, page.pools, [], page.kernelLookup, page.releaseLookup,
        new Set(names.slice(0, 2)), compact, page.operatorSeriesMap);
      return names.map(name => [...config.otherSixStarPool, ...config.otherFiveStarPool, ...config.fourStarPool].some(op => op.name === name));
    };
    const expected = [server === 'kr', server === 'kr', true];
    assert.deepEqual(members(regular), expected);
    assert.deepEqual(members(classic), names.map(() => server !== 'kr'));
    const groups = server === 'en' ? planned.certPools[regular.name] : planned.regionalPools[server]!.certPools[regular.name];
    assert.deepEqual(names.map(name => groups.some(group => group.probability > 0 && group.names.includes(name))), expected);
    const featured = simulatorLineup({ ...classic, six_stars: [names[0]] }, compact);
    assert.deepEqual(featured.six_stars, server === 'kr' ? [] : [names[0]]);
    assert.equal(featured.lineupSource === 'pending', server === 'kr');
  }
  const changed = new Map(Object.entries(info));
  const missing = { ...compact };
  missing[names[0]] = { ...compact[names[0]] };
  delete missing[names[0]]['KR Kernel Headhunting'];
  assert.throws(() => checkBannerLineups(source, { ...page, howToObtainLookup: missing }, plan, changed), /missing or altered KR Kernel/);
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
