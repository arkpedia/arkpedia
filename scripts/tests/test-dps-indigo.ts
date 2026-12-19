import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damagePerActivation, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const indigo = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]).find(p => p.id === 'indigo')!;
const maxHp = 1e6;
function near(value: number, expected: number, label = '') {
  assert.ok(Math.abs(value - expected) < 1e-6, label + ' ' + value + ' != ' + expected);
}
function sample(skill: number, settings: Partial<Build> = {}, activation = 0, duration = 25, repeat = false) {
  const build = normalize({ ...createBuild(indigo, 1), skill, stage: 0, ...settings });
  const result = calculate(build, target);
  const total = damagePerActivation(build, target, result);
  const run = simulateEnemyHp({ build, target, maxHp, activation, duration, repeat })!;
  const model = fullFightDamageTimeline(build, run.phases, run)!;
  const steps = timelineSteps(model, run.casts, duration)!;
  const packets = new Map<number, number>();
  for (let i = 1; i < run.points.length; i++) {
    const { hp, time } = run.points[i];
    if (hp < run.points[i - 1].hp) packets.set(Math.round(time * 30), run.points[i - 1].hp - hp);
  }
  const at = (frame: number) => packets.get(frame) ?? 0;
  const rate = (frame: number) => damageAtTime(model, frame / 30, run.casts, steps).dps;
  const through = (end: number) => [...packets].reduce((sum, [frame, amount]) => frame < end ? sum + amount : sum, 0);
  return { run, result, total, at, rate, through, packets, steps };
}

test('Basic Bind prevents targeting, then stored projectiles roll separately', () => {
  const { at, result } = sample(0);
  const hit = result.damage;
  near(at(90), hit);
  near(at(180), hit * .82);
  // The original proc path has one stored projectile at nine seconds.
  near(at(270), hit * (.82 ** 2 + 2 * .18));
  // A second-shot proc instead stored at nine seconds. A previous pair
  // can fire again only if both independent rolls missed.
  near(at(360), hit * (.82 ** 3 + .18 * .82 ** 2 + 2 * .82 * .18));
});

test('S1 releases at its reduced scale until bound, and a full idle reserve returns at Basic strength on expiry', () => {
  for (const [stage, charges, chance] of [[0, 3, .18], [1, 4, .18], [2, 4, .23], [3, 4, .25]] as const) {
    const { result, at, through, total, rate } = sample(1, { stage, contacts: charges });
    const hit = result.damage;
    const miss = 1 - chance;
    const count = charges + 1;
    const period = result.timing!.period;
    near(at(0), count * hit);
    near(at(period), miss ** count * hit);
    near(rate(0), at(0));
    let expected = count * hit;
    for (let i = 1; i * period < 120; i++) expected += hit * miss ** (count + i - 1);
    near(through(120), expected);
    near(total!, expected);
    near(at(120), (1 - miss ** count) * count * result.atk * .8);
  }
  const e0 = sample(1, { elite: 0, contacts: 2 });
  near(e0.total!, e0.result.damage * (2 + e0.result.timing!.count));
  near(e0.at(120), 0);
});

test('S2 ticks sample existing Bind, cannot refresh it, and stored shots roll independently', () => {
  const { result, at, rate, through, total } = sample(2);
  const hit = result.damage, tick = hit * .2, p = .18 * 3, q = 1 - p;
  near(at(0), hit);
  near(at(15), p * tick);
  near(at(54), q * hit);
  near(at(60), (p + q * p) * tick);
  near(at(108), q ** 2 * hit);
  near(at(120), (q * p + q ** 2 * p) * tick);
  near(at(162), (3 * p + q ** 3) * hit);
  near(at(165), (q * p + q ** 2 * p + q ** 3 * p + p * (1 - q ** 3)) * tick);
  near(rate(165), at(150) + at(162) + at(165));
  near(through(600), total!);
});

test('E1, potential, module and each S2 rank set both probability and the price of a field pulse', () => {
  for (const [elite, potential, stage, chance] of [
    [1, 1, 0, .12], [1, 5, 0, .14], [2, 1, 0, .18], [2, 5, 0, .20],
    [2, 1, 1, .18], [2, 1, 2, .23], [2, 5, 2, .25], [2, 1, 3, .25], [2, 5, 3, .27],
  ] as const) for (let rank = 1; rank <= (elite === 1 ? 7 : 10); rank++) {
    const contacts = stage ? 4 : 3;
    const { at, result, total, through } = sample(2, { elite, potential, stage, rank, contacts }, 0, 20);
    const multiplier = rank <= 3 ? 1.5 : rank <= 6 ? 2 : rank <= 8 ? 2.5 : 3;
    const tick = rank <= 3 ? .1 : rank <= 6 ? .12 : rank === 7 ? .15 : rank <= 9 ? .17 : .2;
    near(at(0), (contacts + 1) * result.damage);
    near(at(15), tick * result.damage * (1 - (1 - multiplier * chance) ** (contacts + 1)));
    near(through(600), total!);
  }
});

test('externally Bound targets take only S2 field ticks, then a separate Basic volley at expiry', () => {
  const { at, rate, total, through, result } = sample(2, { damageCondition: true, targetCount: 3 });
  const tick = result.primaryDamage;
  near(at(0), tick);
  near(at(54), 0);
  near(rate(0), 3 * tick);
  near(through(600), 40 * tick);
  near(total!, 3 * 40 * tick);
  near(at(600), 4 * result.atk * .8);
});

test('pre-cast Bind carries through activation and repeat runs remain bounded and reproducible', () => {
  const first = sample(1, {}, 4);
  near(first.at(120), .82 * first.result.damage);
  near(first.at(210), (.18 * 4 + .82 ** 6) * first.result.damage);
  for (const skill of [1, 2]) {
    const { run, packets, steps } = sample(skill, { stage: 3, potential: 5 }, 0, 120, true);
    assert.ok(run.casts.length >= 2);
    assert.ok(steps.length < 600);
    for (const [offset, amount] of packets) {
      const step = steps.find(s => Math.round(s.time * 30) === offset && !!s.packetDamage);
      near(step!.packetDamage!, amount);
    }
  }
});

test('S2 binds a single victim naturally even when a caller supplies an uncapped group', () => {
  const total = (b: Build) => damagePerActivation(b, target, calculate(b, target))!;
  for (const stage of [0, 3]) {
    const single = normalize({ ...createBuild(indigo, 1), skill: 2, stage, targetCount: 1 });
    const group = { ...single, targetCount: 4 };
    assert.equal(total(group), total(single));
    assert.equal(total(group), total(normalize(group)));
    const forced = { ...single, damageCondition: true };
    near(total({ ...forced, targetCount: 4 }), 4 * total(forced));
  }
});
