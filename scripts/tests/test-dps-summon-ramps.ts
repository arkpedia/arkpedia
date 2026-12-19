import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, selectedModule, summonStats, type Build, type Profile } from '../../lib/dps/calculator';
import { moduleCode } from '../../lib/dps/modules';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
function build(key: string, options: Partial<Build> = {}) {
  const [id, slot] = key.split(':');
  return normalize({ ...createBuild(roster.find(p => p.id === id)!, 1), skill: Number(slot), stage: 0, ...options });
}
function near(actual: number, expected: number, label = '') {
  assert.ok(Math.abs(actual - expected) < 1e-6, label + ' ' + actual + ' != ' + expected);
}
function loss(build: Build, duration: number, activation = 0) {
  const maxHp = 1e7;
  const hp = simulateEnemyHp({ build, target, duration, activation, maxHp })!;
  return maxHp - hp.points.at(-1)!.hp;
}

test('Mon3tr PHY-Y samples whole-second decay on the graph and fractional attack releases on enemy HP', () => {
  const b = build('kalts:3', { stage: 3, alternateModule: true });
  const m = damageTimeline(b, target)!;
  const casts = damageCasts(m, 0, 20);
  const trace = timelineSteps(m, casts, 20)!;
  const atk = (second: number) => 1402 * (1 + 2.6 * (1 - second / 20));
  for (let second = 0; second < 20; second++) {
    assert.ok(trace.some(s => s.time === second), 'missing step at ' + second);
    near(damageAtTime(m, second, casts, trace).dps, atk(second) * 30 / 50);
    near(damageAtTime(m, second + .99, casts, trace).dps, atk(second) * 30 / 50);
  }
  let total = 0;
  for (let tick = 0; tick < 600; tick += 50) total += atk(Math.floor(tick / 30));
  near(total, 41246.84);
  near(damagePerActivation(b, target, calculate(b, target))!, total);
  near(loss(b, 20), total);
  near(loss(b, 21.7), total + 1402 - 400);
});

test('timed summons and tactical attacks match their activation at every rank and available module path', () => {
  for (const key of ['deepcl:1', 'ling:1', 'ling:2', 'ling:3', 'mgllan:2', 'mgllan:3', 'otter:2',
    'radian:1', 'radian:2', 'radian:3', 'lasher:1', 'lasher:2', 'folivo:2', 'bstalk:2', 'blkngt:1',
    'blkngt:2', 'kalts:1', 'kalts:2', 'kalts:3', 'vigil:2', 'phatm2:2']) {
    for (const stage of [0, 3]) for (const alternateModule of [false, true]) for (let rank = 1; rank <= 10; rank++) {
      const b = build(key, { rank, stage, alternateModule, actors: 1, plotSummon: key === 'phatm2:2' });
      if (alternateModule && (!stage || !b.character.alternateModule)) continue;
      const active = calculate(b, target);
      const m = damageTimeline(b, target, active)!;
      assert.ok(m?.ramp?.summon, key);
      near(loss(b, m.skill?.duration ?? .5), damagePerActivation(b, target, active)!, [key, rank, stage].join('/'));
    }
  }
});

test('selected summons use their own level and module, and enemy HP takes one share of area damage', () => {
  const drone = build('mgllan:2', { alternateModule: true, stage: 3, actors: 1, targetCount: 4 });
  const token = drone.character.skills.find(skill => skill.slot === drone.skill)?.token;
  assert.ok(token);
  assert.equal(moduleCode(drone, selectedModule(drone)), 'SUM-Y');
  assert.deepEqual(summonStats(drone, token), { atk: 549, interval: 29 / 30 });
  const r = calculate(drone, target);
  near(r.sourceAtk, 509 + 40);
  near(r.primaryDamage, 2 * 549 * .8);
  near(r.damage, 4 * r.primaryDamage);
  near(loss(drone, 1, 5), r.primaryDamage);
  const ling = build('ling:2', { actors: 2, targetCount: 4 });
  const burst = calculate(ling, target);
  near(burst.damage, 3 * 2 * 406 * 4.5 * .8);
  near(loss(ling, .01), burst.damage / 2);
  const aura = build('ling:3', { actors: 1, targetCount: 3 });
  near(loss(aura, 31), 60 * 2 * calculate(aura, target).atk * .2 * .8);
  const low = build('deepcl:1', { level: 1, potential: 6, trust: 0 });
  near(loss(low, .1), 393 * 1.6 - 400);
  near(calculate(build('lasher:2', { stage: 3 }), target).interval!, 44 / 30);
});

test('passive, permanent and recalled summons keep distinct lifetimes', () => {
  for (const key of ['deepcl:2', 'mgllan:1']) {
    const b = build(key, { actors: 3 });
    const owner = calculate({ ...b, skill: 0 }, target);
    const model = damageTimeline(b, target)!;
    assert.ok(owner.dps);
    near(damageAtTime(model, 2, 0).dps, owner.dps);
    near(loss(b, owner.attackInterval * 3 + .01), owner.damage * 3);
    assert.equal(damagePerActivation(b, target, calculate(b, target)), null);
  }
  for (const key of ['otter:1', 'vigil:1']) {
    const b = build(key);
    const model = damageTimeline(b, target)!;
    assert.deepEqual(damageCasts(model, 2, 120, true), []);
    near(loss(b, 1.3), calculate(b, target).damage);
  }
  const scene = damageTimeline(build('folivo:2'), target)!;
  assert.equal(damageAtTime(scene, 22, 0).dps, 0);
  assert.ok(damageAtTime(scene, 26, 0).dps > 0);
  assert.equal(damageTimeline(build('folivo:1'), target)!.skill?.duration, Infinity);
  for (const key of ['otter:2', 'mgllan:2', 'mgllan:3']) {
    const b = build(key);
    const m = damageTimeline(b, target)!;
    assert.equal(damageCasts(m, 2, 120, true).length, 1);
    assert.ok(damageAtTime(m, 2, 2).dps > 0);
    assert.ok(damageAtTime(m, 30, 2).retreated);
    near(loss(b, 30, 2), loss(b, 45, 2));
  }
});
