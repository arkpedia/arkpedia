import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/gacha-release.json';
import { simulatorObtainFlags } from '../../lib/gacha/catalogueServer';
import { doPulls, fiveStarWeightedPool, simulatorPullable, sixStarWeightedPool } from '../../lib/gacha/gachaEngine';
import { buildRealBannerConfig, getMechanicType, simulatorBannerConfig, visibleOtherSixStars } from '../../lib/gacha/realGachaBanners';
import { createInitialState, type BannerConfig, type GachaItem } from '../../lib/gacha/gachaTypes';
import type { GachaIconPools } from '../../lib/gacha/gachaIconPools';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import type { HowToObtainLookup } from '../../lib/gacha/realGachaBanners';
import type { OperatorSeries } from '../../lib/operators/operatorSeries';

/*
 * The simulator's pool builders assumed every Standard, Kernel and Limited banner lists
 * two featured 6★ and indexed feat[0] and feat[1] regardless. Standard Pool #176 went
 * live with its lineup still pending (six_stars: []), the Celebration Kernel banners
 * list no 6★ rate-up at all, and Kernel #38 lists one operator the kernel rules remove,
 * so their pools held `undefined` at 25% a slot: the first off-banner 6★ drawn took the
 * page down on `o.item.name` (sweep 2026-09-24, §3.1). The fixture is the release's
 * gacha page payload cut to those banners, one complete banner of every mechanic, and
 * three invented short lineups; the published banners are never read here.
 */
const props = fixture.props as unknown as {
  pools: GachaIconPools;
  banners: HeadhuntingBanner[];
  kernelLookup: Record<string, string>;
  releaseLookup: Record<string, string>;
  kernelExclusiveNames: string[];
  howToObtainLookup: HowToObtainLookup;
  operatorSeriesMap: Record<string, OperatorSeries>;
};

test('only positive headhunting flags are needed for eligibility, pickups and roster visibility', () => {
  const flags = simulatorObtainFlags(props.howToObtainLookup);
  assert.deepEqual(Object.keys(flags), Object.keys(props.howToObtainLookup));
  assert.ok(JSON.stringify(flags).length < JSON.stringify(props.howToObtainLookup).length);
  for (const source of props.banners) {
    const build = (lookup: HowToObtainLookup) => simulatorBannerConfig(source, props.pools, [], props.kernelLookup,
      props.releaseLookup, new Set(props.kernelExclusiveNames), lookup, props.operatorSeriesMap);
    const expected = build(props.howToObtainLookup);
    const actual = build(flags);
    assert.deepEqual(actual, expected, source.name);
    assert.deepEqual(visibleOtherSixStars(actual, flags, {}), visibleOtherSixStars(expected, props.howToObtainLookup, {}));
  }
});

function config(banner: HeadhuntingBanner, excluded: string[] = []): BannerConfig {
  return buildRealBannerConfig(banner, props.pools, excluded, props.kernelLookup, props.releaseLookup,
    new Set(props.kernelExclusiveNames), props.howToObtainLookup, props.operatorSeriesMap);
}

const banner = (name: string) => {
  const found = props.banners.find(b => b.name === name);
  assert.ok(found, `fixture lacks ${name}`);
  return found;
};

/** The configurations the page can reach: the banner as published, and for the
 *  choose-your-own mechanics the lineup after the reader confirms a selection. */
function reachable(source: HeadhuntingBanner): [string, BannerConfig][] {
  const base = config(source);
  const shapes: [string, BannerConfig][] = [[source.name, base]];
  if (base.type === 'orienteering') {
    const six = base.sixStarFeatured.slice(0, 3);
    const five = base.fiveStarFeatured.slice(0, 3);
    shapes.push([`${source.name} (chosen)`, { ...base, sixStarFeatured: six, fiveStarFeatured: five,
      otherFiveStarPool: base.fiveStarFeatured.filter(item => !five.includes(item)) }]);
  }
  if (base.type === 'kernelLocating') {
    const six = base.sixStarFeatured.slice(0, 2);
    const five = base.fiveStarFeatured.slice(0, 3);
    shapes.push([`${source.name} (chosen)`, { ...base, sixStarFeatured: six, fiveStarFeatured: five,
      otherSixStarPool: base.sixStarFeatured.filter(item => !six.includes(item)),
      otherFiveStarPool: base.fiveStarFeatured.filter(item => !five.includes(item)) }]);
  }
  if (base.type === 'celebration') {
    // The reader already owns all but one: only that one is featured.
    shapes.push([`${source.name} (one missing)`, config(source, base.sixStarFeatured.slice(1).map(op => op.name))]);
  }
  return shapes;
}

