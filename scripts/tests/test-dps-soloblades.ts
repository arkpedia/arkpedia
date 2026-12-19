import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);
}
function sample(id: string, skill: number, settings: Partial<Build> = {}, activation = 0, hitInterval = 0) {
  const build = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1),
    stage: 0, skill, initialHp: 30, ...settings });
  const sim = simulateEnemyHp({ build, target, activation, duration: 25, maxHp: 1e6, hitInterval })!;
  const model = fullFightDamageTimeline(build, sim.phases, sim)!;
  const max = model.ramp!.self!.max;
  const at = (time: number) => damageAtTime(model, time, sim.casts);
  const hp = (time: number) => at(time).progress!.selfHp!;
  const shots = sim.points.flatMap(({ hp, time }, i, points) => i && hp < points[i - 1].hp
    ? [{ time, damage: points[i - 1].hp - hp }] : []);
  return { ...calculate(build, target), build, sim, model, max, hp, at, shots };
}

test('all five Soloblades recover per basic hit, slowing down as they heal without external damage', () => {
  for (const id of ['helage', 'akafyu', 'noirc2', 'utage', 'zuole']) for (const elite of [0, 1, 2]) {
    const { max, hp, shots } = sample(id, 0, { elite, initialHp: 20 });
    const gain = ['zuole', 'noirc2'].includes(id) ? [30, 40, 50][elite] : [50, 75, 100][elite];
    near(shots[0].time, Math.round(3600 / (100 + gain)) / 30);
    near(hp(shots[0].time), max * .2 + [30, 50, 70][elite]);
    assert.ok(shots.at(-1)!.time - shots.at(-2)!.time > shots[0].time);
    assert.ok(hp(25) <= max);
  }
});

test('Akafuyu S1 heals twice and S2 spends half the live HP, independently of the snapshot selector', () => {
  const first = sample('akafyu', 1);
  near(first.hp(first.shots[0].time), first.max * .3 + 140);
  near(first.shots[0].damage, 2 * (first.base * 1.8 - 400));
  const second = sample('akafyu', 2, { initialHp: 60, strikeHp: 100 }, 1);
  near(second.hp(.99), second.max * .6 + 70);
  near(second.hp(1), (second.max * .6 + 70) / 2);
  near(second.shots[1].damage, second.base * 2 - 400);
  near(second.interval!, 1.2);
  near(second.at(1).progress!.interval, 18 / 30);
});

test('Hellagur changes cadence with SBL-X, handles a double next attack and heals per S3 target', () => {
  const basic = sample('helage', 0, { initialHp: 50, stage: 3 });
  near(basic.shots[0].time, Math.round(3600 / 230) / 30);
  const next = sample('helage', 1);
  near(next.hp(0), next.max * .3 + 140);
  const crowd = sample('helage', 3, { targetCount: 3 });
  near(crowd.hp(crowd.shots[0].time), crowd.max * .3 + 210);
  near(crowd.shots[0].damage, crowd.base * 2 - 400);
  const regen = sample('helage', 0, { initialHp: 10, stage: 3, alternateModule: true });
  near(regen.hp(1), regen.max * .1 + 70 + 80);
});

test('Utage S1 pauses attacks to regenerate, S2 always fires on deployment and checks low HP module stats live', () => {
  const idle = sample('utage', 1, { initialHp: 10 });
  near(idle.hp(2), idle.max * .3);
  near(idle.hp(8), idle.max * .9);
  assert.ok(idle.shots[0].time > 8);
  const cast = sample('utage', 2, { initialHp: 90, stage: 3, strikeHp: 100 }, 5);
  near(cast.sim.casts[0].start, 0);
  near(cast.hp(0), cast.max * .45 + 70);
  near(cast.shots[0].damage, cast.base * 2.14 * .8);
  near(cast.shots[4].damage, cast.base * 2.1 * .8);
});

test('Zuo Le checks S1 hit thresholds, S2 pays current HP once and S3 converts healing into barrier', () => {
  for (const [initialHp, hits] of [[80, 1], [79, 2], [50, 2], [49, 3]]) {
    const cast = sample('zuole', 1, { initialHp });
    near(cast.hp(0), cast.max * initialHp / 100 + 70 * hits);
    near(cast.shots[0].damage, hits * (cast.base * 2 - 400));
  }
  const s2 = sample('zuole', 2, { initialHp: 80, targetCount: 2, stage: 3 });
  near(s2.hp(0), s2.max * .4);
  near(s2.shots[0].time, Math.round(Math.round(3600 / 170) * 11 / 36) / 30);
  near(s2.hp(s2.shots[0].time), s2.max * .4 + 140);
  const s3 = sample('zuole', 3, { targetCount: 3 });
  near(s3.hp(0), s3.max * .3);
  near(s3.shots[0].damage, 6 * (s3.base * 2.45 - 400) + s3.base * 4.9 - 400);
  assert.equal(s3.model.recovery, undefined);
  assert.equal(damageCasts(s3.model, 0, 120, true).length, 1);
});

test('Rathalos Noir S1 only counters an incoming hit after sheathing, heals four hits and earns a stack', () => {
  const idle = sample('noirc2', 1);
  assert.ok(idle.shots[0].time > 6);
  const counter = sample('noirc2', 1, { potential: 4 }, 0, .2);
  near(counter.shots[0].time, .4);
  near(counter.shots[0].damage, (counter.base * 1.5 - 400) + 3 * (counter.base * 1.07 * 1.5 - 400));
  near(counter.hp(.4), counter.max * .3 + 280);
  assert.equal(counter.at(.4).progress?.stacks, 1);
  near(counter.sim.casts[0].end, 1);
  const s2 = sample('noirc2', 2, { stage: 3, initialHp: 80 });
  near(s2.hp(0), s2.max * .8 + 490);
  const pot = sample('noirc2', 0, { potential: 4 });
  near(pot.shots[0].time, Math.round(3600 / 155) / 30);
});
