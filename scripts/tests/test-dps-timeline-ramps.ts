import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline,
  simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { hpAt } from '../../lib/dps/survival';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
const maxHp = 1_000_000;
function sample(key: string, options?: Partial<Build>) {
  const [id, slot] = key.split(':');
  const build = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), stage: 0, skill: +slot, ...options });
  const result = calculate(build, target);
  const model = damageTimeline(build, target)!;
  assert.ok(model?.ramp, key);
  const run = (activation = 0, duration = model.skill!.duration, repeat = false) =>
    simulateEnemyHp({ build, target, maxHp, activation, duration, repeat })!;
  return { build, result, model, run, at: (time: number) => damageAtTime(model, time, 0) };
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < .00001, actual + ' != ' + expected);
}

test('live release damage agrees with finite activation totals across attack, tick and speed ramps', () => {
  for (const key of ['veen:2', 'ines:2', 'vulpis:3', 'kichi:1', 'pepe:3', 'surfer:2', 'thorn2:3', 'puzzle:2',
    'kroos2:2', 'yato2:1', 'closur:3', 'logos:2', 'billro:3', 'typhon:1', 'typhon:2', 'typhon:3',
    'narant:2', 'narant:3', 'cerber:2', 'cerber:3']) {
    for (const rank of [1, 7, 10]) {
      const { build, model, result, run } = sample(key, { rank, stage: 3 });
      const total = damagePerActivation(build, target, result)!;
      near(maxHp - run().points.at(-1)!.hp, total);
      const casts = damageCasts(model, 0, 60);
      const steps = timelineSteps(model, casts, 60)!;
      for (const { time } of steps) {
        const cached = damageAtTime(model, time, casts, steps);
        assert.ok(Number.isFinite(cached.dps), key);
        assert.deepEqual(cached, damageAtTime(model, time, casts));
      }
    }
  }
});

test('Qiubai starts each S3 at zero ASPD stacks and gains once per attack across three enemies', () => {
  for (const stacked of [true, false]) {
    const { model, result, at, run } = sample('qiubai:3', { stacked, targetCount: 3 });
    const first = 13 / 30;
    near(at(0).dps, 3 * 952.32 / 1.3);
    near(at(first).dps, 3 * 952.32 / (35 / 30));
    assert.equal(at(first).progress?.stacks, 1);
    assert.equal(at(10).progress?.stacks, 8);
    assert.equal(at(30).progress, undefined);
    near(result.dps!, stacked ? at(10).dps : at(0).dps);
    const fight = run(0, 120, true);
    const [one, two] = fight.casts;
    assert.equal(damageAtTime(model, two.start, fight.casts).progress?.stacks, 0);
    near(hpAt(fight.points, one.start + first - .001) - hpAt(fight.points, one.start + first), 952.32);
    near(maxHp - run().points.at(-1)!.hp, 43 * 952.32);
  }
});

test('Typhon gains penetration before every arrow, refreshes the skill opener, and sustains the second S2', () => {
  const { model, run } = sample('typhon:2');
  const fight = run(5, 120, true);
  assert.deepEqual(fight.casts, [{ start: 8, end: 28 }, { start: 78, end: Infinity }]);
  const at = (time: number) => damageAtTime(model, time, fight.casts);
  near(at(0).dps, (1155 - 360) / 2.4);
  assert.equal(at(8).progress?.stacks, 3);
  const first = 1155 * 1.5 * 1.6 - 240 + 1155 * 1.5 - 200;
  near(at(8).dps, first / 2.4);
  near(hpAt(fight.points, 8) - hpAt(fight.points, 8.04), first);
  assert.equal(at(8.04).progress?.stacks, 5);
  near(at(78).dps, (first + 40) / 2.4);
  assert.equal(at(119).skillActive, true);
  const split = sample('typhon:2', { targetCount: 2, stage: 3, alternateModule: true });
  const arrow = split.result.atk * 2.2 - 360;
  near(split.at(0).dps, arrow * 2 / split.result.attackInterval);
  near(maxHp - hpAt(split.run().points, .04), arrow);
});

test('invulnerability gives no attack stacks and expires Typhon or interrupts a Logos lock', () => {
  const form = { name: 'first', def: 400, res: 20 };
  for (const key of ['typhon:0', 'logos:2', 'qiubai:3']) {
    const { build } = sample(key);
    const fight = [{ ...form, ends: { duration: 3 } }, { ...form, invulnerable: true, ends: { duration: 11 } }, form];
    const run = simulateEnemyHp({ build, target, maxHp, fight, activation: 0, duration: 25 })!;
    const model = fullFightDamageTimeline(build, run.phases)!;
    const at = (t: number) => damageAtTime(model, t, run.casts);
    near(hpAt(run.points, 3), hpAt(run.points, 13));
    near(at(10).dps, 0);
    assert.equal(at(13).progress?.stacks, key === 'qiubai:3' ? at(3).progress?.stacks : 0);
    if (key === 'typhon:0') assert.equal(at(10.39).progress?.stacks, 1);
  }
});

