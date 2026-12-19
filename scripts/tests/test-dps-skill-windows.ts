import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import type { EnemyFightPhase } from '../../lib/dps/enemyFightPhases';
import { hpAt } from '../../lib/dps/survival';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
const maxHp = 1_000_000;
function build(id: string, skill = 3, options?: Partial<Build>) {
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
}
const run = (b: Build, duration: number, repeat = false, fight?: EnemyFightPhase[]) =>
  simulateEnemyHp({ build: b, target, maxHp, activation: 0, duration, repeat, fight })!;
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < .00001, actual + ' != ' + expected);
}
const pauseSkills: [string, number][] = [['aigis', 1], ['amiya', 2], ['bryota', 2], ['serum', 1],
  ['fmout', 2], ['ghost', 2], ['zumama', 3]];

test('timed attacks and closing damage agree with one activation through the last frame at every rank', () => {
  const cases: [string, number][] = [...pauseSkills, ['gnosis', 3], ['huang', 3]];
  for (const [id, skill] of cases) for (let rank = 1; rank <= 10; rank++) for (const stage of [0, 3]) {
    const b = build(id, skill, { rank, stage, moduleActive: true, moduleTalentActive: true });
    const model = damageTimeline(b, target)!;
    assert.ok(model?.skill && model.ramp, id + ' ' + rank);
    const end = model.skill.duration;
    const total = damagePerActivation(b, target, calculate(b, target))!;
    near(maxHp - run(b, end).points.at(-1)!.hp, total);
    assert.ok(Number.isFinite(damageAtTime(model, end, 0).dps));
  }
});

test('Blaze S3 releases eight increasingly strong cuts, then explodes at 9 s and stays locked until 10 s', () => {
  const b = build('huang');
  const model = damageTimeline(b, target)!;
  const fight = run(b, 10);
  let last = 0;
  for (let i = 1; i <= 8; i++) {
    const cut = hpAt(fight.points, i - .001) - hpAt(fight.points, i);
    near(cut, 825 * (1 + .8 * i / 9) - target.def);
    near(damageAtTime(model, i - .1, 0).dps, cut);
    assert.ok(cut > last);
    last = cut;
  }
  near(hpAt(fight.points, 8) - hpAt(fight.points, 9), 5540);
  near(damageAtTime(model, 9, 0).finishDamage!, 5540);
  near(damageAtTime(model, 10, 0).dps, model.attackDps);
  const outside = build('huang', 3, { position: 1, targetCount: 3 });
  near(maxHp - run(outside, 8.99).points.at(-1)!.hp, 0);
  near(maxHp - run(outside, 9).points.at(-1)!.hp, 5540);
  near(damageAtTime(damageTimeline(outside, target)!, 9, 0).dps, 3 * 5540);
});

test('Gnosis S3 turns Cold into Freeze, shatters once and starts a new sequence on recast', () => {
  const b = build('gnosis');
  const model = damageTimeline(b, target)!;
  const fight = run(b, 140, true);
  assert.ok(fight.casts.length > 1);
  for (const { start, end } of fight.casts) {
    const at = (time: number) => damageAtTime(model, time, fight.casts);
    assert.equal(at(start).progress?.stacks, 0);
    assert.equal(at(start + .3).progress?.stacks, 1);
    assert.equal(at(start + 1).progress?.stacks, 2);
    near(hpAt(fight.points, start) - hpAt(fight.points, start + .3), 535 * 1.25 * .8);
    near(hpAt(fight.points, end - .001) - hpAt(fight.points, end), 535 * 6 * 1.5 * .95);
    near(at(end).finishDamage!, 4574.25);
    assert.equal(at(end + 1).finishDamage, undefined);
  }
  for (const gnosisStatus of ['immune', 'cold', 'frozen'] as const) {
    const variant = build('gnosis', 3, { gnosisStatus });
    const hp = run(variant, 13).points;
    near(hpAt(hp, 12.99) - hpAt(hp, 13), gnosisStatus === 'frozen' ? 4574.25 : 0);
  }
});

test('invulnerable phases cannot earn a freeze or receive an explosion', () => {
  const phase = { name: 'target', def: target.def, res: target.res };
  const shield = { ...phase, invulnerable: true };
  const gnosis = run(build('gnosis'), 13, false, [{ ...shield, ends: { duration: 12.5 } }, phase]);
  near(maxHp - hpAt(gnosis.points, 13), 535 * 1.25 * .8);
  const blaze = run(build('huang'), 10, false, [{ ...phase, ends: { duration: 8.5 } }, shield]);
  near(maxHp - hpAt(blaze.points, 10), 6040);
});

