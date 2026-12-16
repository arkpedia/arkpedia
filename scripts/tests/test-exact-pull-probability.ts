import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateOdds } from '../../lib/pulls/exactProbability';
import { formatChance, guaranteedCopies, simulateOdds, sixStarChance, type BannerOdds, type OddsRequest, type OddsResult } from '../../lib/pulls/probability';
import { FeaturedSixLaw, sixStarLaw } from '../../lib/pulls/pullLaws';
const op = (name: string, rarity: 5 | 6, share: number, spark?: number) => ({ name, rarity, share, kind: 'featured' as const, icon: null, spark });
const orchid: BannerOdds = { id: 'LINKAGE_74_0_1', type: 'crossover', sources: [], operators: [op('Orchid', 6, .5), op('Catapult', 5, .5)] };
const pair: BannerOdds = { id: 'pair', type: 'crossover', sources: [], operators: [op('Six', 6, .5), op('Five A', 5, .25), op('Five B', 5, .25)] };
const limited: BannerOdds = { id: 'limited', type: 'limited', sources: [], bonus: 'Six A', operators: [op('Six A', 6, .35, 300), op('Six B', 6, .35, 300), op('Five', 5, .5, 75)] };
const near = (actual: number, expected: number, tolerance = 1e-11) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
const request = (rules: BannerOdds, pulls: number, copies: number[]): OddsRequest => ({ rules, pulls, targets: copies.map((copies, index) => ({ name: rules.operators[index].name, copies })), spark: false });

test('reported Orchid case is calculated exactly and adding Catapult never raises success', () => {
  const alone = calculateOdds(request(orchid, 230, [6]));
  const both = calculateOdds(request(orchid, 230, [6, 1]));
  // Independently evaluated six-star pity / 120-pull-reset recurrence.
  near(alone.all.probability, .0712918727955598);
  near(both.all.probability, .0712918697960694);
  assert.equal(alone.method, 'exact'); assert.equal(alone.samples, 0);
  assert.ok(both.all.probability <= alone.all.probability);
  assert.deepEqual(both.copies[0], alone.copies[0]);
});

test('exact one-pull and first-ten probabilities match closed forms', () => {
  const result = calculateOdds(request(limited, 1, [1, 1, 1]));
  near(result.copies[0][0].probability, .007);
  near(result.copies[1][0].probability, .007);
  near(result.copies[2][0].probability, .04);
  assert.equal(result.all.probability, 0);
  const fiveOnly: BannerOdds = { id: 'five', type: 'limited', sources: [], operators: [op('Five', 5, 1)] };
  near(calculateOdds(request(fiveOnly, 10, [1])).all.probability, 1 - .92 ** 10 + .9 ** 10);
});

test('paired crossover guarantee contributes the exact two-pull joint probability', () => {
  const result = calculateOdds({ rules: pair, pulls: 2, targets: [{ name: 'Five A', copies: 1 }, { name: 'Five B', copies: 1 }], spark: false });
  near(result.all.probability, .04 * .08);
  assert.ok(result.all.probability > result.copies[0][0].probability * result.copies[1][0].probability);
});

test('limited shared spark wallet, 300-pull gift and ordered goals are handled jointly', () => {
  const base = request(limited, 75, [1, 1, 1]);
  const both = calculateOdds(base);
  const reversed = calculateOdds({ ...base, targets: [...base.targets].reverse() });
  near(reversed.all.probability, both.all.probability);
  assert.deepEqual(reversed.copies, [...both.copies].reverse());
  assert.ok(calculateOdds({ ...base, spark: true }).all.probability >= both.all.probability);
  const gift = calculateOdds({ ...request(limited, 300, [2, 1]), spark: true });
  assert.equal(gift.copies[0][1].certain, true);
  assert.equal(gift.all.certain, false, 'one wallet cannot buy both missing six-stars');
  assert.ok(gift.all.probability < 1);
});

test('normal three-target crossover agrees with an independent sampler without using it for results', () => {
  const input = request(pair, 80, [1, 1, 1]);
  const exact = calculateOdds(input);
  const sampled = simulateOdds(input, 50000);
  near(sampled.all.probability, exact.all.probability, .008);
  for (let i = 0; i < 3; i++) for (let n = 0; n < 6; n++) near(sampled.copies[i][n].probability, exact.copies[i][n].probability, .008);
  const stronger = calculateOdds(request(pair, 80, [2, 1, 1]));
  assert.ok(stronger.all.probability <= exact.all.probability);
});

