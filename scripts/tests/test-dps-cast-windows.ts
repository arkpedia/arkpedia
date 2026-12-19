import test from 'node:test';
import { castReview } from '../audits/dps-cast-review';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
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

function trace(b: Build, duration: number, activation = 0, repeat = false) {
  const maxHp = 1e8;
  const hp = simulateEnemyHp({ build: b, target, maxHp, activation, duration, repeat, hitInterval: 2 })!;
  const m = damageTimeline(b, target)!;
  const casts = damageCasts(m, activation, duration, repeat, 2);
  const steps = timelineSteps(m, casts, duration)!;
  const points = hp.points.flatMap((p, i) => i && hp.points[i - 1].hp > p.hp
    ? [{ time: p.time, loss: hp.points[i - 1].hp - p.hp }] : []);
  const at = (time: number) => damageAtTime(m, time, casts, steps);
  return { points, at, casts, steps, hp };
}

test('reviewed casts and tick windows have finite chronological HP and matching repeat clocks', () => {
  const keys = Object.keys(castReview);
  assert.equal(keys.length, 77);
  for (const key of keys) {
    const top = build(key);
    for (let rank = 1; rank <= top.rank; rank++) {
      const b = { ...top, rank };
      const m = damageTimeline(b, target);
      assert.ok(m?.ramp, key + '/' + rank);
      if (m.ramp.castPackets) {
        const amount = m.ramp.castPackets.reduce((sum, packet) => sum + packet.damage, 0);
        near(amount, damagePerActivation(b, target, calculate(b, target))!, key);
      }
    }
    for (const b of [top, build(key, { stage: 3, targetCount: 4 })]) {
      const { casts, hp, steps, at } = trace(b, 120, 1.7, true);
      assert.deepEqual(casts, hp.casts, key);
      assert.ok(hp.points.every((p, i, all) => Number.isFinite(p.hp)
        && (!i || p.time >= all[i - 1].time && p.hp <= all[i - 1].hp)), key);
      assert.ok(steps.every((s, i) => (!i || s.time >= steps[i - 1].time) && Number.isFinite(at(s.time).dps)), key);
    }
  }
});

test('deployment and expiry cues respect silence windows and the final chart frame', () => {
  for (const [key, duration] of [['kafka:1', 5], ['crosly:2', 8]] as const) {
    const b = build(key);
    const { points, at, casts } = trace(b, duration, 1.7, true);
    assert.deepEqual(casts, [{ start: 0, end: duration }]);
    assert.deepEqual(points.map(p => p.time), [duration]);
    near(at(duration - .01).dps, 0);
    near(at(duration).packetDamage, calculate(b, target).damage);
    near(points[0].loss, calculate(b, target).damage);
  }
  const { points } = trace(build('crosly:3'), 16);
  assert.deepEqual(points.map(p => p.time), [2,2.1,8,8.1,14,14.1]);
  const yato = trace(build('yato2:2'), 3, 20);
  assert.deepEqual(yato.points.map(p => Math.round(p.time * 30)), [12,32,34,42,50,58,60,66,68,79,81,83,84,86,87,89]);
});

test('release cues price successive blows individually, including the last sword stroke', () => {
  const zima = trace(build('headb2:3'), 9);
  assert.deepEqual(zima.points.map(p => Math.round(p.time * 30)), [33,84,133,182,233]);
  zima.points.forEach((p, i) => near(p.loss, 1312 * (2.28 + .3 * i) * 2.4 - 400));
  const degen = trace(build('blkkgt:3'), 4);
  assert.equal(degen.points.length, 11);
  near(degen.points[1].time - degen.points[0].time, .3);
  near(degen.points[0].loss, 685 * 2.35 * 1.6 - 300);
  near(degen.points.at(-1)!.loss, 685 * 3.3 * 1.6 - 300);
  const orchid = trace(build('orchd2:2'), 4.2);
  [3,4,5].forEach((n, i) => near(orchid.points[i].loss, n * (942 * 1.8 - 400)));
  near(orchid.points[3].loss, 942 * 3 - 400);
});

