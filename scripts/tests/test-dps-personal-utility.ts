import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile, type Target } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const slots = { aurora: 1, brownb: 1, blitz: 1, mantic: 1, slbell: 2, sophia: 1 };
type Id = keyof typeof slots;
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);

function sample(id: Id, settings: Partial<Build> = {}, overrides: Partial<Target> = {}, activation = 0, repeat = false) {
  const target = { ...initialTarget, def: 0, res: 0, ...overrides };
  const character = roster.find(p => p.id === id)!;
  const build = normalize({ ...createBuild(character, 1), skill: slots[id], stage: 0, rank: 10, ...settings });
  const result = calculate(build, target);
  const model = damageTimeline(build, target)!;
  const duration = 200;
  const casts = damageCasts(model, activation, duration, repeat);
  const steps = timelineSteps(model, casts, duration);
  const at = (time: number) => damageAtTime(model, time, casts, steps);
  const hp = (end: number) => 1e6 - simulateEnemyHp({ build, target, activation, duration: end, maxHp: 1e6, repeat })!.points.at(-1)!.hp;
  return { build, target, result, base: result.base, model, casts, at, hp };
}

test('Aurora rests through half SP, loses block during Stun and uses HES-X recovery while unblocked', () => {
  const normal = sample('aurora', {}, {}, 0, true);
  assert.deepEqual(normal.casts.map(c => c.start), [10, 65, 120, 175]);
  near(normal.at(0).dps, 0);
  near(normal.at(1 / 30).dps, normal.base / 1.6);
  near(normal.hp(1.6), 0);
  near(normal.hp(49 / 30), normal.base);
  near(normal.at(40).dps, 0);
  near(normal.at(55).dps, 0);
  near(normal.at(55 + 1 / 30).dps, normal.base / 1.6);
  near(normal.hp(56.6), normal.hp(40));
  near(normal.hp(56.64), normal.hp(40) + normal.base);
  const unblocked = sample('aurora', { noBlock: true }, {}, 0, true);
  assert.deepEqual(unblocked.casts, []);
  near(unblocked.hp(120), 0);
  assert.equal(unblocked.at(120).retreated, false);
  const free = sample('aurora', { stage: 1, noBlock: true }, {}, 0, true);
  assert.deepEqual(free.casts.map(c => c.start), [50, 180]);
  near(free.at(130).dps, 0);
  near(free.at(130.05).dps, free.base / 1.6);
  const hes = sample('aurora', { stage: 3 }, {}, 0, true);
  assert.deepEqual(hes.casts.map(c => c.start), [10, 64, 118, 172]);
  near(hes.at(54.04).dps, hes.base / 1.6);
  const early = sample('aurora', { elite: 0 }, {}, 0, true);
  near(early.at(0).dps, early.base / 1.6);
  near(early.at(47).dps, 0);
  near(early.at(51).dps, early.base / 1.6);
});

test('Beehunter starts at one stack on the first strike and uses FGT-Y only with the health condition', () => {
  const regular = sample('brownb');
  assert.deepEqual(regular.casts, []);
  near(regular.result.damage, regular.base * 1.05);
  near(regular.hp(23 / 30), regular.base * 1.05);
  near(regular.hp(6 * 23 / 30), regular.base * (6 + .05 * 20));
  const upgraded = sample('brownb', { stage: 3, potential: 5, moduleActive: true });
  near(upgraded.result.attackInterval, .7);
  near(upgraded.model.attackInterval, .7);
  near(upgraded.hp(.7), upgraded.base * 1.08);
  near(upgraded.at(4).dps, upgraded.base * 1.4 / .7);
  const full = sample('brownb', { elite: 1, damageCondition: true, potential: 5 });
  near(full.hp(.8), full.base * 1.2);
  const early = sample('brownb', { elite: 0 });
  near(early.hp(2.4), early.base * 3);
});

test('Blitz never deals a flash hit, preserves shot cadence and caps use at four even on immune targets', () => {
  const active = sample('blitz', {}, {}, 1, true);
  assert.deepEqual(active.casts.map(c => c.start), [1, 16, 31, 46]);
  near(active.hp(1), 0);
  near(active.hp(1.2), active.base * 1.6);
  near(active.hp(6), active.base * (4 * 1.6 + 1));
  near(active.at(5.5).dps, active.base / 1.2);
  const immune = sample('blitz', {}, { stunImmune: true }, 0, true);
  near(immune.result.damage, immune.base);
  near(immune.hp(6), immune.base * 5);
  assert.equal(immune.casts.length, 4);
  const upgraded = sample('blitz', { stage: 3, potential: 5, stunImmune: false }, { stunImmune: true });
  near(upgraded.hp(1.2), upgraded.base * 1.85);
  const early = sample('blitz', { elite: 1, rank: 7, potential: 5 }, {}, 0, true);
  assert.deepEqual(early.casts.map(c => c.start), [8, 26, 44, 62]);
  near(early.result.damage, early.base * 1.35);
  const noTalent = sample('blitz', { elite: 0 });
  near(noTalent.result.damage, noTalent.base);
});