function assertPool(label: string, pool: { item: GachaItem; weight: number }[]) {
  for (const [index, entry] of pool.entries()) {
    assert.equal(typeof entry.item?.name, 'string', `${label}: entry ${index} has no operator`);
    assert.ok(entry.item.name.length > 0, `${label}: entry ${index} has an empty name`);
    assert.ok(Number.isFinite(entry.weight) && entry.weight > 0, `${label}: ${entry.item.name} weighs ${entry.weight}`);
  }
  if (pool.length === 0) return;
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `${label}: shares add up to ${total}, not 1`);
}

const near = (actual: number[], expected: number[], label: string) => {
  assert.equal(actual.length, expected.length, label);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${label}: ${value} is not ${expected[index]}`));
};

/** Math.random, replayable: a pull sequence that crashes crashes every run. */
function seeded<T>(seed: number, run: () => T): T {
  const original = Math.random;
  let state = seed >>> 0;
  Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  try { return run(); } finally { Math.random = original; }
}

test('the fixture still carries every banner shape the pool builder crashed on', () => {
  const mechanics = new Set(props.banners.map(getMechanicType));
  for (const type of ['featured', 'limited', 'standard', 'kernel', 'kernelLocating', 'joint', 'orienteering', 'celebration', 'crossover', 'trio']) {
    assert.ok(mechanics.has(type as BannerConfig['type']), `no ${type} banner in the fixture`);
  }
  assert.equal(banner('Standard Pool #176 (Global)').lineupSource, 'pending');
  assert.deepEqual(banner('Standard Pool #176 (Global)').six_stars, []);
  assert.deepEqual(banner('Celebration - Kernel #3').six_stars, []);
  assert.equal(config(banner('Kernel #38 (Global)')).sixStarFeatured.length, 1);
});

test('every banner builds 6★ and 5★ pools of real operators whose shares add up to 1', () => {
  let shapes = 0;
  for (const source of props.banners) {
    for (const [label, built] of reachable(source)) {
      shapes++;
      assertPool(`${label} 6★`, sixStarWeightedPool(built));
      assertPool(`${label} 5★`, fiveStarWeightedPool(built));
      if (built.type === 'crossover' && built.fiveStarFeatured[0]) {
        assertPool(`${label} 5★ after one of the pair`, fiveStarWeightedPool(built, built.fiveStarFeatured[0].name));
      }
    }
  }
  assert.ok(shapes > props.banners.length, 'the chosen-lineup shapes were not exercised');
});

test('an unfilled featured slot gives its share to the rest of the pool, not to the other featured operator', () => {
  const pending = sixStarWeightedPool(config(banner('Standard Pool #176 (Global)')));
  assert.ok(pending.length > 0);
  assert.ok(pending.every(entry => entry.tag === 'other'));

  const complete = sixStarWeightedPool(config(banner('Standard Pool #175 (Global)')));
  near(complete.filter(entry => entry.tag === 'featured').map(entry => entry.weight), [0.25, 0.25], 'Standard Pool #175');

  // One of Kernel #38's two rate-ups is not kernel-eligible: the other keeps its 25%.
  const short = sixStarWeightedPool(config(banner('Kernel #38 (Global)')));
  const featured = short.filter(entry => entry.tag === 'featured');
  assert.equal(featured.length, 1);
  near([featured[0].weight], [0.25], 'Kernel #38 rate-up');
  near([short.filter(entry => entry.tag === 'other').reduce((sum, entry) => sum + entry.weight, 0)], [0.75], 'Kernel #38 others');

  // Limited: the returning rate-ups keep their 5x over the rest.
  const limited = sixStarWeightedPool(config(banner('[Festival] Ashes to Ashes, Ages on Ages')));
  const rateUp = limited.find(entry => entry.tag === 'rateUp');
  const other = limited.find(entry => entry.tag === 'other');
  assert.ok(rateUp && other);
  assert.ok(Math.abs(rateUp.weight / other.weight - 5) < 1e-9);
  near(limited.filter(entry => entry.tag === 'featured').map(entry => entry.weight), [0.35, 0.35], 'Festival featured');
});

test('a pending lineup, or a banner no 6★ can drop from, is not offered for pulls', () => {
  const pending = banner('Standard Pool #176 (Global)');
  assert.equal(simulatorPullable(pending, config(pending)), false);
  const noSix = banner('[Limited-Time] Quicksand Vortex');
  assert.equal(sixStarWeightedPool(config(noSix)).length, 0);
  assert.equal(simulatorPullable(noSix, config(noSix)), false);
  // A published lineup that simply names no 6★ rate-up is a real banner.
  const celebrationKernel = banner('Celebration - Kernel #3');
  assert.equal(simulatorPullable(celebrationKernel, config(celebrationKernel)), true);
  const complete = banner('Standard Pool #175 (Global)');
  assert.equal(simulatorPullable(complete, config(complete)), true);
});

test('pulling 300 times on every banner shape never yields an operator without a name', () => {
  for (const [index, source] of props.banners.entries()) {
    for (const [label, built] of reachable(source)) {
      const { state, items } = seeded(index + 1, () => doPulls(built, createInitialState(), 300));
      assert.equal(state.pullCount, 300, label);
      for (const item of items) {
        assert.equal(typeof item.name, 'string', `${label}: a ${item.rarity}★ pull has no name`);
        assert.ok([3, 4, 5, 6].includes(item.rarity), `${label}: rarity ${item.rarity}`);
      }
      // Soft pity guarantees a 6★ by pull 99, so the 6★ path ran on every shape.
      assert.ok(items.some(item => item.rarity === 6), `${label}: no 6★ in 300 pulls`);
    }
  }
});

test('an empty 6★ lineup pulls from the rest of the pool, and an empty pool does not throw', () => {
  const pending = config(banner('Standard Pool #176 (Global)'));
  const { items } = seeded(7, () => doPulls(pending, createInitialState(), 300));
  const sixes = items.filter(item => item.rarity === 6);
  assert.ok(sixes.length > 0);
  const offBanner = new Set(pending.otherSixStarPool.map(item => item.name));
  assert.ok(sixes.every(item => offBanner.has(item.name) && !item.isFeatured));

  const empty = config(banner('[Limited-Time] Quicksand Vortex'));
  const pulled = seeded(11, () => doPulls(empty, createInitialState(), 120)).items.filter(item => item.rarity === 6);
  assert.ok(pulled.length > 0);
  assert.ok(pulled.every(item => item.name === 'Unknown Operator'));
});

/* The crossover rules as the Persona 3 Reload announcement states them
   (ak.hypergryph.com/news/1457), on its banner in the fixture. Each pull draws twice (rarity,
   then who), so a scripted Math.random decides every pull. */
function scripted<T>(draw: (index: number) => number, run: () => T): T {
  const real = Math.random;
  let index = 0;
  Math.random = () => draw(index++);
  try { return run(); } finally { Math.random = real; }
}
const P3 = '[Crossover · Persona 3 Reload] Some Evening of White and Mystic Blue';

test('a crossover guarantees its featured 6★ within every 120 pulls, not just the first', () => {
  const built = config(banner(P3));
  assert.equal(built.type, 'crossover');
  // Every roll as high as it goes: no featured 6★ by chance, only by the guarantee.
  const { items } = scripted(() => .999, () => doPulls(built, createInitialState(), 240));
  const featured = items.map((item, i) => [i + 1, item] as const).filter(([, item]) => item.rarity === 6 && item.isFeatured).map(([pull]) => pull);
  assert.deepEqual(featured, [120, 240]);
});

test('a crossover with no rate-up 5★ in its first 50 pulls makes the next 5★ one of them', () => {
  const built = config(banner(P3));
  // Pull 10's forced 5★ is off-banner; pull 51's rarity roll lands on a 5★, and its high
  // roll would pick an off-banner one without the rule.
  const { items } = scripted(i => (i === 100 ? .05 : .999), () => doPulls(built, createInitialState(), 51));
  assert.equal(items[9].rarity, 5);
  assert.equal(items[9].isFeatured, false);
  assert.equal(items[50].rarity, 5);
  assert.ok(['Aegis', 'Yukari Takeba'].includes(items[50].name), items[50].name);
});

/* Who the simulator can give, with the operators' real pool fields: Global moved seven 6★ and
   seven 5★ from Standard to Kernel Headhunting with Standard Pool #177 (2026-10-09). The
   fixture's lookups are the release's after that batch was recorded (arkpedia-data 003abcaf).
   simulatorBannerConfig is what the page pulls from before a reader's own picks. */
function simulated(name: string, lookups: Partial<typeof props> = {}): BannerConfig {
  const p = { ...props, ...lookups };
  return simulatorBannerConfig(banner(name), p.pools, [], p.kernelLookup, p.releaseLookup, new Set(p.kernelExclusiveNames), p.howToObtainLookup, p.operatorSeriesMap);
}
const names = (items: GachaItem[]) => new Set(items.map(item => item.name));
const MOVED_SIX = ['Lee', 'Goldenglow', 'Fiammetta', 'Horn', 'Irene', 'Ebenholz', 'Dorothy'];
const MOVED_FIVE = ['Blacknight', 'Quercus', 'Kazemaru', 'Rockrock', 'Windflit', 'Hibiscus the Purifier', 'Greyy the Lightningbearer'];

test('from Standard Pool #177 the batch of 2026-10-09 is out of every Standard and limited off-rate pool', () => {
  for (const name of MOVED_SIX) assert.equal(props.kernelLookup[name], '2026/10/09', name);
  for (const source of ['Standard Pool #177 (Global)', '[Celebration] Sealed With Time']) {
    const built = simulated(source);
    const six = names(built.otherSixStarPool), five = names(built.otherFiveStarPool);
    assert.ok(six.size > 10 && five.size > 10, `${source} has off-rate pools`);
    for (const name of MOVED_SIX) assert.ok(!six.has(name), `${source} off-rate 6★ has ${name}`);
    for (const name of MOVED_FIVE) assert.ok(!five.has(name), `${source} off-rate 5★ has ${name}`);
    // Their weighted pools, as a pull draws from them.
    assert.ok(!sixStarWeightedPool(built).some(entry => MOVED_SIX.includes(entry.item.name)), source);
    assert.ok(!fiveStarWeightedPool(built).some(entry => MOVED_FIVE.includes(entry.item.name)), source);
  }
});

test('Standard Pool #176, which closed the morning the batch moved, still has it', () => {
  const built = simulated('Standard Pool #176 (Global)');
  for (const name of MOVED_SIX) assert.ok(names(built.otherSixStarPool).has(name), name);
  for (const name of MOVED_FIVE) assert.ok(names(built.otherFiveStarPool).has(name), name);
});

test('Kernel Locating #13 (2026-10-20) offers the batch it names: Goldenglow, Dorothy, Blacknight and Quercus', () => {
  const built = simulated('Kernel Locating #13 (Global)');
  assert.equal(built.type, 'kernelLocating');
  for (const name of ['Goldenglow', 'Dorothy']) assert.ok(names(built.sixStarFeatured).has(name), name);
  for (const name of ['Blacknight', 'Quercus']) assert.ok(names(built.fiveStarFeatured).has(name), name);
  // Every operator the announcement names is one the simulator offers.
  assert.equal(built.sixStarFeatured.length, banner('Kernel Locating #13 (Global)').six_stars.length);
  assert.equal(built.fiveStarFeatured.length, banner('Kernel Locating #13 (Global)').five_stars.length);
});

test('a Kernel banner has whoever was in the Kernel pool while it ran: Kernel #63 gains the batch, Kernel #62 and #24 closed before their moves', () => {
  // Kernel #63 ran 2026/10/06-10/20; the batch joined Kernel Headhunting on 10/09, and the official
  // permit range of that day (news/4814) already counts the seven 6★ among the pool's.
  const k63 = simulated('Kernel #63 (Global)');
  for (const name of MOVED_SIX) assert.ok(names(k63.otherSixStarPool).has(name), `Kernel #63 has ${name}`);
  for (const name of MOVED_FIVE) assert.ok(names(k63.otherFiveStarPool).has(name), `Kernel #63 has ${name}`);
  // Kernel #62 closed 10/06.
  const k62 = simulated('Kernel #62 (Global)');
  for (const name of MOVED_SIX) assert.ok(!names(k62.otherSixStarPool).has(name), `Kernel #62 has ${name}`);
  // Kernel #24 closed at the 04:00 reset of 2024/12/17 that opened Kernel #25 and moved the
  // second batch: Passenger is not in it, in any time zone.
  assert.equal(props.kernelLookup.Passenger, '2024/12/17');
  assert.ok(!names(simulated('Kernel #24 (Global)').otherSixStarPool).has('Passenger'));
  assert.ok(names(k62.otherSixStarPool).has('Passenger'));
});

