import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { chartControls } from '../../lib/dps/controls';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { utilityKind } from '../../lib/dps/utilitySkills';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
const maxHp = 1e7;
function build(id: string, skill = 1, options?: Partial<Build>) {
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
}
const near = (left: number, right: number) => assert.ok(Math.abs(left - right) < .00001, left + ' vs ' + right);
function run(b: Build, activation: number, duration = 100, repeat = false) {
  const model = damageTimeline(b, target)!;
  const casts = damageCasts(model, activation, duration, repeat, 2);
  const steps = timelineSteps(model, casts, duration);
  const hp = simulateEnemyHp({ build: b, target, maxHp, activation, duration, repeat, hitInterval: 2 })!;
  assert.deepEqual(casts, hp.casts, b.operator);
  const hits = hp.points.filter((p, i) => i && p.hp < hp.points[i - 1].hp).map(p => p.time);
  return { casts, hits, at: (t: number) => damageAtTime(model, t, casts, steps) };
}

test('utility snapshots keep the Basic source distinct from direct activation damage and support manual overrides', () => {
  const counts = { pause: 0, continue: 0, personal: 0 };
  for (const p of profiles) for (const skill of p.skills) {
    const b = build(p.id, skill.slot);
    const kind = utilityKind(b);
    if (!kind) continue;
    counts[kind]++;
    const result = calculate(b, target);
    assert.equal(result.available, true, p.name);
    assert.ok(result.dps! > 0, p.name);
    assert.equal(damagePerActivation(b, target, result), null, p.name);
    assert.ok(!chartControls([b], target).metrics.includes('totalSkillDamage'), p.name);
    const override = { ...b, customDamage: { percent: 200, type: 'True' as const, hits: 2 } };
    const manual = calculate(override, target);
    assert.ok(manual.custom, p.name);
    near(manual.damage, manual.base * 4);
    assert.equal(damageTimeline(override, target), null);
    if (kind !== 'personal') {
      const basic = calculate({ ...b, skill: 0 }, target);
      near(result.damage, basic.damage);
      near(result.dps!, basic.dps!);
    }
  }
  assert.deepEqual(counts, { pause: 12, continue: 34, personal: 6 });
});

test('all twelve channels stop outgoing attacks at every rank, then resume only after an ordinary interval', () => {
  for (const key of ['bison:2','cathy:2','chilc:1','skgoat:2','elysm:1','elysm:2','zebra:2','jcinta:1','myrtle:1','robrta:2','sleach:1','wanqin:1']) {
    const [id, slot] = key.split(':');
    for (let rank = 1; rank <= 10; rank++) {
      const b = build(id, Number(slot), { rank });
      const active = calculate(b, target);
      const { at, hits, casts } = run(b, 4.1, 60);
      const duration = b.character.skills[b.skill - 1].ranks[rank - 1].duration;
      assert.deepEqual(casts, [{ start: 4.1, end: 4.1 + duration }]);
      near(at(4).dps, active.dps!);
      assert.equal(at(4.1).paused, true, key);
      near(at(4.1).dps, 0);
      near(at(4.1 + duration - .01).dps, 0);
      near(at(4.1 + duration).dps, active.dps!);
      near(hits.find(t => t >= 4.1)!, 4.1 + duration + active.attackInterval);
    }
  }
});

test('offensive SP waits through Lockpicks and keeps the last charging hit, while a flag channel recovers with time', () => {
  const lock = run(build('chilc'), 0, 30, true);
  assert.deepEqual(lock.casts, [{ start: 0, end: 3 }, { start: 13, end: 16 }, { start: 26, end: 29 }]);
  assert.deepEqual(lock.hits.slice(8, 11), [12, 13, 17]);
  const flag = run(build('myrtle'), 5, 45, true);
  assert.deepEqual(flag.casts, [{ start: 9, end: 17 }, { start: 39, end: 47 }]);
});

test('all 34 ordinary attack timelines keep the scheduled hit at either cast boundary, including repeats', () => {
  for (const p of profiles) for (const skill of p.skills) {
    const b = build(p.id, skill.slot);
    if (utilityKind(b) !== 'continue') continue;
    for (const repeat of [false, true]) {
      const active = calculate(b, target);
      const { hits, casts, at } = run(b, active.attackInterval, 90, repeat);
      const period = Math.round(active.attackInterval * 30);
      const expected = Array.from({ length: Math.floor(90 * 30 / period) }, (_, i) => (i + 1) * period / 30);
      assert.deepEqual(hits, expected, p.name);
      for (const { start, end } of casts)
        for (const t of [start, start + .1, end]) near(at(t).dps, active.dps!);
    }
  }
});

test('Shirayuki S1 keeps splash in group damage without multiplying primary HP loss', () => {
  const b = build('yuki', 1, { targetCount: 5 });
  const single = { ...b, targetCount: 1 };
  const compare = (build: Build) => simulateEnemyHp({ build, target, maxHp, activation: 0, duration: 25 })!.points.at(-1)!.hp;
  near(compare(b), compare(single));
  near(run(b, 0).at(5).dps, 5 * run(single, 0).at(5).dps);
});
