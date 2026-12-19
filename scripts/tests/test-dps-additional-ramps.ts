import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
function sample(id: string, skill: number, options?: Partial<Build>) {
  const build = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
  const result = calculate(build, target);
  const model = damageTimeline(build, target);
  assert.ok(model?.ramp, id);
  const ramp = model.ramp;
  const shot = (stacks: number, active = true) => ramp.action({ stacks, active, hits: 0, elapsed: 0, time: 0 });
  return { build, result, model, ramp, shot };
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);
}

test('Beehunter gains one stack before each attack and carries it into Soaring Fists', () => {
  const { build, result, model } = sample('brownb', 2);
  const sim = simulateEnemyHp({ build, target, maxHp: 50000, activation: 1, duration: 1.2 })!;
  near(50000 - sim.points.at(-1)!.hp, result.base * (1.05 + 1.1) - 800);
  assert.equal(damageAtTime(model, 1.2, sim.casts).progress?.stacks, 2);
  assert.equal(damageAtTime(model, 4, sim.casts).progress?.stacks, 5);
  const e1 = sample('brownb', 0, { elite: 1, potential: 5 });
  near(e1.shot(0, false).damage, e1.result.base * 1.04 - 400);
  const gear = sample('brownb', 2, { stage: 3, potential: 5, damageCondition: true });
  assert.equal(gear.ramp.initial, 5);
  near(gear.shot(5).damage, gear.result.base * 1.4 - 400);
  near(gear.shot(5).damage, gear.result.damage);
});

test('Astesia and Astgenne gain ASPD on deployment timers across skill boundaries', () => {
  const { model, shot } = sample('astesi', 2);
  assert.equal(damageAtTime(model, 19.99, 10).progress?.stacks, 0);
  assert.equal(damageAtTime(model, 20, 10).progress?.stacks, 1);
  assert.equal(damageAtTime(model, 100, 10).progress?.stacks, 5);
  assert.equal(shot(5).period, 30);
  assert.equal(sample('astesi', 1, { stage: 3 }).shot(5).period, 28);
  const halo = sample('halo', 2, { stage: 3, talentStacks: 1 });
  assert.equal(damageAtTime(halo.model, 60, 5).progress?.stacks, 7);
  assert.equal(halo.shot(7).period, 54);
  assert.equal(sample('halo', 1, { elite: 1 }).shot(5, false).period, 60);
});

test('Bellone S1 prices each hit against current HP, falling back to the selection without an HP trace', () => {
  const { build, result, shot } = sample('demetr', 1, { stage: 3, potential: 5, talentHp: 60 });
  const expected = (result.base * 2.5 * 2 - 400 * (.92 + .84)) * 1.25;
  assert.equal(shot(0).stacks, 2);
  const sim = simulateEnemyHp({ build, target, maxHp: 50000, activation: 0, duration: .1 })!;
  near(shot(0).damage, expected);
  const first = result.base * 2.5 - 400 * .92;
  const second = (result.base * 2.5 - 400 * .84) * (1 + .5 * first / 50000 / .8);
  near(sim.openingDamage!, first + second);
  near(50000 - sim.points.at(-1)!.hp, first + second);
  const e1 = sample('demetr', 1, { elite: 1 });
  near(e1.shot(0, false).damage, e1.result.base - 380);
});

test('Bellone S2 temporarily permits eight stacks and S3 weights procs after mitigation', () => {
  const { model, build, shot } = sample('demetr', 2, { targetCount: 3 });
  assert.equal(damageAtTime(model, 4, 0).progress?.stacks, 8);
  assert.equal(damageAtTime(model, 22, 0).progress?.stacks, 5);
  const sim = simulateEnemyHp({ build, target, maxHp: 50000, activation: 0, duration: .1 })!;
  near(50000 - sim.points.at(-1)!.hp, shot(0).damage / 3);
  const proc = sample('demetr', 3);
  near(proc.shot(2).damage, calculate({ ...proc.build, talentStacks: 3 }, target).damage);
});

test('Sankta gains speed after damage, including all three S1 hits, and loses it after inactivity', () => {
  const { model, shot } = sample('rmixer', 1);
  assert.equal(shot(0).period, 36);
  assert.equal(shot(0).stacks, 3);
  assert.equal(shot(3, false).period, 33);
  const interrupted = { ...model, phases: [{ start: 1, model, state: 'invulnerable' as const }] };
  assert.equal(damageAtTime(interrupted, 9.99, 0).progress?.stacks, 3);
  assert.equal(damageAtTime(interrupted, 10, 0).progress?.stacks, 0);
});