test('with the batch still recorded as Standard, as the records were until 2026-10-14, Standard Pool #177 gave it and Kernel Locating #13 did not', () => {
  const howToObtainLookup = structuredClone(props.howToObtainLookup);
  const kernelLookup = { ...props.kernelLookup };
  for (const name of [...MOVED_SIX, ...MOVED_FIVE]) {
    howToObtainLookup[name] = { ...howToObtainLookup[name], 'Standard Headhunting': 'Yes', 'Kernel Headhunting': 'No' };
    delete kernelLookup[name];
  }
  const kernelExclusiveNames = props.kernelExclusiveNames.filter(name => ![...MOVED_SIX, ...MOVED_FIVE].includes(name));
  const stale = { howToObtainLookup, kernelLookup, kernelExclusiveNames };
  assert.ok(names(simulated('Standard Pool #177 (Global)', stale).otherSixStarPool).has('Goldenglow'));
  assert.ok(!names(simulated('Kernel Locating #13 (Global)', stale).sixStarFeatured).has('Goldenglow'));
});

test('rotating selection counts total pulls and awards each of the two different rate-ups once', () => {
  for (const source of ['Standard Pool #175 (Global)', 'Kernel #63 (Global)']) {
    const built = simulated(source);
    assert.equal(built.sixStarGuarantee, 'selection');
    const [first, other] = built.sixStarFeatured;
    const start = { ...createInitialState(), pullCount: 149, obtainedCounts: { [first.name]: 3, [other.name]: 2 } };
    const pullSix = (state: typeof start | ReturnType<typeof createInitialState>, choice = .99) =>
      scripted(i => i % 2 ? choice : 0, () => doPulls(built, state, 1));
    const threshold = pullSix(start);
    assert.equal(threshold.state.firstSelection, undefined);
    const after = pullSix(threshold.state, 0);
    assert.equal(after.items[0].name, first.name);
    assert.equal(after.items[0].featuredGuaranteeEvent, 'guarantee');
    const at300 = pullSix({ ...after.state, pullCount: 299 });
    assert.equal(at300.state.secondSelectionUsed, undefined);
    const wait = scripted(() => .99, () => doPulls(built, at300.state, 4));
    assert.equal(wait.state.secondSelectionUsed, undefined);
    const second = pullSix(wait.state, 0);
    assert.equal(second.items[0].name, other.name);
    assert.equal(second.items.length, 1);
    assert.equal(second.state.secondSelectionUsed, true);
    assert.equal(pullSix(second.state).items[0].featuredGuaranteeEvent, undefined);
  }
});