test('Amiya and Ch’en follow-ups start after the opening combo even with optional kills', () => {
  const amiya = trace(build('amiya2:2', { contacts: 3 }), 4);
  assert.deepEqual(amiya.points.map(p => Math.round(p.time * 30)), [18,23,28,33,38,43,48,53,58,70,105]);
  assert.ok(amiya.points[8].loss > amiya.points[7].loss);
  for (const contacts of [0,2]) {
    const b = build('chen3:2', { contacts });
    const { casts, points } = trace(b, 12);
    const combo = 10 + contacts;
    near(casts[0].end, combo * .4 + 6);
    for (let i = 0; i < combo; i++) near(points[i].time, i * .4);
    near(points[combo].time, combo * .4);
  }
});

test('Fuze placements are separated by half a second, outlive the animation and stop after three uses', () => {
  const b = build('fuze:2');
  const { points, at } = trace(b, 5.3, .1);
  assert.deepEqual(points.filter(p => p.loss > 1000).map(p => p.time), [3.3,3.8,4.3,4.8,5.3]);
  near(at(3.29).dps, 0);
  near(at(4.3).packetDamage, 2 * (835 * 4.8 - 400));
  assert.equal(trace(b, 240, 0, true).casts.length, 3);
});

test('Bind, Immolation, burn, and Sleep use delayed release clocks', () => {
  for (const [rank, delay] of [[1,1.5],[7,2.5],[10,3]]) {
    const { at } = trace(build('qiubai:1', { rank }), 4, .1);
    assert.equal(at(.1 + delay - .01).packetDamage, 0);
    assert.ok(at(.1 + delay).packetDamage > 0);
  }
  const fire = trace(build('firwhl:1'), 5);
  near(fire.at(0).packetDamage, 932 * 1.12 * 1.85 - 400);
  near(fire.at(4).packetDamage, 932 * 1.12 * .5 * .8);
  assert.equal(fire.at(5).packetDamage, 0);
  const ifrit = trace(build('ifrit:2'), 4);
  near(ifrit.at(0).packetDamage, 980 * 2.5 * .88);
  near(ifrit.at(3).packetDamage, 980 * .33 * .88);
  assert.deepEqual(trace(build('iris:2'), 7).points.map(p => p.time), [7]);
  const lee = trace(build('lmlee:2'), 6);
  near(lee.points[0].time, 23 / 30);
  near(lee.at(5).packetDamage, 844 * 3 * .8);
});

test('area attacks, ricochets and chain jumps never duplicate primary HP loss', () => {
  for (const key of ['pasngr:3','brigid:1','texas2:3','qanik:2','beewax:2','lava2:2']) {
    const a = trace(build(key), 12), group = trace(build(key, { targetCount: 4, contacts: key === 'brigid:1' ? 3 : 0 }), 12);
    near(group.hp.points.at(-1)!.hp, a.hp.points.at(-1)!.hp, key);
    assert.ok(group.at(0).packetDamage > a.at(0).packetDamage, key);
  }
});

test('detached fields allow ordinary attacks, and an invulnerable form misses only the overlapping releases', () => {
  const b = build('greyy2:2');
  const { points } = trace(b, 4);
  assert.deepEqual(points.map(p => p.time), [0,1.5,2.1,3]);
  const hp = simulateEnemyHp({ build: b, target, duration: 4, activation: 0, maxHp: 1e7, fight: [
    { name: 'shield', def: 400, res: 20, invulnerable: true, ends: { duration: 1.6 } },
    { name: 'open', def: 400, res: 0 },
  ] })!;
  near(1e7 - hp.points.at(-1)!.hp, 305.2 + 715.52 / .8);
});

test('poison refreshes share one clock and passive Ethan attacks from deployment', () => {
  const ethan = trace(build('ethan:1'), 7.5, 6);
  assert.deepEqual(ethan.points.map(p => p.time), [3.5,4.5,5.5,6.5,7,7.5]);
  near(ethan.points.at(-1)!.loss, 80);
  const ascalon = trace(build('ascln:1'), 8);
  assert.equal(ascalon.at(0).progress?.stacks, 2);
  assert.equal(ascalon.at(7).progress?.stacks, 3);
  near(ascalon.points.find(p => p.time === 8)!.loss, 3 * 954 * .1 * .8);
});

test('manual contacts never invent a trigger or SP regeneration', () => {
  for (const key of ['wang:1','dagda:1','catap2:2']) {
    const { points, casts } = trace(build(key), 90, 1.7, true);
    assert.deepEqual(casts, [{ start: 1.7, end: 1.7 }]);
    assert.deepEqual(points.map(p => p.time), key === 'wang:1' ? [2.7,3.7,4.7,5.7,6.7,7.7] : [1.7]);
  }
});
