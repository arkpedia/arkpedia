import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllOperators } from '../../lib/operators/operators';
import { clampInteger } from '../../lib/operators/operatorStats';
import { defaultProductionSpots, getFacilities, presetLevels, presetSpots } from '../../lib/base/baseConfig';
import { toBaseRosters } from '../../lib/base/baseGroupRosters';
import { activeBaseSkills } from '../../lib/base/activeBaseSkills';
import { calculateBase } from '../../lib/base/calculateBase';
import { optimizeBase, DEFAULT_WEIGHTS, type OwnedOperator, type OptimizerResult } from '../../lib/base/baseOptimizer';
import type { SimulationBase } from '../../lib/base/baseSimulation';
import type { FactoryProducts, FacilityLevels } from '../../lib/base/baseTypes';
import groups from '../../data/base-group-rosters.json';
import slots from '../../data/base-skill-slots.json';
import recipes from '../../data/base-workshop-recipes.json';
import account from '../../tests/fixtures/base-account.json';

const operators = getAllOperators().filter(op => !/^Amiya \(/.test(op.name));
const shared = { operators, rosters: toBaseRosters(groups), skillSlots: slots, workshopRecipes: recipes };
const near = (actual: number, expected: number, tolerance = 1e-6) => assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const placed = (assignments: Record<string, ({ operatorName: string } | null)[]>) => Object.values(assignments).flatMap(s => s.flatMap(x => x ? [x.operatorName] : []));

const full243 = getFacilities(presetSpots('2-4-3'), presetLevels('2-4-3'));
const products243 = Object.fromEntries(full243.filter(f => f.kind === 'factory').map((f, i) => [f.id, i < 2 ? 'Precious Metals' : 'Battle Records'])) as FactoryProducts;
// Full-roster searches are local opt-in benchmarks, never routine GitHub runner work.
// Keep them lazy: even loading this test file must not run a large optimization.
const fullRosterEnabled = !process.env.CI && process.env.ARKPEDIA_BASE_FULL_ROSTER === '1';
const fullRuns = new Map<number, OptimizerResult>();
function fullRun(interval: number) {
  const cached = fullRuns.get(interval);
  if (cached) return cached;
  const promotions = ['Base', 'Elite 1', 'Elite 2'] as const;
  const roster: Record<string, OwnedOperator> = {};
  for (const { name, stats } of operators) {
    const phase = stats?.phases.at(-1);
    assert(phase && promotions[phase.elite], `Missing promotion data for ${name}`);
    roster[name] = { eliteLevel: promotions[phase.elite], level: clampInteger(60, phase.minLevel, phase.maxLevel) };
  }
  const result = optimizeBase({ base: { ...shared, facilities: full243 }, roster, loginInterval: interval, factoryProducts: products243 });
  fullRuns.set(interval, result);
  return result;
}

test('on a one-room base the optimizer finds the best Trading Post team that brute force over every team finds', () => {
  // Only one level 3 Trading Post and one dorm are built.
  const spots = defaultProductionSpots();
  const tp = Object.keys(spots).find(id => spots[id] === 'tradingPost')!;
  const levels: FacilityLevels = Object.fromEntries([...Object.keys(spots).map(id => [id, id === tp ? 3 : 0]),
    ['controlCenter', 0], ['dormitory1', 5], ['dormitory2', 0], ['dormitory3', 0], ['dormitory4', 0], ['receptionRoom', 0], ['office', 0], ['trainingRoom', 0], ['workshop', 0]]);
  const facilities = getFacilities(spots, levels);
  const base: SimulationBase = { ...shared, facilities };
  const names = ['Texas', 'Lappland', 'Exusiai', 'Shamare', 'Tequila', 'Myrtle'];
  const roster = Object.fromEntries(names.map(n => [n, { eliteLevel: 'Elite 2', level: 60 } as OwnedOperator]));
  const value = (team: string[]) => {
    const r = calculateBase({ ...base, assignments: { [tp]: team.map(n => ({ operatorName: n, eliteLevel: 'Elite 2', level: 60 })) }, factoryProducts: {}, loginInterval: 12, swapPolicy: 'onLogin' });
    return r.dailyGoldWorthGreen * DEFAULT_WEIGHTS.lmd;
  };
  // Every team of one, two or three: the optimizer may rightly leave a place empty.
  let best = -Infinity;
  const teams: string[][] = [[]];
  for (const name of names) for (const t of [...teams]) if (t.length < 3) teams.push([...t, name]);
  for (const team of teams) if (team.length) best = Math.max(best, value(team));
  const result = optimizeBase({ base, roster, loginInterval: 12, factoryProducts: {} });
  near(value(placed({ [tp]: result.crews[0][tp] ?? [] })), best);
});

test('the optimizer only places owned operators, and only with the skills their promotion and level unlock', () => {
  // FEater's Elite 2 skill replaces her base one; at Elite 0 she must be scored with the base one.
  const roster: Record<string, OwnedOperator> = { FEater: { eliteLevel: 'Base', level: 1 }, Adnachiel: { eliteLevel: 'Base', level: 1 }, Melantha: { eliteLevel: 'Elite 1', level: 1 } };
  const result = optimizeBase({ base: { ...shared, facilities: full243 }, roster, loginInterval: 12, factoryProducts: products243 });
  for (const shift of result.shifts) for (const name of placed(shift.assignments)) assert(name in roster, `${name} is not owned`);
  for (const room of result.explanations) for (const op of room.operators) {
    const expected = activeBaseSkills(operators.find(o => o.name === op.name)!, full243.find(f => f.id === room.room)!.label, roster[op.name].eliteLevel, slots, roster[op.name].level).map(s => s.name);
    assert.deepEqual(op.skills.map(s => s.name), expected.map(n => n?.split('Replaces')[0].trim()));
    assert(!op.skills.some(s => s.name === 'Boxing Guidance Video'));
  }
});

function assertRotation(result: OptimizerResult, interval: number, beds: number) {
  const staggered = result.shape === 'staggered';
  const steps = staggered ? 4 : 2;
  assert(result.simulation.periodic);
  assert.deepEqual(result.simulation.warnings, []);
  assert.equal(result.simulation.events.filter(e => e.kind === 'exhausted').length, 0);
  assert.equal(result.stepHours % interval, 0);
  assert.equal(result.workHours, result.stepHours * (staggered ? 2 : 1));
  assert(result.workHours <= 24);
  assert.equal(result.shifts.length, steps);
  assert.deepEqual(result.schedule.map(s => s.hour), Array.from({ length: steps }, (_, i) => i * result.stepHours));
  assert.equal(result.simulation.cycleHours, steps * result.stepHours);
  assert(result.score > 0);
  const { lmd, exp, goldMade } = result.simulation.perDay;
  near(result.score, lmd * DEFAULT_WEIGHTS.lmd + exp * DEFAULT_WEIGHTS.exp + goldMade * DEFAULT_WEIGHTS.goldMade);

  // Nobody is in two rooms at once, and the two crews share nobody.
  for (const { assignments } of result.shifts) {
    const names = placed(assignments);
    assert.equal(new Set(names).size, names.length);
    const resting = Object.entries(assignments).filter(([room]) => room.startsWith('dormitory'));
    assert(placed(Object.fromEntries(resting)).length <= beds);
  }
  const [a, b] = result.crews.map(c => new Set(placed(c)));
  assert(![...a].some(n => b.has(n)));
  if (!staggered) assert(a.size <= beds && b.size <= beds);
}

for (const interval of [12, 24]) {
  test(`a whole-account rotation at ${interval} h logins repeats, never exhausts a worker, and changes staff only at logins`, { skip: !fullRosterEnabled }, () => {
    const result = fullRun(interval);
    assertRotation(result, interval, 20);
    // Either shape can win at 12 h. At 24 h a staggered crew would work 48 h.
    if (interval === 24) assert.equal(result.shape, 'alternate');
  });
}

// Two three-seat factories and one five-bed dorm. The sixth worker adds
// enough production to clear the optimizer's 0.1% tie margin at 12 h.
for (const [interval, shape, working, resting] of [[12, 'staggered', 6, 3], [24, 'alternate', 5, 5]] as const) {
  test(`${shape} crews at ${interval} h logins keep ${working} factory workers on duty with five dorm beds`, () => {
    const facilities = full243.filter(f => ['prod2', 'prod3', 'prod5', 'controlCenter', 'dormitory1'].includes(f.id));
    const names = ['Beagle', 'Beanstalk', 'Cardigan', 'Cement', 'Chestnut', 'Cuora', 'Haze', 'Jessica', 'Meteor', 'Noir Corne', 'Quartz', 'Vanilla'];
    const roster = Object.fromEntries(names.map(name => [name, { eliteLevel: 'Base' as const, level: 1 }]));
    const result = optimizeBase({ base: { ...shared, facilities }, roster, loginInterval: interval,
      factoryProducts: { prod2: 'Precious Metals', prod5: 'Precious Metals' } });
    assert.equal(result.shape, shape);
    assertRotation(result, interval, 5);
    // Include the wraparound from the last shift to the first.
    const onDuty = result.shifts.map(({ assignments: { prod2, prod5 } }) => placed({ prod2, prod5 }));
    for (const [i, shift] of result.shifts.entries()) {
      assert.equal(onDuty[i].length, working);
      const offDuty = placed({ dormitory1: shift.assignments.dormitory1 });
      assert.equal(offDuty.length, resting);
      assert.deepEqual(new Set(offDuty), new Set(onDuty.at(i - 1)!.filter(name => !onDuty[i].includes(name))));
    }
  });
}

test('every working operator is explained, and the explanation is the snapshot output lost without them', () => {
  const result = optimizeBase({ base: { ...shared, facilities: full243 }, roster: account.base.operatorProgress as Record<string, OwnedOperator>, loginInterval: 12, factoryProducts: products243 });
  const base = { ...shared, facilities: full243 };
  const value = (assignments: typeof result.crews[0]) => {
    const r = calculateBase({ ...base, assignments, factoryProducts: products243, loginInterval: 12, swapPolicy: 'onLogin' });
    return r.dailyGoldWorthGreen + r.dailyExpGreen * DEFAULT_WEIGHTS.exp + r.dailyGoldMadeGreen * DEFAULT_WEIGHTS.goldMade;
  };
  const crew = result.crews[0];
  const explained = result.explanations.filter(e => e.crew === 0);
  assert.deepEqual(explained.flatMap(e => e.operators.map(o => o.name)).sort(), placed(crew).sort());
  const op = explained[0].operators[0];
  const without = Object.fromEntries(Object.entries(crew).map(([room, s]) => [room, s.map(x => x?.operatorName === op.name ? null : x)]));
  near(op.marginal, value(crew) - value(without), 1e-6);
});

test('longer logins never beat shorter ones on the same roster', { skip: !fullRosterEnabled }, () => {
  assert(fullRun(24).score <= fullRun(12).score + 1e-6);
});