test('Sankta S2 releases exactly one magazine from a cold or fully accelerated start', () => {
  for (const stage of [0, 3]) for (const activation of [0, 20]) {
    const { model, build, result } = sample('rmixer', 2, { stage });
    const duration = activation + model.skill!.duration;
    const sim = simulateEnemyHp({ build, target, maxHp: 999999, activation, duration })!;
    const shots = sim.points.filter((point, i, points) => i && point.time >= activation && point.hp < points[i - 1].hp);
    assert.equal(shots.length, 50);
    near(shots[1].time - activation, activation ? (stage ? 31 : 33) / 30 : 1.2);
    near(shots[0].hp - shots[49].hp, 49 * result.damage);
    assert.equal(damageAtTime(model, duration - .001, sim.casts).dps, 0);
  }
});

test('Phantom S2 consumes charges once from deployment and transitions to ordinary attacks', () => {
  const { model, build, result } = sample('phatom', 2, { stage: 3, alternateModule: true, traitActive: true });
  assert.deepEqual(damageCasts(model, 5, 60, true), []);
  const sim = simulateEnemyHp({ build, target, maxHp: 50000, activation: 5, duration: 10.5 })!;
  const basic = calculate({ ...build, skill: 0 }, target);
  near(50000 - sim.points.at(-1)!.hp, basic.damage * 11 + result.base * .2 * 55);
  assert.equal(damageAtTime(model, 0, []).progress?.stacks, 10);
  assert.equal(damageAtTime(model, 10, []).progress?.stacks, 0);
  near(damageAtTime(model, 10, []).dps, basic.dps!);
});

test('finite Mech-Accord attacks replay the same drone packets in the HP forecast and activation total', () => {
  for (const key of ['cammou:1', 'cammou:2', 'kjera:1', 'kjera:2', 'malist:1',
    'rockr:1', 'rockr:2', 'tmslot:1', 'tmslot:2', 'whitw2:2']) {
    const [id, slot] = key.split(':');
    for (const contacts of [0, 1, 2]) {
      const { build, model, result } = sample(id, +slot, { stage: 3, contacts });
      const sim = simulateEnemyHp({ build, target, maxHp: 999999, activation: 0, duration: model.skill!.duration })!;
      near(999999 - sim.points.at(-1)!.hp, damagePerActivation(build, target, result)!);
      const packets = result.timing!.packets!;
      const hits = sim.points.filter((point, i, points) => i && point.hp < points[i - 1].hp);
      assert.equal(hits.length, packets.length);
      near(999999 - hits[0].hp, packets[0]);
      near(hits[0].hp - hits[1].hp, packets[1]);
    }
  }
  const click = sample('cammou', 1, { stage: 3 });
  assert.equal(damageAtTime(click.model, 17, 0).progress?.stacks, 7);
  assert.equal(sample('kjera', 2, { actors: 2 }).ramp.cap, 0);
  for (const id of ['gdglow', 'whitw2']) {
    const { build, model, result } = sample(id, 3);
    const sim = simulateEnemyHp({ build, target, maxHp: 999999, activation: 0, duration: model.skill!.duration })!;
    near(999999 - sim.points.at(-1)!.hp, damagePerActivation(build, target, result)!);
  }
});

test('Rockrock and Timeslot enter Overload on schedule even with no prior successful contacts', () => {
  for (const id of ['rockr', 'tmslot']) {
    const { build, result } = sample(id, 2);
    const sim = simulateEnemyHp({ build, target, maxHp: 100000, activation: 0, duration: 24, fight: [
      { name: 'Protected', ...target, invulnerable: true, ends: { duration: 20.5 } },
      { name: 'Open', ...target },
    ] })!;
    const shots = sim.points.filter((point, i, points) => i && point.hp < points[i - 1].hp);
    const timeslot = id === 'tmslot';
    near(shots[0].time, timeslot ? 21.1 : 20.8);
    near(shots[1].time - shots[0].time, timeslot ? 24 / 30 : 22 / 30);
    const arts = .8 * (result.atk + result.base * .5);
    near(100000 - shots[0].hp, arts * (timeslot ? 2 * .2 : 1 + .2));
    near(shots[0].hp - shots[1].hp, arts * (timeslot ? 2 * .35 : 1 + .35));
  }
});