test('zero budget is impossible and a larger budget never lowers an exact chance', () => {
  assert.equal(calculateOdds(request(orchid, 0, [1])).all.impossible, true);
  let previous = 0;
  for (const pulls of [1, 9, 10, 11, 50, 51, 120]) {
    const result = calculateOdds(request(orchid, pulls, [1, 1]));
    assert.ok(result.all.probability >= previous - 1e-12);
    previous = result.all.probability;
  }
});

test('Standard safety-net calculation agrees with the reference sampler after 150 pulls', () => {
  const single: BannerOdds = { ...orchid, type: 'single', id: 'single' };
  const input = request(single, 200, [2]);
  const exact = calculateOdds(input);
  const sampled = simulateOdds(input, 50000);
  for (let n = 0; n < 6; n++) near(sampled.copies[0][n].probability, exact.copies[0][n].probability, .008);
});

test('Orienteering uses the chosen pool and roster order does not change calculated odds', () => {
  const rules: BannerOdds = { id: 'orienteering', type: 'orienteering', sources: [], operators: [
    ...['A', 'B', 'C'].map(name => op(name, 6, 0)), ...['D', 'E', 'F'].map(name => op(name, 5, 0)),
  ] };
  const input = { ...request(rules, 1, [1]), roster: rules.operators.map(op => op.name) };
  near(calculateOdds(input).all.probability, .02 / 3);
  assert.deepEqual(calculateOdds({ ...input, roster: [...input.roster].reverse() }), calculateOdds(input));
  const five = { ...input, targets: [{ name: 'D', copies: 1 }] };
  near(calculateOdds(five).all.probability, .08 * .2);
});

/**
 * The rules once more, pull by pull, with nothing factored out: every history that can still
 * matter is kept and every outcome of the next pull added up. Slow, and only good for short
 * plans, but it shares no step with the calculator beyond the 6★ rate.
 */
function pullByPull({ rules, pulls, targets }: OddsRequest): number {
  interface State { pity: number; since: number; netUsed: boolean; opened: boolean; seen: boolean; owed: number; counts: number[]; mass: number }
  const six = rules.operators.filter(op => op.rarity === 6), five = rules.operators.filter(op => op.rarity === 5);
  const crossover = rules.type === 'crossover', single = rules.type === 'single';
  let states = new Map<string, State>([['', { pity: 0, since: 0, netUsed: false, opened: false, seen: false, owed: -1, counts: targets.map(() => 0), mass: 1 }]]);
  for (let pull = 1; pull <= pulls; pull++) {
    const next = new Map<string, State>();
    for (const state of states.values()) {
      const move = (mass: number, change: Partial<State>, name?: string) => {
        if (mass <= 0) return;
        const counts = state.counts.map((count, i) => targets[i].name === name ? Math.min(targets[i].copies, count + 1) : count);
        const since = name !== undefined && name === six[0].name ? 0 : crossover || single ? Math.min(150, state.since + 1) : 0;
        const to = { ...state, since, ...change, counts };
        const key = [to.pity, to.since, +to.netUsed, +to.opened, +to.seen, to.owed, ...counts].join();
        const found = next.get(key);
        if (found) found.mass += mass * state.mass; else next.set(key, { ...to, mass: mass * state.mass });
      };
      const hard = crossover && state.since === 119, net = single && !state.netUsed && state.since >= 150;
      const sixRate = hard ? 1 : sixStarChance(state.pity);
      const got = { pity: 0, opened: true };
      if (hard || net) move(sixRate, { ...got, netUsed: state.netUsed || net }, six[0].name);
      else {
        for (const op of six) move(sixRate * op.share, got, op.name);
        move(sixRate * (1 - six.reduce((sum, op) => sum + op.share, 0)), got);
      }
      const fiveRate = (1 - sixRate) * (pull === 10 && !state.opened ? 1 : .08 / .98);
      const missed = { pity: state.pity + 1 };
      if (crossover) {
        const share = five.reduce((sum, op) => sum + op.share, 0);
        five.forEach((op, i) => {
          const rate = state.owed >= 0 ? +(state.owed === i) : pull > 50 && !state.seen ? op.share / share : op.share;
          move(fiveRate * rate, { ...missed, opened: true, seen: true, owed: !state.seen && five.length > 1 ? 1 - i : -1 }, op.name);
        });
        if (state.owed < 0 && !(pull > 50 && !state.seen)) move(fiveRate * (1 - share), { ...missed, opened: true });
      } else {
        for (const op of five) move(fiveRate * op.share, { ...missed, opened: true }, op.name);
        move(fiveRate * (1 - five.reduce((sum, op) => sum + op.share, 0)), { ...missed, opened: true });
      }
      move(1 - sixRate - fiveRate, missed);
    }
    states = next;
  }
  return [...states.values()].reduce((sum, state) => sum + (state.counts.every((count, i) => count === targets[i].copies) ? state.mass : 0), 0);
}
const single: BannerOdds = { id: 'single', type: 'single', sources: [], operators: [op('Six', 6, .5), op('Five A', 5, .25), op('Five B', 5, .25)] };
const returners: BannerOdds = { ...limited, id: 'returners', operators: [...limited.operators, ...[300, 300, 200, 200, 200].map((spark, i) => ({ ...op(`Returner ${i}`, 6, i ? .0044 : .022, spark), kind: 'returning' as const }))] };
const orienteering: BannerOdds = { id: 'orienteering', type: 'orienteering', sources: [], operators: [...['A', 'B', 'C'].map(name => op(name, 6, 0)), ...['D', 'E', 'F'].map(name => op(name, 5, 0))] };
const roster = orienteering.operators.map(op => op.name);