test('Blitz needs a target for the flash, and Stun does not transfer to a revived enemy', () => {
  const { base, build, target } = sample('blitz');
  const phase = { def: 0, res: 0, name: 'enemy' };
  const initial = { ...phase, invulnerable: true, ends: { duration: 1 } };
  for (const activation of [0, 1]) {
    const run = simulateEnemyHp({ build, target, maxHp: 1e6, duration: 1.2, activation, fight: [initial, phase] })!;
    const full = fullFightDamageTimeline(build, run.phases, run)!;
    const first = activation ? base * 1.6 : base;
    near(1e6 - run.points.at(-1)!.hp, first);
    const tooltip = damageAtTime(full, 1.2, run.casts);
    near(tooltip.dps, first / 1.2);
    assert.equal(tooltip.skillActive, activation === 1);
  }
  const run = simulateEnemyHp({ build, target, maxHp: 700, duration: 2.4, activation: 0, fight: [
    { ...phase, ends: { hpRatio: 0 } }, { ...initial, ends: { duration: .5 } }, { ...phase, restore: 1 },
  ] })!;
  const full = fullFightDamageTimeline(build, run.phases, run)!;
  near(run.points.at(-1)!.hp, 700 - base);
  near(damageAtTime(full, 1, run.casts).dps, base * 1.6 / 1.2);
  near(damageAtTime(full, 2.4, run.casts).dps, base / 1.2);
  assert.equal(damageAtTime(full, 2.4, run.casts).skillActive, false);
});

test('Manticore opens from invisibility, remains revealed while hitting, and regains it after a missed attack', () => {
  const { base, at, hp, build, target } = sample('mantic', { stage: 3, potential: 5, targetCount: 4 });
  near(hp(3.5), base * 1.64);
  near(hp(10.5), base * 3.64);
  near(at(0).dps, 4 * base * 1.64 / 3.5);
  near(at(3.5).dps, 4 * base / 3.5);
  const phase = { def: 0, res: 0, name: 'test' };
  const run = simulateEnemyHp({ build, target, maxHp: 1e6, duration: 14, activation: 0, fight: [
    { ...phase, ends: { duration: 5 } },
    { ...phase, invulnerable: true, ends: { duration: 3 } },
    phase,
  ] })!;
  near(1e6 - run.points.at(-1)!.hp, base * (1.64 + 1.64 + 1));
  const full = fullFightDamageTimeline(build, run.phases, run)!;
  near(damageAtTime(full, 8.4, []).dps, 4 * base / 3.5);
  near(damageAtTime(full, 8.5, []).dps, 4 * base * 1.64 / 3.5);
  const early = sample('mantic', { elite: 1 });
  near(early.hp(3.5), early.base * 1.25);
  const noTalent = sample('mantic', { elite: 0 });
  near(noTalent.hp(3.5), noTalent.base);
});

test('Pramanix applies RES reduction before mitigation, then Fragile strictly below 40% on the primary', () => {
  const normal = sample('slbell', { targetCount: 6 }, { res: 50 }, 1);
  const { base, target, build, result } = normal;
  near(result.primaryDamage, base * .65);
  near(result.damage, base * .65 * 2);
  near(normal.hp(1.6), base * .65);
  near(normal.at(0).dps, base / 1.6);
  near(normal.at(26).dps, base / 1.6);
  const maxHp = result.primaryDamage * 5;
  const run = simulateEnemyHp({ build, target, maxHp, duration: 8, activation: 1 })!;
  const full = fullFightDamageTimeline(build, run.phases, run)!;
  near(damageAtTime(full, 5, run.casts).dps, result.damage / 1.6);
  near(damageAtTime(full, 6.5, run.casts).dps, result.primaryDamage * 2.3 / 1.6);
  const early = sample('slbell', { elite: 1, rank: 4, targetCount: 2, potential: 5, damageCondition: true }, { res: 100 });
  near(early.result.damage, early.base * .23 * 1.18);
  assert.equal(early.result.targetCount, 1);
});

test('Whislash receives half of the boosted talent at two Block, full at three, and retains the Instructor trait', () => {
  const regular = sample('sophia');
  near(regular.result.attackSpeed, 109);
  near(regular.result.damage, regular.base * 1.2);
  near(regular.hp(1), 0);
  near(regular.hp(32 / 30), regular.base * 1.2);
  near(regular.hp(61 / 30), regular.base * 2.4);
  const solo = sample('sophia', { damageCondition: true, stage: 3, potential: 5, extraBlock: true });
  near(solo.result.attackSpeed, 124);
  near(solo.result.damage, solo.base);
  near(solo.at(30).dps, solo.base * 30 / 29);
  const module = sample('sophia', { stage: 1 });
  near(module.result.damage, module.base * 1.3);
  const early = sample('sophia', { elite: 0, rank: 1 });
  near(early.result.attackSpeed, 102.1);
});

test('all six personal utility skills have finite Timeline, HP and snapshot outputs at all ranks and module stages', () => {
  for (const id of Object.keys(slots) as Id[]) for (const stage of [0, 1, 2, 3]) for (let rank = 1; rank <= 10; rank++) {
    const { build, target, result, hp, at } = sample(id, { stage, rank }, { def: 400, res: 20 }, 5, true);
    assert.ok(result.available && result.dps! > 0 && Number.isFinite(result.damage));
    assert.equal(damagePerActivation(build, target, result), null);
    assert.ok(hp(120) > 0);
    for (const time of [0, 5, 10, 30, 60, 100]) assert.ok(Number.isFinite(at(time).dps));
  }
});