test('Puzzle ticks at shared one-second boundaries, refreshes the tail and expires after 16 seconds', () => {
  const { at, run } = sample('puzzle:2', { dotStacks: 10 });
  const tick = 606 * .15 * .8;
  const fight = run(0, 30);
  const hp = (s: number) => hpAt(fight.points, s);
  assert.equal(at(0).progress?.stacks, 0);
  near(hp(1.19) - hp(1.2), 2 * tick);
  near(hp(3.19) - hp(3.2), 206 + 6 * tick);
  near(at(8).dps, 206 + 10 * tick);
  near(hp(8.19) - hp(8.2), 2.06 + 10 * tick);
  near(at(23.39).dps, 206 + 10 * tick);
  near(at(23.4).dps, 206);
  assert.equal(at(23.4).progress, undefined);
});

test('individual attack patterns affect DPS without multiplying primary HP damage', () => {
  const closure = sample('closur:3', { targetCount: 7 });
  near(closure.at(4.2).dps, 2 * closure.at(0).dps);
  near(closure.at(29).dps, 7 * closure.at(0).dps);
  near(maxHp - closure.run().points.at(-1)!.hp, 60 * closure.result.primaryDamage);
  const kroos = sample('kroos2:2');
  near(kroos.at(10).dps, 2 * kroos.at(0).dps);
  const yato = sample('yato2:1');
  near(yato.at(.7).dps, 3 * yato.at(0).dps);
  near(yato.at(1.2).dps, yato.at(0).dps);
  const narantuya = sample('narant:3');
  assert.equal(narantuya.at(.4).progress?.stacks, 3);
  assert.equal(narantuya.at(3.4).progress?.stacks, 10);
  assert.equal(narantuya.at(21).progress?.stacks, 10);
  const phantom = sample('phatom:2');
  const end = 10 * 28 / 30;
  near(damagePerActivation(phantom.build, target, phantom.result)!, maxHp - phantom.run(0, end).points.at(-1)!.hp);
});

test('a continuous channel reaches its maximum at the archived timestamp', () => {
  for (const [key, seconds, cap] of [['logos:2', 5, 10], ['thorn2:3', 15, 15]] as const) {
    const { at } = sample(key);
    assert.equal(at(0).progress?.stacks, 0);
    assert.equal(at(seconds - .001).progress?.stacks, cap - 1);
    assert.equal(at(seconds).progress?.stacks, cap);
    near(at(seconds + 1).dps, at(seconds).dps);
  }
});

test('Ceobe adds Reap once on a charged strike and carries its stacks into subsequent attacks', () => {
  const { model, run } = sample('cerber:1', { stage: 3 });
  const fight = run(5, 10);
  const shot = 822 * 2.1 * .9 + 400 * .65 * .9;
  near(hpAt(fight.points, 4.99) - hpAt(fight.points, 5), shot);
  near(damageAtTime(model, 5, 5).openingDamage, shot);
  assert.equal(damageAtTime(model, 5, 5).progress?.stacks, 4);
  near(damageAtTime(model, 7, 5).dps, (822 + 400 * .75) * .9 / 1.6);
});

test('Bellone S2 only accepts a starting eight stacks while the skill is active', () => {
  const { model } = sample('demetr:2', { talentStacks: 8 });
  assert.equal(damageAtTime(model, 0, 5).progress?.stacks, 5);
  assert.equal(damageAtTime(model, 0, 0).progress?.stacks, 8);
});

test('automatic empowered hits wait for the real next attack after ASPD changes', () => {
  for (const [key, first, second] of [['demetr:1', 2.8, 5.6], ['rmixer:1', 1.2, 160 / 30]] as const) {
    const { build, model } = sample(key, { stage: 3, moduleActive: true });
    const run = simulateEnemyHp({ build, target, maxHp, activation: 5, repeat: true, duration: 45, hitInterval: 1 })!;
    assert.deepEqual(run.casts, damageCasts(model, 5, 45, true, 1));
    near(run.casts[0].start, first);
    near(run.casts[1].start, second);
    assert.deepEqual(damageCasts(model, 5, second, true, 1), run.casts.slice(0, 2));
    near(hpAt(run.points, first - .001) - hpAt(run.points, first), run.openingHits.get(first)!);
  }
});

test('Narantuya S2 earns the last SP from a real attack before its opening volley', () => {
  const { run, model } = sample('narant:2');
  const fight = run(5, 120, true);
  assert.deepEqual(fight.casts, damageCasts(model, 5, 120, true));
  assert.deepEqual(fight.casts.map(c => c.start), [7, 52, 97]);
  near(hpAt(fight.points, 6.99) - hpAt(fight.points, 7), 635);
  assert.equal(damageAtTime(model, 7, fight.casts).progress?.stacks, 7);
  near(hpAt(fight.points, 37), hpAt(fight.points, 37.99));
});
