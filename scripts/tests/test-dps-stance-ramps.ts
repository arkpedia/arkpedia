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
const maxHp = 1_000_000;
function build(id: string, skill = 3, options?: Partial<Build>) {
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
}
const phase = { name: 'target', def: target.def, res: target.res };
const hits = (run: NonNullable<ReturnType<typeof simulateEnemyHp>>) =>
  run.points.filter((point, index, all) => index && point.hp < all[index - 1].hp);
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < .00001, actual + ' != ' + expected);

test('one designated trap or retaliation cannot generate normal hits or recast on recovery', () => {
  for (const [id, slot] of [['doroth', 1], ['robin', 2], ['oxi', 2], ['wulfen', 2]] as const) {
    const b = build(id, slot);
    const active = calculate(b, target);
    const model = damageTimeline(b, target, active)!;
    const options = { build: b, target, maxHp, activation: 5, duration: 120, repeat: true };
    const run = simulateEnemyHp(options)!;
    assert.equal(model.attackDps, 0);
    assert.equal(model.ramp?.manualTrigger, true);
    assert.equal(damagePerActivation(b, target, active), null);
    assert.deepEqual(hits(run).map(p => p.time), [5]);
    near(maxHp - run.points.at(-1)!.hp, active.primaryDamage);
    const casts = damageCasts(model, 5, 120, true);
    const steps = timelineSteps(model, casts, 120);
    assert.deepEqual(casts, run.casts);
    near(damageAtTime(model, 5, casts, steps).dps, active.damage);
    for (const t of [4.9, 6, 50]) assert.equal(damageAtTime(model, t, casts, steps).dps, 0);
    const blocked = simulateEnemyHp({ ...options, fight: [{ ...phase, ends: { duration: 6 }, invulnerable: true }, phase] })!;
    assert.equal(hits(blocked).length, 0);
    const full = fullFightDamageTimeline(b, blocked.phases, blocked)!;
    assert.equal(damageAtTime(full, 5, blocked.casts).dps, 0);
  }
});

test('deployment hits ignore the selected start, count whole Skadi attacks and return to basics', () => {
  for (let rank = 1; rank <= 10; rank++) {
    const b = build('skadi', 2, { rank });
    const active = calculate(b, target);
    const model = damageTimeline(b, target, active)!;
    const run = simulateEnemyHp({ build: b, target, maxHp, activation: 5, duration: 60, repeat: true })!;
    const end = model.skill!.duration;
    assert.deepEqual(run.casts, [{ start: 0, end }]);
    const count = hits(run).filter(p => p.time < end).length;
    if (rank === 7) assert.equal(count, 17);
    near(damagePerActivation(b, target, active)!, count * active.damage);
    near(damageAtTime(model, end, run.casts).dps, model.attackDps);
  }
  const run = simulateEnemyHp({ build: build('phatom'), target, maxHp, activation: 15, duration: 30, repeat: true })!;
  assert.equal(run.casts.length, 1);
  assert.equal(hits(run)[0].time, 0);
  assert.ok(hits(run)[1].time < 2);
});

test('permanent stances stay active after one switch and preserve the pre-skill attack clock', () => {
  for (const id of ['f12yin', 'strong', 'hodrer', 'nothin']) {
    const b = build(id, 2);
    const model = damageTimeline(b, target)!;
    const casts = damageCasts(model, 20, 120, true);
    assert.deepEqual(casts, [{ start: id === 'strong' ? 8 : 20, end: Infinity }]);
    const run = simulateEnemyHp({ build: b, target, maxHp, activation: 20, duration: 120, repeat: true })!;
    assert.deepEqual(run.casts, casts);
    assert.ok(hits(run).some(p => p.time < casts[0].start));
    assert.ok(hits(run).some(p => p.time > 115));
    near(damageAtTime(model, 90, casts).dps, calculate(b, target).dps!);
  }
  assert.equal(damageTimeline(build('nothin', 2, { contacts: 2 }), target), null);
});

test('Marcille channels before the first hit and consumes only available Mana', () => {
  for (let rank = 1; rank <= 10; rank++) {
    for (const skill of [1, 2]) {
      const b = build('marcil', skill, { rank });
      const m = damageTimeline(b, target)!;
      const run = simulateEnemyHp({ build: b, target, maxHp, activation: 0, duration: 90, repeat: true })!;
      assert.equal(run.casts.length, 1);
      const onset = skill === 1 ? 1.5 : 22;
      assert.equal(hits(run)[0].time, onset);
      const steps = timelineSteps(m, run.casts, 90);
      assert.equal(damageAtTime(m, onset - .1, run.casts, steps).dps, 0);
      near(damageAtTime(m, onset, run.casts, steps).dps, calculate(b, target).dps!);
      if (skill === 1) assert.equal(hits(run).filter(p => p.time < run.casts[0].end).length, 12);
      else assert.equal(run.casts[0].end, Infinity);
    }
  }
});

test('Provence checks remaining HP before each hit and respects the selected fallback', () => {
  const b = build('prove', 1, { contacts: 3 });
  const first = calculate({ ...b, contacts: 0 }, target).primaryDamage;
  const maxHp = 4 * first;
  const run = simulateEnemyHp({ build: b, target, maxHp, activation: 5, duration: 30 })!;
  const impacts = hits(run);
  near(maxHp - impacts[0].hp, first);
  near(impacts[0].hp - impacts[1].hp, calculate({ ...b, contacts: 1 }, target).primaryDamage);
  near(damageAtTime(damageTimeline(b, target)!, 0, []).dps, calculate(b, target).dps!);
});

test('Cairn pulses on completed seconds and includes the boundary tick before the barrier ends', () => {
  const b = build('cairn', 2);
  const run = simulateEnemyHp({ build: b, target, maxHp, activation: 5, duration: 30 })!;
  const active = calculate(b, target);
  assert.deepEqual(hits(run).map(p => p.time), Array.from({ length: 10 }, (_, i) => 6 + i));
  near(maxHp - run.points.at(-1)!.hp, damagePerActivation(b, target, active)!);
  const model = damageTimeline(b, target, active)!;
  near(damageAtTime(model, 5, run.casts).dps, active.primaryDamage);
  assert.equal(damageAtTime(model, 15, run.casts).dps, 0);
});