test('post-skill pauses block normal attacks without blocking automatic SP recovery', () => {
  for (const [id, skill] of pauseSkills) {
    const b = build(id, skill, { spCondition: true });
    const model = damageTimeline(b, target)!;
    const pause = model.ramp!.downtime!;
    const fight = run(b, 320, true);
    assert.ok(fight.casts.length > 1, id);
    const { end } = fight.casts[0];
    const resume = end + pause;
    const at = (time: number) => damageAtTime(model, time, fight.casts);
    assert.equal(at(end).paused, true);
    near(at(resume - .1).dps, 0);
    near(hpAt(fight.points, end), hpAt(fight.points, resume));
    near(at(resume).dps, model.attackDps);
    assert.ok(hpAt(fight.points, resume + model.attackInterval + .01) < hpAt(fight.points, end));
    near(fight.casts[1].start, end + model.recovery!.cost / (model.recovery!.rate ?? 1));
  }
});

test('ammo not spent during invulnerability delays the last shot, finisher and next SP cycle', () => {
  const phase = { name: 'target', def: target.def, res: target.res };
  const shield = { ...phase, ends: { duration: 6 }, invulnerable: true };
  for (const [id, skill] of [['excu2', 3], ['ctable', 2]] as const) {
    const b = build(id, skill);
    const start = id === 'ctable' ? 7 : 17;
    const interrupted = [{ ...phase, ends: { duration: start } }, shield, phase];
    const fight = run(b, 120, true, interrupted);
    const model = fullFightDamageTimeline(b, fight.phases)!;
    const casts = damageCasts(model, 0, 120, true);
    assert.deepEqual(casts, fight.casts);
    assert.ok(casts[0].end - casts[0].start > model.skill!.duration);
    const trace = timelineSteps(model, casts, 120);
    const at = (time: number) => damageAtTime(model, time, casts, trace);
    assert.equal(at(start).progress?.ammo, at(start + 5.9).progress?.ammo);
    if (id === 'excu2') assert.ok(at(casts[0].end).finishDamage);
    else near(casts[1].start, casts[0].end + 25);
  }
});

test('Bellone S1 uses HP before the strike for its spike and current HP for the next attack', () => {
  const b = build('demetr', 1, { stage: 3, potential: 5, talentHp: 20 });
  for (const repeat of [false, true]) {
    const fight = simulateEnemyHp({ build: b, target, maxHp: repeat ? 80000 : 12000, activation: 5, duration: 30, repeat })!;
    const model = fullFightDamageTimeline(b, fight.phases, fight)!;
    const trace = timelineSteps(model, fight.casts, 30);
    assert.ok(fight.openingHits.size >= (repeat ? 2 : 1));
    for (const [time, hit] of fight.openingHits) {
      const sample = damageAtTime(model, time, fight.casts, trace);
      near(sample.openingDamage, hit);
      near(sample.dps, hit / model.attackInterval);
      if (!repeat) near(hit, 4067.9007633588144);
    }
  }
  const phases: Parameters<typeof fullFightDamageTimeline>[1] = [{ start: 0, name: '', target, state: 'active' }];
  const quote = (points: { time: number; hp: number }[]) => damageAtTime(
    fullFightDamageTimeline(b, phases, { maxHp: 12000, points })!, 5, 5,
  ).openingDamage;
  near(quote([{ time: 0, hp: 12000 }, { time: 10, hp: 6000 }]), quote([{ time: 5, hp: 9000 }]));
});

function reactions(b: Build, hitInterval: number, activation: number, duration: number, repeat = false, fight?: EnemyFightPhase[]) {
  const data = simulateEnemyHp({ build: b, target, maxHp, activation, duration, hitInterval, repeat, fight })!;
  const model = fullFightDamageTimeline(b, data.phases, data)!;
  const steps = timelineSteps(model, data.casts, duration);
  const at = (t: number) => damageAtTime(model, t, data.casts, steps);
  return { ...data, at };
}

test('Bubble and Nian retaliate on incoming hits inside the skill, never at the end boundary', () => {
  for (const id of ['bubble', 'nian']) for (let rank = 1; rank <= 10; rank++) {
    const b = build(id, 2, { rank });
    const counter = calculate(b, target).damage;
    const length = damageTimeline(b, target)!.skill!.duration;
    const hp = reactions(b, 1, 1, length + 1);
    near(hpAt(hp.points, .99), maxHp);
    near(hpAt(hp.points, 1), maxHp - counter);
    near(hpAt(hp.points, length + 1), maxHp - length * counter);
    near(hp.at(1).dps, counter);
    near(hp.at(length + 1).dps, damageTimeline(b, target)!.attackDps);
    const idle = reactions(b, 0, 0, length);
    near(idle.at(2).dps, 0);
    near(hpAt(idle.points, length), maxHp);
  }
});

