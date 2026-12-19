import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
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
function scenario(b: Build, maxHp: number, activation = 0, options: Partial<Parameters<typeof simulateEnemyHp>[0]> = {}) {
  const duration = options.duration ?? 60;
  const run = simulateEnemyHp({ build: b, target, maxHp, activation, duration, ...options })!;
  const model = fullFightDamageTimeline(b, run.phases, run)!;
  const steps = timelineSteps(model, run.casts, duration);
  const at = (time: number) => damageAtTime(model, time, run.casts, steps);
  const hits = run.points.flatMap(({ time, hp }, i, all) => i && hp < all[i - 1].hp
    ? [{ time, hp, damage: all[i - 1].hp - hp }] : []);
  return { model, run, hits, steps, at };
}

test('all three talents leave exactly 1 HP, then suppress targeting for ten seconds, even at E0', () => {
  for (const id of ['ju', 'lolxh', 'saga']) for (const elite of [0, 2]) {
    const b = build(id, 0, { elite });
    const { primaryDamage: hit } = calculate(b, target);
    const { run, hits, at } = scenario(b, hit + 1);
    assert.equal(hits.length, 2);
    near(hits[0].hp, 1);
    near(run.defeatedAt!, hits[0].time + 10);
    assert.equal(at(hits[0].time).wounded, true);
    assert.equal(at(hits[0].time + 5).dps, 0);
    assert.equal(at(run.defeatedAt!).depleted, true);
    const truncated = scenario(b, hit, 0, { duration: hits[0].time + 9.9 });
    assert.equal(truncated.run.points.at(-1)!.hp, 1);
    assert.equal(truncated.run.defeatedAt, undefined);
    const end = scenario(b, hit, 0, { duration: hits[0].time + 10 });
    assert.equal(end.run.points.at(-1)!.hp, 0);
  }
});

test('Ju checks the target every six frames, then delays the hit by 27 frames only once across casts', () => {
  const b = build('ju', 2);
  const { hits, run, at } = scenario(b, 5000);
  near(hits[1].time, 88 / 30);
  near(hits[2].time, 3.9);
  near(hits[2].hp, 1);
  assert.equal(at(4).wounded, true);
  near(run.defeatedAt!, 13.9);
  const low = scenario(b, 1e6, 0, { duration: 180, repeat: true, fight: [{ ...phase, restore: .3 }] });
  assert.ok(low.run.casts.length > 1);
  assert.deepEqual(low.steps?.filter(step => step.packetDamage).map(s => s.time), [low.run.casts[0].start + .9]);
  const blocked = scenario(b, 1e6, 0, { fight: [
    { ...phase, restore: .3, ends: { duration: .6 } }, { ...phase, invulnerable: true, ends: { duration: .6 } }, phase,
  ] });
  assert.equal(blocked.steps?.some(step => step.packetDamage), false);
});

test('a same-frame restore precedes the first HP check for Ju, with no phantom mark on revival', () => {
  const b = build('ju', 2);
  const full = scenario(b, 5e5, 5, { fight: [
    { ...phase, invulnerable: true, restore: 0, ends: { duration: 5 } }, { ...phase, restore: 1 },
  ] });
  near(full.hits.find(h => h.time > 5)!.time, 5 + 16 / 30);
  assert.equal(full.at(6).packetDamage, 0);
  near(full.at(6).dps, 1720 / 2.4);
  const low = scenario(b, 5e5, 0, { fight: [{ ...phase, restore: .3 }] });
  near(low.steps!.find(s => s.packetDamage)!.time, .9);
  near(low.at(.9).packetDamage, 1720);
});

test('Ju S1 holds the primed shot above half HP and fires on exactly half HP', () => {
  const b = build('ju', 1);
  const full = scenario(b, 1e6);
  assert.equal(full.hits.length, 0);
  assert.equal(full.at(5).waiting, true);
  const half = scenario(b, 1e6, 0, { fight: [{ ...phase, restore: .5 }] });
  const first = half.hits.find(hit => hit.time > 0)!;
  near(first.damage, calculate(b, target).primaryDamage);
  assert.equal(half.at(first.time).waiting, false);
});

test('Luo Xiaohei applies rank-specific DEF ignore only to his second strike below half HP', () => {
  const ignores = [100, 110, 120, 130, 140, 150, 160, 170, 180, 200];
  for (const [index, ignore] of ignores.entries()) {
    const b = build('lolxh', 2, { rank: index + 1, stage: 3, targetCount: 2 });
    const strong = calculate({ ...b, moduleTalentActive: true }, target);
    const extra = calculate({ ...b, moduleTalentActive: true }, { ...target, def: target.def - ignore });
    const high = calculate(b, target);
    const { hits, at } = scenario(b, 1e6, 0, { fight: [{ ...phase, restore: .5 }] });
    near(hits[1].damage, high.primaryDamage);
    near(hits[2].damage, strong.primaryDamage + extra.primaryDamage);
    near(at(0).dps, high.damage / high.attackInterval);
    near(at(1).dps, (strong.primaryDamage + extra.primaryDamage + high.primaryDamage) / high.attackInterval);
  }
});

test('Saga S1 keeps normal attacks without adding a skill total, S3 doubles only below half HP', () => {
  const basic = build('saga', 0);
  const dp = build('saga', 1);
  const a = calculate(dp, target);
  assert.ok(a.available);
  assert.equal(a.damage, calculate(basic, target).damage);
  assert.equal(damagePerActivation(dp, target, a), null);
  assert.deepEqual(scenario(dp, 4e3).hits, scenario(basic, 4e3).hits);
  const s3 = build('saga', 3, { stage: 3 });
  const { hits } = scenario(s3, 1e6, 0, { fight: [{ ...phase, restore: .5 }] });
  near(hits[1].damage, calculate(s3, target).primaryDamage);
  near(hits[2].damage, 2 * calculate({ ...s3, moduleTalentActive: true }, target).primaryDamage);
});

test('Saga S2 executes a previously wounded target or one wounded by the slash after 0.7 s', () => {
  const b = build('saga', 2);
  for (const activation of [0, 5]) {
    const { run, hits, at } = scenario(b, 100, activation);
    assert.equal(hits.length, 2);
    near(hits[0].time, activation ? 32 / 30 : 10 / 30);
    near(hits[1].time, activation + 31 / 30);
    near(at(activation + .5).woundEnd!, run.defeatedAt!);
    near(run.defeatedAt!, activation + 31 / 30);
  }
  const { run, model } = scenario(b, 1e6, 40, { repeat: true, duration: 100 });
  assert.deepEqual(run.casts, damageCasts(model, 40, 100, true));
  assert.ok(run.casts.length > 3);
  near(run.casts[1].start - run.casts[0].start, 26 / 30);
  assert.equal(run.defeatedAt, undefined);
});
