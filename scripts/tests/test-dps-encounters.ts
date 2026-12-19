import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
function build(id: string, skill = 3, options?: Partial<Build>) {
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
}
const phase = { name: 'target', def: target.def, res: target.res };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);

function run(b: Build, duration = 150, options: Partial<Parameters<typeof simulateEnemyHp>[0]> = {}) {
  const data = simulateEnemyHp({ build: b, target, maxHp: 1e8, activation: 0, duration, ...options })!;
  const model = fullFightDamageTimeline(b, data.phases, data)!;
  const steps = timelineSteps(model, data.casts, duration)!;
  const shots = data.points.flatMap(({ time, hp }, i, all) => i && hp < all[i - 1].hp
    ? [{ time, damage: all[i - 1].hp - hp }] : []);
  const at = (time: number) => damageAtTime(model, time, data.casts, steps);
  return { data, model, steps, shots, at };
}

test('Morph Slash and both independent loops use the five, five and ten native hit cues', () => {
  const b = build('catap2', 1, { mercenaryCharges: 5 });
  const { data, shots, at } = run(b, 12);
  near(data.casts[0].end, 12);
  assert.deepEqual(shots.map(s => Math.round(30 * s.time)),
    [54,119,171,201,264,316,346].flatMap(f => [f,f + 2,f + 4,f + 6,f + 8]));
  near(at(1.9).dps, 2 * (574 - 400 + 574 * .35 * .8));
  near(at(2.4).dps, 1673.6);
  near(at(3.1).dps, 0);
  near(damagePerActivation(b, target, calculate(b, target))!, 7 * 1673.6);
  const upgraded = build('catap2', 1, { stage: 3, potential: 5, mercenaryCharges: 5 });
  const buffed = run(upgraded, 14);
  near(buffed.data.casts[0].end, 14);
  const atk = calculate(upgraded, target).base * 1.2;
  near(buffed.shots[0].damage, atk - 400 + atk * .35 * .8);
  for (const elite of [0, 1, 2]) {
    const early = build('catap2', 1, { elite, rank: 1, mercenaryCharges: 5 });
    near(damageTimeline(early, target)!.skill!.duration, 4 * (1 + 5 * (.2 + elite / 10)));
  }
});

test('charged repeats pay SP for every stored charge and keep the final charging hit', () => {
  const b = build('catap2', 1, { mercenaryCharges: 2 });
  const { data, model, shots } = run(b, 46, { repeat: true });
  assert.deepEqual(data.casts, damageCasts(model, 0, 46, true));
  near(data.casts[0].start, 4 * 38 / 30);
  near(data.casts[1].start - data.casts[0].end, 4 * 38 / 30);
  near(shots[3].time, data.casts[0].start);
  near(shots[4].time, data.casts[0].start + 1.8);
});

test('Clementia burst permanently lowers DEF, launches a shell, keeps firing and respects recovery', () => {
  const b = build('clemnt');
  const { model, shots, at } = run(b, 21);
  for (const start of [0, 5]) {
    const first = damageAtTime(model, start, start);
    assert.ok(first.skillActive);
    assert.equal(first.progress?.ammo, 10);
    near(first.dps, 0);
  }
  const strike = 1030 * 2.35 * (.75 + .25 * 1.35) - 400;
  near(shots[0].damage, strike);
  near(shots[4].time, 6);
  near(shots[4].damage, strike + 5000);
  const pulse = 1030 * 3 * (.5 + .5 * 1.35) - 280 + 1030 * 2.5;
  near(at(7).dps, pulse);
  near(at(7.2).dps, pulse + 1030 * 2.35 * (.5 + .5 * 1.35) - 280);
  near(at(8).dps, at(7.2).dps);
  assert.equal(at(17.9).progress?.ammo, 9);
  assert.equal(at(18).progress?.ammo, 8);
  near(at(19).dps, pulse + 120);
});