test('reaction cooldowns skip early hits at every rank and resume on the first eligible frame', () => {
  for (const id of ['thorns', 'philae', 'jaksel']) for (let rank = 1; rank <= 10; rank++) {
    const b = build(id, 2, { rank });
    const hit = calculate(b, target);
    const interval = id === 'jaksel' ? .1 : .5;
    const cooldown = id === 'philae' ? 2 : id === 'thorns' ? rank === 10 ? .6 : rank > 7 ? .7 : .8
      : hit.attackInterval * (rank === 10 ? .5 : rank >= 7 ? .6 : rank >= 4 ? .8 : 1);
    const stride = Math.ceil(Math.round(cooldown * 30) / (interval * 30)) * interval;
    const hp = reactions(b, interval, 0, 9);
    near(hp.at(1).dps, hit.damage / stride);
    near(maxHp - hpAt(hp.points, 9), hit.damage * (1 + Math.floor((9 - interval) / stride + 1e-8)));
  }
  const b = build('thorns', 2);
  const hp = reactions(b, .5, 5, 20);
  near(hpAt(hp.points, 4.99) - hpAt(hp.points, 20), calculate(b, target).damage * 16);
});

test('passive counters preserve normal attacks, skip invulnerability and do not reset the enemy cadence', () => {
  const b = build('hsguma', 2);
  const counter = calculate(b, target).damage;
  const basic = calculate({ ...b, skill: 0 }, target);
  const phase = { name: 'target', def: target.def, res: target.res };
  const gap = [{ ...phase, ends: { duration: 1.1 } }, { ...phase, invulnerable: true, ends: { duration: .5 } }, phase];
  const hp = reactions(b, .5, 0, 3, false, gap);
  assert.deepEqual(hp.casts, []);
  near(hp.at(.1).dps, basic.dps! + 2 * counter);
  near(hp.at(1.5).dps, 0);
  near(maxHp - hpAt(hp.points, 3), 5 * counter + basic.damage);
});

test('Czerny gains stacks from Arts hits and detonates with the actual stack count', () => {
  const b = build('pianst', 2, { contacts: 10 });
  const hp = reactions(b, 3, 0, 21);
  assert.equal(hp.at(0).progress?.stacks, 0);
  assert.equal(hp.at(18.5).progress?.stacks, 6);
  const blast = calculate({ ...b, contacts: 6 }, target).damage;
  near(hp.at(18.6).finishDamage!, blast);
  near(hpAt(hp.points, 18.59) - hpAt(hp.points, 18.6), blast);
  assert.equal(hp.at(20).progress?.stacks, 0);
  const repeat = reactions(b, 2, 0, 90, true);
  near(repeat.at(38.6).dps, 6171.2);
  near(repeat.at(88.6).dps, repeat.at(38.6).dps);
  near(repeat.at(88.7).dps, repeat.at(88.6).dps);
});

test('eligible hits during Penance S3 grant no SP and add a separate barrier response', () => {
  const b = build('judge', 3);
  const hp = reactions(b, 1, 0, 80, true);
  assert.deepEqual(hp.casts.map(c => c.start), [20, 69]);
  const active = calculate(b, target);
  const response = active.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.judge')!;
  near(hp.at(22).dps, active.damage / active.attackInterval + response.amount);
});

test('Yu S2 applies the opening once and keeps blocked-target Arts ticks separate from Burn injury', () => {
  const b = build('yu', 2);
  const hp = reactions(b, 0, 0, 1);
  const active = calculate(b, target);
  near(maxHp - hpAt(hp.points, 0), active.damage);
  near(maxHp - hpAt(hp.points, 1), active.damage * 2 + active.effects.find(e => 'key' in e.label && e.label.key === 'effect.aura')!.amount);
});

test('a negative activation limit leaves Blaze the Igniting Spark S3 repeatable', () => {
  const b = build('blaze2');
  const model = damageTimeline(b, target)!;
  const casts = damageCasts(model, 0, 300, true);
  assert.equal(casts.length, 8);
  assert.equal(casts[0].start, 10);
  near(casts[1].start, casts[0].end + 30);
  assert.deepEqual(run(b, 300, true).casts, casts);
});