test('every guarantee agrees with the rules played out pull by pull', () => {
  for (const [rules, pulls, copies] of [
    [pair, 9, [1, 1, 1]], [pair, 10, [0, 2, 1]], [pair, 11, [0, 1, 1]], [pair, 50, [0, 1, 1]], [pair, 51, [0, 1, 1]], [pair, 58, [1, 1, 2]], [pair, 64, [0, 1, 0]],
    [orchid, 10, [0, 1]], [orchid, 52, [0, 1]], [orchid, 121, [1, 1]],
    [single, 10, [1, 1, 0]], [single, 75, [1, 1, 1]], [single, 153, [1, 1, 0]],
    [limited, 10, [1, 0, 1]], [limited, 80, [1, 1, 2]], [returners, 60, [1, 1, 1, 1]],
  ] as [BannerOdds, number, number[]][]) {
    const targets = copies.flatMap((copies, i) => copies ? [{ name: rules.operators[i].name, copies }] : []);
    const input: OddsRequest = { rules, pulls, targets, spark: false };
    near(calculateOdds(input).all.probability, pullByPull(input));
  }
});

test('the figures of the earlier calculator, which kept every pity and copy count together', () => {
  for (const [rules, pulls, copies, expected] of [
    [pair, 200, [2, 3, 0], .7735656079021804], [orchid, 160, [2, 3], .7273732294038503],
  ] as [BannerOdds, number, number[], number][]) {
    const targets = copies.flatMap((copies, i) => copies ? [{ name: rules.operators[i].name, copies }] : []);
    near(calculateOdds({ rules, pulls, targets, spark: false }).all.probability, expected);
  }
});

test('a plan is answered at any size, for any goals, with a bounded amount of work', () => {
  // The reported plan, refused at 1,234 pulls: six copies are guaranteed there, and a missing 5★ is out of the question.
  const reported = calculateOdds(request(pair, 1234, [6, 1, 1]));
  assert.equal(formatChance(reported.all), '>99.9%');
  assert.equal(reported.all.certain, false, 'no rule promises both 5★ by then');
  assert.ok(reported.copies[0].every(chance => chance.certain), 'one featured 6★ in every 120 pulls');
  assert.ok(1 - reported.all.probability < 1e-9);
  for (const rules of [orchid, pair, single, limited, returners, orienteering]) for (const pulls of [0, 1, 60, 719, 2500, 20000, 100000]) for (const spark of rules.type === 'limited' ? [false, true] : [false]) {
    for (const [wanted, copies] of [[20, 1], [20, 6]]) {
      const targets = rules.operators.slice(0, wanted).map(op => ({ name: op.name, copies }));
      const meter = { steps: 0 };
      const result = calculateOdds({ rules, pulls, targets, spark, roster: rules === orienteering ? roster : undefined }, meter);
      const label = `${rules.id} ${pulls} pulls, ${targets.length} goals of ${copies}${spark ? ', sparking' : ''}`;
      assert.equal(result.method, 'exact', label);
      // A thousand million steps of the inner loops take about a second on a laptop.
      assert.ok(meter.steps < 8e8, `${label} took ${meter.steps} steps`);
      for (const chance of [result.all, ...result.copies.flat()]) {
        assert.ok(chance.probability >= 0 && chance.probability <= 1, label);
        assert.equal(chance.impossible, chance.probability === 0, label);
        assert.ok(!chance.certain || chance.probability === 1, label);
      }
      for (const [i, row] of result.copies.entries()) {
        for (let n = 1; n < 6; n++) assert.ok(row[n].probability <= row[n - 1].probability + 1e-10, label);
        assert.ok(result.all.probability <= row[copies - 1].probability + 1e-10, `${label}: all goals never beat one of them`);
        const { name, spark: price } = targets[i] && rules.operators[i];
        const promised = guaranteedCopies(rules, rules.operators[i], pulls) + (spark && price ? Math.floor(pulls / price) : 0);
        row.forEach((chance, n) => assert.equal(chance.certain, promised > n, `${label}: ${name} certain only by rule`));
      }
    }
  }
});

