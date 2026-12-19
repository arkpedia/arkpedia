import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { buildConditions, buildTargetLimit, calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { chartControls } from '../../lib/dps/controls';
import { damagePerActivation, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const operators = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
function build(key: string, rank?: number, targetCount = 1) {
  const [id, slot] = key.split(':');
  const p = operators.find(x => x.id === id)!;
  return { ...createBuild(p, 1), stage: 0, skill: Number(slot), rank: rank ?? 10, targetCount };
}
function near(actual: number | null, expected: number, label = '') {
  assert.ok(actual !== null && Math.abs(expected - actual) < 1e-6, label + ' ' + actual + ' != ' + expected);
}

test('Stainless S2 hits each blocked enemy, capped at two', () => {
  const b = build('ironmn:2');
  assert.equal(buildTargetLimit(b).hit, 2);
  const single = calculate(b, initialTarget);
  const group = calculate({ ...b, targetCount: 3 }, initialTarget);
  near(single.damage, single.base * 1.6 - 400);
  near(group.damage, 2 * single.damage);
});

test('Pallas receives the strongest eligible Vigor and applies her trait before DEF', () => {
  const b = build('pallas:3');
  const result = calculate(b, initialTarget);
  near(result.damage, result.base * 2.5 * 1.2 - 400);
  near(calculate({ ...b, meleeAhead: true }, initialTarget).atk, result.base * 2.25);
  near(calculate({ ...b, belowVigor: true, damageCondition: true }, initialTarget).damage, result.base * 2 - 400);
  const whislash = calculate(build('sophia:2'), initialTarget);
  near(whislash.interval, Math.round(30 * 1.05 / 1.12) / 30);
  near(whislash.damage, whislash.base * 1.6 - 400);
});

test('Soloblades use HP at the attack, including strict thresholds and activation costs', () => {
  const b = build('zuole:1');
  for (const [strikeHp, hits] of [[80, 1], [79, 2], [50, 2], [49, 3]]) {
    const result = calculate({ ...b, strikeHp }, initialTarget);
    near(result.damage, hits * (result.base * 2 - 400));
  }
  near(calculate(build('utage:2'), initialTarget).interval, .7);
  near(calculate({ ...build('utage:2'), strikeHp: 5 }, initialTarget).interval, .6);
  near(calculate({ ...build('utage:2'), strikeHp: 100 }, initialTarget).interval, 1.2);
});

test('target count drives Broca and Leonhardt bonuses with a stack cap', () => {
  const broca = calculate(build('broca:1', 10, 2), initialTarget);
  near(broca.atk, broca.base * 1.92);
  const leon = calculate(build('lionhd:1', 10, 10), initialTarget);
  near(leon.atk, leon.base * 2.2);
});

test('conditional bonuses distinguish pre-DEF multipliers, penetration and final damage', () => {
  const erato = calculate({ ...build('erato:2'), damageCondition: true }, initialTarget);
  near(erato.damage, erato.atk - 200);
  const meteor = calculate({ ...build('shotst:1'), damageCondition: true }, initialTarget);
  near(meteor.damage, meteor.atk * 1.8 * 1.35 - 400);
  const b = build('sesa:2');
  near(calculate({ ...b, damageCondition: true }, initialTarget).damage, calculate(b, initialTarget).damage * 1.14);
  const absinthe = calculate({ ...build('absin:2'), damageCondition: true }, initialTarget);
  near(absinthe.damage, 4 * absinthe.base * .9 * .8 * 1.24);
});

test('stacked Arts per second stays separate from Puzzle’s physical strike and Delphine’s ordinary cast', () => {
  for (const [rank, scale] of [[1, .06], [7, .12], [10, .15]]) {
    const b = build('puzzle:2', rank);
    const result = calculate(b, initialTarget);
    near(result.components.Physical, result.atk - 400);
    near(result.components.Arts / result.interval!, result.atk * 10 * scale * .8);
    near(calculate({ ...b, dotStacks: 0 }, initialTarget).components.Arts, 0);
  }
  const b = build('delphn:2');
  const full = calculate(b, initialTarget);
  near(full.dps, full.atk * .8 * (1 / 3 + 4 * .06));
  near(calculate({ ...b, dotStacks: 1, damageCondition: true }, initialTarget).dps, full.atk * .8 * (1 / 3 + .06) * 1.18);
});

test('Hoederer counts engaged targets, Pramanix counts snow and Indigo cannot hit Bound targets directly', () => {
  const hoederer = calculate(build('hodrer:3', 10, 2), initialTarget);
  near(hoederer.components.True / hoederer.interval!, 400);
  const snow = calculate({ ...build('sbell2:2'), damageCondition: true }, initialTarget);
  near(snow.dps, (3.8 / 2 + .2) * snow.atk * .8);
  const bound = calculate({ ...build('indigo:2'), damageCondition: true }, initialTarget);
  assert.equal(bound.damageUnit, 'tick');
  near(bound.interval, .5);
  near(bound.damage, bound.base * .2 * .8);
  const group = { ...build('indigo:2'), damageCondition: true, targetCount: 3 };
  near(calculate(group, initialTarget).damage, 3 * bound.damage);
  assert.equal(buildConditions(group).length, 1);
  assert.equal(buildConditions({ ...group, damageCondition: false }).length, 0);
});

test('hunter reloads insert a full fixed delay and count extra rounds only from empty', () => {
  const ray = build('ray:3');
  for (const stage of [0, 1]) {
    const loaded = calculate({ ...ray, stage }, initialTarget);
    const empty = calculate({ ...ray, stage, contacts: 8 }, initialTarget);
    assert.equal(empty.timing!.first - loaded.timing!.first, 12 * (8 - stage));
    assert.deepEqual(loaded.timing!.releases, [9,57,105,153,201,249,297,345,405,stage ? 453 : 465]);
    const shots = Array.from({ length: 10 }, (_, i) =>
      calculate({ ...ray, stage, talentStacks: Math.min(3, i + 1) }, initialTarget).damage);
    near(damagePerActivation({ ...ray, stage }, initialTarget, loaded), shots.reduce((a, b) => a + b));
    const permanent = calculate({ ...build('ray:2'), stage }, initialTarget);
    near(permanent.interval, 1.6 + 1.6 / (1 + stage));
    const cold = { ...build('coldst:2'), stage };
    const result = calculate(cold, initialTarget);
    const increased = calculate({ ...cold, moduleTalentActive: true }, initialTarget);
    const short = calculate({ ...build('coldst:1'), stage }, initialTarget);
    near(short.timing!.packets!.at(-1)!, short.damage);
    const depleted = calculate({ ...cold, contacts: 8 }, initialTarget);
    near(depleted.timing!.packets![0], increased.damage);
    const reloaded = stage ? 5 : 7;
    near(damagePerActivation(cold, initialTarget, result),
      result.damage * (result.timing!.count - reloaded) + increased.damage * reloaded);
  }
});

test('stored charges add one opening burst, never duplicating the field or bound damage', () => {
  for (const id of ['indigo','hamoni','delphn']) for (const stage of [0,1]) for (const slot of [1,2]) {
    const b = { ...build(id + ':' + slot), stage };
    const single = calculate(b, initialTarget);
    const contacts = stage && id !== 'delphn' ? 4 : 3;
    const full = calculate({ ...b, contacts }, initialTarget);
    const extra = contacts * single.atk * .8 * (slot === 1 ? .5 : 1);
    if (id === 'indigo') {
      // Each stored projectile can Bind, changing subsequent targeting.
      // Check the opening strike independently of the rest of the cast.
      const start = simulateEnemyHp({ build: { ...b, contacts }, target: initialTarget, activation: 0, duration: .1, maxHp: 1e6 })!;
      near(1e6 - start.points.at(-1)!.hp, single.damage + extra);
    } else {
      near(damagePerActivation(b, initialTarget, full)! - damagePerActivation(b, initialTarget, single)!, extra);
    }
  }
  const bound = { ...build('indigo:2'), damageCondition: true };
  near(calculate({ ...bound, contacts: 3 }, initialTarget).damage, calculate(bound, initialTarget).damage);
});

test('Astgenne fires one chain per initial target and CHA-Y removes attenuation', () => {
  for (const stage of [0, 1]) for (const slot of [1, 2]) {
    const b = { ...build('halo:' + slot), stage };
    const one = calculate(b, initialTarget);
    const group = calculate({ ...b, targetCount: 4 }, initialTarget);
    near(group.primaryDamage, one.damage * (stage ? 2 : 1.85));
    near(group.damage, one.damage * (stage ? 8 : 2 * (1 + .85 + .85 ** 2 + .85 ** 3)));
  }
});

test('drone totals build lock, apply Overload and preserve an explicitly fresh target', () => {
  const b = build('rockr:2');
  const skill = calculate(b, initialTarget);
  const early = Array.from({ length: 28 }, (_, i) => 1 + Math.min(1.1, .2 + .15 * i));
  near(damagePerActivation(b, initialTarget, skill),
    skill.atk * .8 * (early.reduce((a, b) => a + b) + 27 * 1.5 * 3.2));
  const fresh = calculate({ ...b, contacts: 1 }, initialTarget);
  near(damagePerActivation(b, initialTarget, fresh), skill.atk * .8 * 1.2 * (28 + 27 * 1.5));
  const faster = calculate(build('tmslot:2'), initialTarget);
  assert.equal(faster.timing!.count, 40);
  near(faster.timing!.packets!.at(-1)!, 2 * faster.base * 1.58 * 1.1 * .8);
  const drone = calculate({ ...build('malist:2'), contacts: 2 }, initialTarget);
  near(drone.damage, 2 * 2 * drone.atk * .8 * (1.125 + .35));
});

test('execution thresholds are strict and rate calculations exclude event damage', () => {
  for (const key of ['logos:1','makoto:2']) {
    const b = build(key);
    const base = calculate(b, initialTarget);
    const max = key === 'logos:1' ? 2283 : 4158;
    const immune = calculate({ ...b, enemyCurrentHp: max }, initialTarget);
    const kill = calculate({ ...b, enemyCurrentHp: max - 1 }, initialTarget);
    near(kill.damage, base.damage);
    assert.equal(immune.effects.length, base.effects.length);
    if (key === 'logos:1') {
      near(kill.effects.at(-2)!.amount, max - 1);
      near(kill.effects.at(-1)!.amount, .9 * (max - 1 + 150 + .4 * (1522 * .6 + 150)));
    } else {
      near(kill.effects.at(-1)!.amount, .35 * (max - 1));
      near(calculate({ ...b, enemyCurrentHp: max - 1, position: 1 }, initialTarget).effects.at(-1)!.amount, max - 1);
    }
  }
});

test('Entelechia transfers a single mitigated amount per strike and caps at inherited HP', () => {
  const b = build('etlchi:3');
  const target = { ...initialTarget, def: 5000 };
  const r = calculate({ ...b, enemyCurrentHp: 100000 }, target);
  near(r.effects.at(-1)!.amount, r.atk * .35 * 30);
  near(damagePerActivation(b, target, r), r.atk * .4 * 30 + 19 * 200 * .8);
  const small = calculate({ ...b, enemyCurrentHp: 10000 }, target);
  near(small.effects.at(-1)!.amount, 6000);
});

test('Typhon resolves early arrows individually, Narantuya gains after each impact and Leizi counts selected lightning', () => {
  const rain = calculate({ ...build('typhon:2'), stage: 3, alternateModule: true }, initialTarget);
  near(rain.timing!.packets![0], 2 * 2.2 * rain.atk - 400 * (.9 + .8));
  const loop = calculate(build('narant:2'), initialTarget);
  near(loop.timing!.packets![0], 765 * 2.5 - 400 + (765 + 25) * 2 - 380);
  near(loop.timing!.packets!.at(-1)!, 1015 * 4.5 - 400);
  const leizi = { ...build('leizi2:2'), contacts: 24 };
  const charged = calculate(leizi, initialTarget);
  near(charged.atk, 390 * 3 * 1.07);
  near(charged.timing!.packets![0], charged.atk * 1.5 - 400);
  // Every tile must have struck at least once by tick 15.
  near(charged.timing!.packets!.at(-1)!, 390 * 5.5 * 1.07 * 1.5 - 400);
  const one = calculate({ ...leizi, contacts: 0 }, initialTarget);
  near(one.timing!.packets![1], (390 * (3 + .1 / 15) * 1.07 * 1.5) - 400);
  const returned = calculate({ ...build('ray:2'), contacts: 6 }, initialTarget);
  assert.equal(returned.recoveryEffects.find(e => e.kind === 'ammo')?.amount, 6);
  near(charged.effects[0].amount, 390 * 3 * 1.07 * .8);
});

test('Auto keeps the activation total when toggling accompanying damage', () => {
  for (const key of ['cammou:2', 'kjera:2', 'malist:1', 'hamoni:2', 'indigo:2', 'delphn:1', 'brigid:1']) {
    const b = build(key);
    const variant = key.startsWith('kjera') ? { actors: 2 }
      : ['cammou:2', 'malist:1'].includes(key) ? { actors: 1 } : { contacts: 1 };
    for (const current of [b, { ...b, ...variant }])
      assert.equal(chartControls([current], initialTarget).defaultMetric, 'totalSkillDamage', key);
  }
});

test('E0 Logos transfers only remaining HP before Lexical Evolution unlocks', () => {
  const skill = { ...build('logos:1', 4), elite: 0, enemyCurrentHp: 20 };
  const result = calculate(skill, initialTarget);
  assert.deepEqual(result.effects.map(row => [row.type, row.amount]), [['True', 20], ['Arts', 16]]);
  const alone = calculate({ ...skill, position: 1 }, initialTarget);
  assert.deepEqual(alone.effects.map(row => [row.type, row.amount]), [['True', 20]]);
});