test('archived rotations, Kernel Locating and Celebration Kernel have their own rules', () => {
  const standard = banner('Standard Pool #175 (Global)');
  for (const [date, active] of [['2025/08/15', false], ['2025/08/29', true]] as const) {
    assert.equal(config({ ...standard, global_date: date, globalPoolId: undefined }).sixStarGuarantee === 'selection', active);
  }
  assert.equal(config(banner('Kernel #38 (Global)')).sixStarGuarantee, undefined);
  assert.equal(config(banner('Kernel Locating #13 (Global)')).sixStarGuarantee, undefined);
  assert.equal(config(banner('Celebration - Kernel #3')).sixStarGuarantee, undefined);
});

test('The Front That Was and Kernel Locating allow off-banner five-stars at the displayed rate', () => {
  for (const [source, expected] of [['The Front That Was #4', 0.6], ['Kernel Locating #13 (Global)', 0.5]] as const) {
    const built = source.startsWith('Kernel') ? reachable(banner(source)).at(-1)![1] : simulated(source);
    const pool = fiveStarWeightedPool(built);
    const featured = names(built.fiveStarFeatured);
    const share = pool.filter(row => featured.has(row.item.name)).reduce((sum, row) => sum + row.weight, 0);
    assert.ok(Math.abs(share - expected) < 1e-8);
    const pick = scripted(i => i % 2 ? .99 : .05, () => doPulls(built, createInitialState(), 1)).items[0];
    assert.equal(pick.rarity, 5);
    assert.equal(pick.isFeatured, false);
  }
});

