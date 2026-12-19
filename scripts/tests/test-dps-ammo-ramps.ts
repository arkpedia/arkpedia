import test from 'node:test';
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
function loss(build: Build, duration: number, activation = 0) {
  const maxHp = 1e7;
  const hp = simulateEnemyHp({ build, target, duration, activation, maxHp })!;
  return maxHp - hp.points.at(-1)!.hp;
}

test('Hunter Basic uses individual loaded shots, no damage during reload and the HUN-X extra cartridge', () => {
  for (const id of ['ray', 'coldst', 'snhunt']) for (const stage of [0, 1]) {
    const b = build(id + ':0', { stage });
    const model = damageTimeline(b, target)!;
    assert.equal(damagePerActivation(b, target, calculate(b, target)), null);
    near(loss(b, 1.6), calculate(b, target).damage);
    const empty = damageAtTime(model, 12.8, []);
    assert.equal(empty.progress?.ammo, 0);
    assert.ok(empty.progress?.reload);
    assert.equal(empty.dps, 0);
    near(loss(b, 14.4), loss(b, 12.8));
    assert.equal(damageAtTime(model, 14.4, []).progress?.ammo, 1 + stage);
  }
});

test('Ray S3 keeps the magazine and same-target stacks through both cast boundaries', () => {
  const b = build('ray:3');
  const model = damageTimeline(b, target)!;
  const casts = damageCasts(model, 10, 80, true);
  assert.deepEqual(casts, [{ start: 10, end: 26 }, { start: 56, end: 72 }]);
  const steps = timelineSteps(model, casts, 80)!;
  const at = (t: number) => damageAtTime(model, t, casts, steps).progress!;
  assert.deepEqual([at(10).ammo, at(10).stacks, at(10).interval], [2, 3, .4]);
  assert.equal(at(12.4).ammo, 8);
  near(loss(b, 12.4, 10), loss(b, 9.6, 10));
  near(loss(b, 12.7, 10) - loss(b, 12.4, 10), 1192 * 1.24 * 1.2 * 3.3 - 400);
  assert.equal(at(26).ammo, 0);
  assert.equal(at(27.6).ammo, 1);
  assert.equal(at(56).ammo, at(55.9).ammo);
  assert.equal(at(56).stacks, 3);
});

test('Ray S1 fires a free round, S2 gains offensive SP only on successful attacks', () => {
  const b = build('ray:1');
  const first = damageAtTime(damageTimeline(b, target)!, 0, 0);
  assert.equal(first.progress?.ammo, 8);
  near(first.openingDamage, 1192 * 1.08 * 1.2 * 4.5 - 400);
  near(loss(b, .1), first.openingDamage);
  near(damagePerActivation(b, target, calculate(b, target))!, first.openingDamage);
  const skill = build('ray:2');
  const model = damageTimeline(skill, target)!;
  assert.deepEqual(damageCasts(model, 0, 90, true), [{ start: 38.4, end: Infinity }]);
  assert.equal(damageTimeline({ ...skill, contacts: 6 }, target), null);
});

test('Executor S3 spends one cartridge between strikes, closes once, and resets on the next cast', () => {
  const b = build('excu2:3', { targetCount: 3 });
  const model = damageTimeline(b, target)!;
  const duration = model.skill!.duration;
  near(loss(b, .3), 777 * 2.8 - 400 + .2 * (777 * 2.86 - 400));
  near(loss(b, duration) - loss(b, 29.1), 777 * (2.8 + .06 * 17) * 2.5 - 400);
  near(3 * loss(b, duration), damagePerActivation(b, target, calculate(b, target))!);
  const casts = damageCasts(model, 0, 120, true);
  assert.equal(casts.length, 2);
  for (const cast of casts) {
    assert.equal(damageAtTime(model, cast.start, casts).progress?.ammo, 17);
    assert.equal(damageAtTime(model, cast.start + .4, casts).progress?.ammo, 16);
  }
});

test('Executor S3 keeps its rounds when the first two releases are blocked by invulnerability', () => {
  const b = build('excu2:3');
  const end = damageTimeline(b, target)!.skill!.duration;
  const maxHp = 1e7;
  const hp = simulateEnemyHp({ build: b, target, activation: 0, duration: end + 3.6, maxHp, fight: [
    { ...target, name: 'Protected', invulnerable: true, ends: { duration: 3 } },
    { ...target, name: 'Exposed' },
  ] })!;
  assert.equal(hp.points.find(p => p.hp < maxHp)?.time, 3.9);
  near(maxHp - hp.points.at(-1)!.hp, loss(b, end));
  const lastShot = hp.points.findLast(p => p.time <= 32.7)!;
  near(lastShot.hp - hp.points.at(-1)!.hp, 777 * (2.8 + .06 * 17) * 2.5 - 400);
});

