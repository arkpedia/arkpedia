import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const build = (id: string, skill: number, settings?: Partial<Build>) =>
  normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), stage: 0, skill, ...settings });
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);
}

test('all ten Liberator skill traces stay idle until cast and match a fully charged activation', () => {
  let total = 0;
  for (const p of profiles.filter(p => p.subclass === 'Liberator')) for (const skill of p.skills) {
    for (const stage of [0, 3]) {
      const b = build(p.id, skill.slot, { stage, potential: 6 });
      const result = calculate(b, target);
      const m = damageTimeline(b, target)!;
      assert.equal(m.attackDps, 0);
      assert.equal(damageAtTime(m, 0, 40).progress?.chargeTime, stage ? 20 : 0);
      assert.equal(damageAtTime(m, 8.9, 40).progress?.chargeTime, stage ? 28 : 8);
      assert.equal(damageAtTime(m, 40, 40).progress?.chargeTime, 40);
      const sim = simulateEnemyHp({ build: b, target, activation: 40, duration: 40 + m.skill!.duration, maxHp: 1e6 })!;
      assert.ok(sim.points.every(p => p.time >= 40 || p.hp === 1e6));
      near(1e6 - sim.points.at(-1)!.hp, damagePerActivation(b, target, result)!);
    }
    total++;
  }
  assert.equal(total, 10);
});

test('Młynar captures charge at activation, prices each strike before DEF and retires only the trait bonus on kills', () => {
  const b = build('mlynar', 3, { contacts: 3, targetCount: 3 });
  const m = damageTimeline(b, target)!;
  const atk = 385 * (1 + 2 * .5 - .3);
  const packet = atk * 1.1 * 1.8 - 400 + atk * .12;
  near(damageAtTime(m, 27, 10.9).dps, 3 * packet / 1.2);
  const sim = simulateEnemyHp({ build: b, target, maxHp: 1e6, activation: 10.9, duration: 12 })!;
  near(1e6 - sim.points.at(-1)!.hp, packet);
  const floor = damageTimeline({ ...b, contacts: 40 }, target)!;
  near(damageAtTime(floor, 10, 5).dps, 3 * (385 * 1.1 * 1.8 - 400 + 385 * .12) / 1.2);
});

test('Młynar S2 only preserves charge across casts with the selected kill, LIB-X is deployment only', () => {
  for (const contacts of [0, 1]) {
    const m = damageTimeline(build('mlynar', 2, { contacts, stage: 3 }), target)!;
    const casts = damageCasts(m, 0, 90, true);
    assert.deepEqual(casts.map(c => c.start), [15, 60]);
    assert.equal(damageAtTime(m, 15, casts).progress?.chargeTime, 35);
    assert.equal(damageAtTime(m, 35, casts).progress?.chargeTime, contacts ? 35 : 0);
    assert.equal(damageAtTime(m, 60, casts).progress?.chargeTime, contacts ? 40 : 25);
  }
});

test('Tequila S2 charges SP separately from ATK and Windscoot adds a strike at 40 seconds', () => {
  const m = damageTimeline(build('takila', 2, { activationIndex: 1 }), target)!;
  const casts = damageCasts(m, 0, 110, true);
  assert.deepEqual(casts.map(c => c.start), [28, 98]);
  near(damageAtTime(m, 28, casts).dps, (352 * 2.4 * 2.3 - 400) / 1.2);
  assert.equal(damageAtTime(m, 98, casts).progress?.chargeTime, 40);
  const w = damageTimeline(build('wscoot', 2), target)!;
  near(damageAtTime(w, 42, 39.9).dps, (320 * 2.95 * 2 - 400) / 1.2);
  near(damageAtTime(w, 42, 40).dps, (320 * 3 * 2 - 400 + 320 * 3 * .4 * .05) / 1.2);
});

test('Leizi S1 carries stored SP, retains trait while a charge remains and resets on the final cast', () => {
  const m = damageTimeline(build('leizi2', 1), target)!;
  const casts = damageCasts(m, 0, 10, true);
  assert.deepEqual(casts.map(c => c.start), [0, 5.5]);
  const stored = damageCasts(m, 16, 20, true);
  assert.deepEqual(stored.map(c => c.start), [16, 16 + 16 / 30, 16 + 32 / 30]);
  assert.equal(damageAtTime(m, 17, stored).progress?.chargeTime, 16);
  assert.equal(damageAtTime(m, 17.6, stored).progress?.chargeTime, 0);
});

test('Leizi S2 uses elapsed lightning ticks, charging the +10% on base ATK even at partial trait charge', () => {
  const b = build('leizi2', 2, { contacts: 2, position: 1 });
  const base = 390 * 1.07;
  const sim = simulateEnemyHp({ build: b, target, activation: 10, duration: 11.25, maxHp: 1e6 })!;
  const opening = base * 1.5 * 1.5 - 400;
  const strike = base * 1.5 * .8 / 15;
  const second = base * (1.5 + .1 * 3 / 15) * 1.5 - 400;
  near(1e6 - sim.points.at(-1)!.hp, opening + strike + second);
});

test('Ela bullets weight DEF per outcome and Blaze spends only the initial magazine without an external burst', () => {
  const defense = { ...target, def: 1500 };
  const ela = calculate(build('ela', 3), defense);
  near(ela.damage, .7 * ela.atk * .05 + .3 * (ela.atk * 1.5 - 1500));
  assert.equal(ela.timing?.count, 40);
  const blaze = calculate(build('blaze2', 3), { ...target, burst: 'Burn' });
  assert.equal(blaze.timing?.count, 25);
  near(blaze.damage, blaze.atk * 1.6);
  assert.equal(calculate(build('clemnt', 3), target).timing, null);
});