test('original crossover protection stops after the first copy and allows an off-banner 5★ after pull 50', () => {
  const original = config({ ...banner(P3), cn_date: '2025/09/04' });
  assert.equal(original.sixStarGuarantee, 'first120');
  const { items } = scripted(i => i === 100 ? .05 : .999, () => doPulls(original, createInitialState(), 240));
  assert.equal(items[50].rarity, 5);
  assert.equal(items[50].isFeatured, false);
  assert.deepEqual(items.flatMap((item, i) => item.rarity === 6 && item.isFeatured ? [i + 1] : []), [120]);
});

test('Celebration lists and draws only the 5★ Standard pool from its run', () => {
  const built = simulated('Celebration & Hope');
  const listed = names(built.otherFiveStarPool);
  assert.deepEqual(built.fiveStarFeatured, []);
  assert.ok(listed.has('Cantabile'));
  assert.ok(listed.has('Kazemaru'), 'still in Standard before the October move');
  assert.ok(!listed.has('Elysium'), 'already moved to Kernel');
  for (const name of ['Blitz', 'Doc', 'Misumi Uika']) assert.ok(!listed.has(name), name);

  const draws = fiveStarWeightedPool(built);
  assert.deepEqual(draws.map(row => row.item), built.otherFiveStarPool);
  near(draws.map(row => row.weight), draws.map(() => 1 / draws.length), built.label);

  // Crossover exclusives remain featured on their own banner.
  const persona = simulated(P3);
  assert.deepEqual(persona.fiveStarFeatured.map(item => item.name), ['Aegis', 'Yukari Takeba']);
  assert.ok(fiveStarWeightedPool(persona).some(row => row.item.name === 'Yukari Takeba'));
});