test('finite magazine skills match full activation HP at every rank with and without modules', () => {
  for (const key of ['ray:3', 'coldst:1', 'coldst:2', 'excu2:1', 'excu2:2', 'excu2:3',
    'ctable:2', 'fuze:1', 'inside:1', 'inside:2', 'rdoc:1', 'skybx:2']) {
    for (const stage of [0, 3]) for (let rank = 1; rank <= 10; rank++) {
      const b = build(key, { stage, rank, contacts: stage ? 8 : 0 });
      const active = calculate(b, target);
      const model = damageTimeline(b, target, active)!;
      assert.ok(model.ramp?.ammoCap, key);
      near(loss(b, model.skill!.duration), damagePerActivation(b, target, active)!, [key, stage, rank].join('/'));
    }
  }
});

test('special magazines match their initial activation through the last release at all ranks', () => {
  for (const key of ['aglna2:3', 'angel2:1', 'angel2:2', 'angel2:3', 'aphris:3', 'ash:2', 'aurora:2', 'blaze2:3',
    'chen2:1', 'chen2:2', 'chen2:3', 'ela:3', 'horn:2', 'jesca2:3', 'kalts2:2', 'lemuen:1', 'lemuen:2',
    'mcnist:1', 'rmixer:2', 'typhon:3', 'veen:3', 'wisdel:3']) {
    for (const stage of [0, 3]) for (let rank = 1; rank <= 10; rank++) {
      const b = build(key, { rank, stage, variableMode: key === 'lemuen:2' || stage ? 1 : 0 });
      const active = calculate(b, target);
      const model = damageTimeline(b, target, active)!;
      assert.ok(model.ramp?.ammoCap, key);
      near(loss(b, model.skill!.duration), damagePerActivation(b, target, active)!, [key, stage, rank].join('/'));
    }
  }
});

test('Ash stun expires, subsequent magazines lose one round, and Aurora freezes every third hit', () => {
  const ash = build('ash:2');
  const model = damageTimeline(ash, target)!;
  near(loss(ash, 3.99), 20 * (624 * 2.5 - 400));
  near(loss(ash, 4) - loss(ash, 3.99), 624 - 400);
  const casts = damageCasts(model, 0, 90, true);
  near(casts[1].end - casts[1].start, 29 * .2 + 1 / 30);
  assert.equal(damageAtTime(model, casts[1].start + .1, casts).progress?.ammo, 29);
  const aurora = build('aurora:2');
  near(loss(aurora, 4.3), 2 * (1673 - 400) + 1673 * 3.3 - 400);
});

test('multi-round attacks consume ammo once per release, independent of targets', () => {
  for (const [key, cost] of [['chen2:3', 2], ['angel2:3', 5], ['veen:3', 3], ['typhon:3', 1]] as const) {
    const b = build(key, { targetCount: 4, damageCondition: true });
    const model = damageTimeline(b, target)!;
    const timing = calculate(b, target).timing!;
    assert.equal(damageAtTime(model, timing.first / 30 + .01, 0).progress?.ammo, timing.ammo - cost, key);
  }
  const horn = build('horn:2');
  const active = calculate(horn, target);
  near(loss(horn, 13), 5 * active.components.Physical);
  const aphris = build('aphris:3');
  const model = damageTimeline(aphris, target)!;
  assert.equal(damageAtTime(model, 2.99, 0).dps, 0);
  near(loss(aphris, 4.79), calculate(aphris, target).damage);
});

test('delayed hits land once, including after skill end', () => {
  for (const s of [1, 2]) {
    const b = build('snhunt:' + s);
    const active = calculate(b, target);
    const model = damageTimeline(b, target)!;
    const casts = damageCasts(model, 0, 2);
    // S1 replaces the next loaded attack. S2 fires immediately.
    const start = s === 1 ? 1.6 : 0;
    assert.equal(casts[0].start, start);
    near(loss(b, start + .09), active.damage);
    near(loss(b, start + .1), damagePerActivation(b, target, active)!);
    assert.equal(damageAtTime(model, start + .1, casts).progress?.ammo, s === 1 ? 7 : 8);
  }
  const bow = build('toddi:2');
  const end = damageTimeline(bow, target)!.skill!.duration;
  near(loss(bow, end), calculate(bow, target).damage * 10 - (1049 * .8 - 400));
  const hp = simulateEnemyHp({ build: bow, target, maxHp: 1e7, activation: 0, duration: 32 })!;
  const impacts = hp.points.filter(p => p.time === 949 / 30);
  near(impacts[0].hp - impacts.at(-1)!.hp, 1049 * .8 - 400);
});

test('Lemuen spends only on aimed S2 shots and bombards a lone S3 target after all locks', () => {
  const normal = damageTimeline(build('lemuen:2'), target)!;
  assert.equal(damageAtTime(normal, 90, 0).progress?.ammo, 7);
  const b = build('lemuen:3');
  const model = damageTimeline(b, target)!;
  assert.equal(loss(b, 2.5), 0);
  near(loss(b, model.skill!.duration), calculate(b, target).damage);
  assert.equal(model.ramp?.finishSequence?.length, 5);
  assert.equal(damageTimeline({ ...b, targetCount: 2 }, target), null);
});