test('same-tile marks merge, wait at most one second and spend ammo only on launch', () => {
  const same = run(build('clemnt', 3, { externalBurst: 1 }), 12);
  assert.equal(same.at(4).progress?.ammo, 9);
  assert.equal(same.at(4.5).progress?.ammo, 8);
  assert.equal(same.at(7.9).progress?.ammo, 8);
  assert.equal(same.at(8).progress?.ammo, 7);
  const coalesced = run(build('clemnt', 3, { externalBurst: 6 }), 8);
  assert.equal(coalesced.at(6.1).progress?.ammo, 9);
  const adjacent = run(build('clemnt', 3, { externalBurst: 6, burstLocation: 1 }), 9);
  const distant = run(build('clemnt', 3, { externalBurst: 6, burstLocation: 2 }), 9);
  assert.equal(adjacent.at(6).progress?.ammo, 9);
  assert.equal(adjacent.at(6.1).progress?.ammo, 8);
  assert.equal(distant.at(6.1).progress?.ammo, 8);
  near(adjacent.at(7.1).dps, 2 * distant.at(7.1).dps);
});

test('depletion ends S3, launched shells land after the cast and subsequent casts retain DEF loss', () => {
  const b = build('clemnt');
  const { model, data, at } = run(b, 300, { repeat: true });
  assert.deepEqual(data.casts, damageCasts(model, 0, 300, true));
  const [first, second] = data.casts;
  near(second.start - first.end, 42);
  assert.equal(at(first.end).skillActive, false);
  assert.ok(at(first.end + 2.99).packetDamage! > 0);
  assert.equal(at(first.end + 3.99).packetDamage, 0);
  assert.equal(at(second.start).progress?.ammo, 10);
  near(at(second.start + 1.21).dps, 1030 * 2.35 * 1.175);
});

test('DEF transitions and interrupted shots determine which shells actually launch', () => {
  const b = build('clemnt');
  const { model, data, steps, shots, at } = run(b, 150, { fight: [
    { ...phase, ends: { duration: 5 } }, { ...phase, invulnerable: true, ends: { duration: 3 } },
    { ...phase, def: 2400, ends: { duration: 5 } }, phase,
  ] });
  assert.deepEqual(data.casts, damageCasts(model, 0, 150));
  assert.equal(at(10).progress?.ammo, 10);
  assert.equal(at(14).progress?.ammo, 9);
  for (const step of steps.filter(s => s.packetDamage)) near(shots.find(s => s.time === step.time)!.damage, step.packetDamage!);
});

test('all ranks match isolated activation totals and grouped shots never multiply primary HP damage', () => {
  for (let rank = 1; rank <= 10; rank++) for (const id of ['clemnt', 'catap2']) {
    const b = build(id, id === 'clemnt' ? 3 : 1, { rank, mercenaryCharges: 4, externalBurst: 4, burstLocation: 1 });
    const { steps, shots } = run(b);
    const total = damagePerActivation(b, target, calculate(b, target))!;
    near(steps.reduce((sum, step) => sum + (step.packetDamage ?? 0), 0), total);
    const many = { ...b, targetCount: 5 };
    const active = calculate(many, target);
    near(damagePerActivation(many, target, active)!, total * active.targetCount);
    assert.deepEqual(shots, run(many).shots);
  }
});

test('a timed cast progresses through the zero-HP revival of FrostNova, Winter’s Scar', () => {
  const b = build('clemnt', 3, { externalBurst: 2, burstLocation: 1, targetCount: 4 });
  const frost = { ...phase, def: 380, res: 50 };
  const { data, shots, at } = run(b, 120, { activation: 2, manual: 4, maxHp: 30000, repeat: true,
    target: { ...target, def: 380, res: 50 }, fight: [
      { ...frost, ends: { hpRatio: 0 } },
      { ...frost, invulnerable: true, ends: { duration: 10 } },
      { ...frost, restore: 1, invulnerable: true, ends: { duration: 20 } },
      frost,
    ] });
  near(data.casts[0].start, 12);
  assert.ok(at(13).invulnerable && at(13).skillActive);
  assert.ok(shots.every(s => s.time <= 4 || s.time >= 34));
  assert.ok(data.defeatedAt! > 34 && data.defeatedAt! < 120);
});