test('Kernel celebrations derive all rarities from their run and never invent a 5★ rate-up', () => {
  for (const n of [1, 2, 3]) {
    const source = banner(`Celebration - Kernel #${n}`);
    const built = simulated(source.name);
    assert.equal(built.type, 'celebration');
    assert.deepEqual(built.fiveStarFeatured, []);
    assert.deepEqual(built.otherSixStarPool, []);
    assert.ok(names(built.sixStarFeatured).has('Suzuran'));
    assert.equal(names(built.sixStarFeatured).has('Weedy'), n >= 2);
    assert.equal(names(built.sixStarFeatured).has('Gnosis'), n === 3);
    assert.equal(names(built.otherFiveStarPool).has('Elysium'), n >= 2);
    assert.equal(names(built.otherFiveStarPool).has('Aurora'), n === 3);
    assert.equal(names(built.fourStarPool).has('Windscoot'), n === 3);
    assert.ok(names(built.threeStarPool).has('Kroos'));
    const five = fiveStarWeightedPool(built);
    assert.ok(five.length > 1 && five.every(row => row.item.name !== 'Absinthe'));
    near(five.map(row => row.weight), five.map(() => 1 / five.length), source.name);
    const six = sixStarWeightedPool(built);
    near(six.map(row => row.weight), six.map(() => 1 / six.length), source.name);
    const all = built.sixStarFeatured.map(op => op.name);
    assert.deepEqual(config(source, all).sixStarFeatured, built.sixStarFeatured, 'all owned');
    const oneMissing = config(source, all.slice(1));
    assert.deepEqual(oneMissing.sixStarFeatured, built.sixStarFeatured.slice(0, 1));
    const batch = scripted(i => i % 2 ? .999 : 0, () => doPulls(oneMissing, createInitialState(), 10));
    assert.equal(batch.items[0].name, all[0]);
    assert.equal(batch.items[1].name, all.at(-1));
    assert.ok(batch.items.every(item => !item.isFeatured && !item.isRateUp));
  }
});

test('an empty 5★ lineup never turns the first icon into a rate-up', () => {
  const short = config({ ...banner('Kernel #38 (Global)'), five_stars: [] });
  assert.deepEqual(short.fiveStarFeatured, []);
  assert.ok(fiveStarWeightedPool(short).every(row => row.item.name !== 'Absinthe'));
});

test('Celebration reopens the full roster when the first two 6★ fall in the same batch', () => {
  const source = banner('Celebration & Hope');
  const built = config(source, source.six_stars.slice(1));
  const batch = scripted(i => i % 2 ? .999 : 0, () => doPulls(built, createInitialState(), 10));
  assert.equal(batch.items[0].name, source.six_stars[0]);
  assert.equal(batch.items[1].name, source.six_stars.at(-1));
});