test('Sankta S3 spends ammunition only on incoming attacks', () => {
  const b = build('rmixer:3');
  const model = damageTimeline(b, target)!;
  assert.equal(loss(b, 65), 0);
  const hp = simulateEnemyHp({ build: b, target, hitInterval: 2, activation: 0, duration: 60, maxHp: 1e7 })!;
  near(1e7 - hp.points.at(-1)!.hp, 30 * calculate(b, target).damage);
  near(damageCasts(model, 0, 90, true, 2)[0].end, 68 + 1 / 30);
});

test('Snow Hunter S1 chart ammo and enemy HP use the same loaded shot even during reload', () => {
  const b = build('snhunt:1');
  const model = damageTimeline(b, target)!;
  const active = calculate(b, target);
  for (const repeat of [false, true]) {
    const casts = damageCasts(model, 13.2, 30, repeat);
    const hp = simulateEnemyHp({ build: b, target, maxHp: 1e7, activation: 13.2, duration: 30, repeat })!;
    const shots = hp.points.filter((p, index, all) => index && Math.abs(all[index - 1].hp - p.hp - active.damage) < 1e-6);
    assert.deepEqual(shots.map(p => p.time), repeat ? [6.4, 12.8, 25.6] : [16]);
    assert.deepEqual(casts.map(c => c.start), shots.map(p => p.time));
    assert.equal(damageAtTime(model, shots.at(-1)!.time, casts).progress!.ammo, 0);
  }
});

test('Doc S1 stops after three magazines on a version 8 roster, including a long repeated HP trace', () => {
  const stale = structuredClone(roster.find(p => p.id === 'rdoc')!);
  for (const skill of stale.skills) {
    skill.archive!.modelVersion = 8;
    for (const rank of skill.ranks) delete rank.skill_max_trigger_time;
  }
  const [doc] = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: [stale], enemyIcons: {} }, []);
  const b = normalize({ ...createBuild(doc, 1), skill: 1, stage: 0 });
  const m = damageTimeline(b, target)!;
  const casts = damageCasts(m, 0, 240, true);
  assert.equal(casts.length, 3);
  assert.equal(damageAtTime(m, 118.2, casts).skillActive, false);
  const maxHp = 1e7;
  const hp = simulateEnemyHp({ build: b, target, maxHp, activation: 0, duration: 240, repeat: true })!;
  const total = damagePerActivation(b, target, calculate(b, target))!;
  near(maxHp - hp.points.at(-1)!.hp, 3 * total + (240 - 3 * m.skill!.duration) * m.attackDps);
  for (let rank = 1; rank <= 10; rank++)
    assert.equal(damageCasts(damageTimeline({ ...b, rank }, target)!, 0, 240, true).length, 3);
});

test('deployment and battle limits survive compilation without capping other ammo skills', () => {
  for (const [key, cap] of [['rdoc:1', 3], ['rdoc:2', 3], ['fuze:2', 3], ['blitz:1', 4], ['ash:3', 2],
    ['amiya2:2', 1], ['amiya3:2', 1], ['slent2:3', 2], ['susuro:2', 2]] as const) {
    const b = build(key);
    const skill = b.character.skills.find(s => s.slot === b.skill)!;
    assert.ok(skill.ranks.every(r => r.skill_max_trigger_time === cap), key);
  }
  const fuze = damageTimeline(build('fuze:1'), target)!;
  assert.ok(damageCasts(fuze, 0, 480, true).length > 3);
});

test('Ash stun and physical amplification and Aphrissa startup expire on exact frames at fractional starts', () => {
  const relay = damageTimeline(build('aphris:3'), target)!;
  for (const stage of [0, 2, 3]) {
    const ash = build('ash:2', { stage });
    const active = calculate(ash, target);
    const model = damageTimeline(ash, target)!;
    const duration = stage ? stage + 3 : 4;
    const ordinary = active.atk - target.def;
    for (let tick = 0; tick < 80; tick++) {
      const start = tick / 10;
      const end = (tick + duration * 10) / 10;
      const shots = simulateEnemyHp({ build: ash, target, maxHp: 1e7, activation: start, duration: end + .1 })!.points;
      const boundary = shots.filter(p => Math.abs(p.time - end) < 1e-7);
      near(boundary[0].hp - boundary.at(-1)!.hp, ordinary);
      const cursor = damageAtTime(model, end, start);
      // Stage 3's amplification expires on the last shot in the magazine.
      assert.equal(cursor.progress?.ammo, 30 - duration * 5);
      near(cursor.dps, stage === 3 ? 0 : ordinary / active.attackInterval);
      assert.equal(damageAtTime(relay, start + 2.99, start).dps, 0);
      assert.ok(damageAtTime(relay, (tick + 30) / 10, start).dps > 0);
    }
  }
});