test('long plans agree with the reference sampler', () => {
  const runs = 4000;
  const close = (exact: OddsResult, sampled: OddsResult, label: string) => {
    for (const [a, b] of [[exact.all, sampled.all], ...exact.copies.flatMap((row, i) => row.map((chance, n) => [chance, sampled.copies[i][n]]))]) {
      assert.ok(Math.abs(a.probability - b.probability) < 5 * Math.sqrt(a.probability * (1 - a.probability) / runs) + 3 / runs, `${label}: ${a.probability} against ${b.probability}`);
    }
  };
  for (const [rules, pulls, copies, spark] of [
    [pair, 420, [6, 5, 6], false], [orchid, 520, [6, 6], false], [single, 480, [5, 4, 6], false],
    [returners, 900, [2, 3, 6, 1, 1], true], [returners, 3000, [6, 6, 6, 3, 1, 0, 1], false], [returners, 1500, [1, 1, 1, 1, 1, 1, 1, 1], true],
  ] as [BannerOdds, number, number[], boolean][]) {
    const targets = copies.flatMap((copies, i) => copies ? [{ name: rules.operators[i].name, copies }] : []);
    const input: OddsRequest = { rules, pulls, targets, spark };
    close(calculateOdds(input), simulateOdds(input, runs), `${rules.id} ${pulls}`);
  }
  const input: OddsRequest = { ...request(orienteering, 600, [4, 5, 3, 2, 4, 6]), roster };
  close(calculateOdds(input), simulateOdds(input, runs), 'orienteering');
});

test('next to nothing is left out: the chances of every number of 6★ add up to one', () => {
  const meter = { steps: 0 }, total = (law: Float64Array) => law.reduce((sum, mass) => sum + mass, 0);
  for (const type of ['crossover', 'single'] as const) {
    const law = new FeaturedSixLaw(type, .5, 2000, true, meter);
    for (const pulls of [1, 60, 119, 120, 121, 700, 2000]) near(total(law.law(0, pulls)), 1, 2e-11);
  }
  for (const pulls of [1, 98, 99, 100, 1234, 100000]) for (const pity of [0, 10]) near(total(sixStarLaw(pulls, pity, meter)), 1, 1e-11);
});

test('what cannot happen reads 0%, and what hardly can does not', () => {
  const many: BannerOdds = { id: 'many', type: 'limited', sources: [], operators: Array.from({ length: 20 }, (_, i) => op(`Returner ${i}`, 6, .01)) };
  assert.equal(calculateOdds(request(many, 100, many.operators.map(() => 6))).all.impossible, true, '120 copies in 100 pulls');
  const barely = calculateOdds(request(many, 120, many.operators.map(() => 6))).all;
  assert.equal(barely.impossible, false); assert.equal(formatChance(barely), '<0.1%');
  // After one rate-up 5★ the next is the other, so a second copy of it takes three pulls.
  const second = (pulls: number) => calculateOdds({ rules: pair, pulls, targets: [{ name: 'Five A', copies: 2 }], spark: false }).all;
  assert.equal(second(2).impossible, true); assert.equal(second(3).impossible, false);
});

test('a banner of a shape no verified one has is sampled, and says so', () => {
  const two: BannerOdds = { ...single, id: 'two', operators: [op('Six', 6, .25), op('Other Six', 6, .25), op('Five', 5, .5)] };
  const result = calculateOdds({ rules: two, pulls: 100, targets: [{ name: 'Other Six', copies: 1 }], spark: false });
  assert.equal(result.method, 'simulation'); assert.ok(result.samples >= 2000);
});