test('the Limited free copy and single-featured protection respect their regional introduction', () => {
  const limited = banner('[Celebration] Sealed With Time');
  const featured = banner('Rage of The Many');
  for (const [date, active] of [['2024/10/30', false], ['2024/10/31', true]] as const) {
    const built = config({ ...limited, global_date: date });
    const pull = scripted(() => .99, () => doPulls(built, { ...createInitialState(), pullCount: 299 }, 1));
    assert.equal(pull.items.some(item => item.isBonus), active);
  }
  const before = config({ ...featured, global_date: '2023/10/23', globalPoolId: undefined });
  const after = config({ ...featured, global_date: '2023/10/24', globalPoolId: undefined });
  const state = { ...createInitialState(), pullsSinceFeatured6Star: 149 };
  const pullSix = (built: BannerConfig, previous = state) => scripted(i => i % 2 ? .999 : 0, () => doPulls(built, previous, 1));
  const threshold = pullSix(after);
  assert.equal(threshold.items[0].isFeatured, false);
  assert.equal(pullSix(after, threshold.state).items[0].featuredGuaranteeEvent, 'guarantee');
  assert.equal(pullSix(before, threshold.state).items[0].isFeatured, false);
});

test('Other available operators stays visible after pulls with or without an off-rate 6★', () => {
  const limited = simulated('[Celebration] Sealed With Time');
  const otherLimitedNames = limited.otherSixStarPool
    .filter((item) => props.howToObtainLookup[item.name]?.Limited === 'Yes')
    .map((item) => item.name);
  const offRateStandard = limited.otherSixStarPool.find((item) => props.howToObtainLookup[item.name]?.Limited !== 'Yes');
  assert.ok(otherLimitedNames.length > 0, 'fixture limited banner should have other limited 6★ in otherSixStarPool');
  assert.ok(offRateStandard, 'fixture limited banner should have non-limited 6★ in otherSixStarPool');

  // Before pulls: non-rate-up limited operators are shown.
  const initialState = createInitialState();
  assert.deepEqual(
    visibleOtherSixStars(limited, props.howToObtainLookup, initialState.obtainedCounts).map((item) => item.name),
    otherLimitedNames,
  );

  // After pulls with no off-rate 6★ (e.g. only 3★ pulls): other limited operators must stay visible.
  const noOffRate = scripted(() => 0.99, () => doPulls(limited, initialState, 10));
  assert.equal(noOffRate.state.pullCount, 10);
  assert.deepEqual(
    visibleOtherSixStars(limited, props.howToObtainLookup, noOffRate.state.obtainedCounts).map((item) => item.name),
    otherLimitedNames,
  );

  // After pulls with an off-rate standard 6★: both other limited operators and the pulled off-rate are visible.
  const withStandardOffRate = {
    ...noOffRate.state.obtainedCounts,
    [offRateStandard.name]: 1,
  };
  const visibleAfterStandard = visibleOtherSixStars(limited, props.howToObtainLookup, withStandardOffRate).map((item) => item.name);
  for (const name of otherLimitedNames) {
    assert.ok(visibleAfterStandard.includes(name), `${name} should stay visible after pulling a standard off-rate`);
  }
  assert.ok(visibleAfterStandard.includes(offRateStandard.name), 'pulled standard off-rate should appear');
  assert.equal(visibleAfterStandard.length, otherLimitedNames.length + 1);

  // After pulls with an off-rate limited 6★: all other limited operators remain visible without duplication.
  const withLimitedOffRate = {
    ...noOffRate.state.obtainedCounts,
    [otherLimitedNames[0]]: 2,
  };
  assert.deepEqual(
    visibleOtherSixStars(limited, props.howToObtainLookup, withLimitedOffRate).map((item) => item.name),
    otherLimitedNames,
  );

  // Non-limited banner: empty before pulls and after pulls without an off-rate; shows only pulled off-rates.
  const standard = simulated('Rage of The Many');
  const standardOffRate = standard.otherSixStarPool[0];
  assert.ok(standardOffRate, 'fixture featured banner should have off-rate 6★ operators');
  assert.deepEqual(visibleOtherSixStars(standard, props.howToObtainLookup, {}), []);
  assert.deepEqual(visibleOtherSixStars(standard, props.howToObtainLookup, { [standard.sixStarFeatured[0].name]: 1 }), []);
  assert.deepEqual(
    visibleOtherSixStars(standard, props.howToObtainLookup, { [standardOffRate.name]: 1 }).map((item) => item.name),
    [standardOffRate.name],
  );
});
