import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damageTimeline, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
function build(id: string, skill: number, settings: Partial<Build> = {}) {
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...settings });
}
function near(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-6, value + ' != ' + expected);
}
function sample(b: Build, restore: number, maxHp = 1e6, activation = .1) {
  const result = calculate(b, target);
  const run = simulateEnemyHp({ build: b, target, maxHp, activation, duration: 45,
    fight: [{ name: 'Target', def: target.def, res: target.res, restore }] })!;
  const shots = run.points.flatMap(({ hp, time }, i, a) => i && time > 0 && hp < a[i - 1].hp
    ? [{ time, damage: a[i - 1].hp - hp }] : []);
  const model = fullFightDamageTimeline(b, run.phases, run)!;
  const at = (time: number) => damageAtTime(model, time, run.casts);
  return { result, shots, model, at, run };
}

test('Andreana and Provence use opposite strict HP gates, including modules and potential', () => {
  for (const [id, threshold, blocked] of [['cuttle', .5, .49999], ['prove', .8, .80001]] as const) {
    for (const stage of [0, 3]) {
      const b = build(id, 2, { stage, potential: 6, moduleTalentActive: true, moduleActive: true });
      const { result, shots } = sample(b, threshold);
      near(shots[0].damage, result.primaryDamage);
      near(shots[0].time, .1 + result.timing!.first / 30);
      const idle = sample(b, blocked);
      near(idle.at(1).dps, 0);
      assert.ok(idle.shots[0].time > idle.run.casts[0].end);
      if (id === 'cuttle') assert.ok(shots[1].time > idle.run.casts[0].end);
      else near(shots[1].damage, result.primaryDamage);
      const manual = damageTimeline(b, target)!;
      near(damageAtTime(manual, 1, 0).dps, result.dps!);
    }
  }
});

test('S2 eligibility is rechecked after each form change and during subsequent activations', () => {
  const buildProvence = build('prove', 2);
  const run = simulateEnemyHp({ build: buildProvence, target, maxHp: 1e6, duration: 120, activation: 0, repeat: true,
    fight: [{ name: 'Healthy', ...target, ends: { duration: 45 } },
      { name: 'Injured', ...target, restore: .75 }] })!;
  const model = fullFightDamageTimeline(buildProvence, run.phases, run)!;
  assert.deepEqual(run.casts, [{ start: 30, end: 65 }, { start: 95, end: 130 }]);
  near(damageAtTime(model, 35, run.casts).dps, 0);
  near(damageAtTime(model, 47, run.casts).dps, calculate(buildProvence, target).dps!);
  near(damageAtTime(model, 96, run.casts).dps, calculate(buildProvence, target).dps!);
});

test('Dusk scales only the tracked enemy below half HP, at all skill ranks', () => {
  for (let rank = 1; rank <= 10; rank++) {
    const b = build('dusk', 2, { rank, targetCount: 3, damageCondition: true, stage: 3 });
    const { at, result, shots } = sample(b, .5);
    const scale = rank <= 3 ? 1.15 : rank <= 6 ? 1.2 : rank === 7 ? 1.25 : 1.3;
    near(shots[0].damage, result.primaryDamage);
    near(shots[1].damage, result.primaryDamage * scale);
    near(at(.2).dps, (2 + scale) * result.primaryDamage / result.attackInterval);
    near(damageAtTime(damageTimeline(b, target)!, .2, 0).dps, result.dps!);
  }
  // A fractional Arts packet must not tip an exact 50% result below it.
  const edge = sample(build('dusk', 2), 1, 2549.44);
  near(edge.at(.2).dps, edge.result.dps!);
});

test('Pramanix and Shamare use the unamplified Fragile talent on Basic attacks and keep the manual selection without HP', () => {
  for (const [id, elite, bonus] of [['slbell', 1, .18], ['slbell', 2, .33], ['vodfox', 0, .13],
    ['vodfox', 1, .23], ['vodfox', 2, .33]] as const) {
    const basic = sample(build(id, 0, { elite, potential: 5 }), .4);
    near(basic.shots[0].damage, basic.result.primaryDamage);
    near(basic.shots[1].damage, basic.result.primaryDamage * (1 + bonus));
    const b = build(id, 1, { elite, potential: 5, targetCount: 2, damageCondition: true });
    const { result, shots, model, at } = sample(b, .4);
    const plain = calculate({ ...b, damageCondition: false }, target);
    near(shots[0].damage, plain.primaryDamage);
    near(shots[1].damage, result.primaryDamage);
    near(damageAtTime(damageTimeline(b, target)!, .5, 0).dps, result.dps!);
    near(at(.6).dps, result.dps!);
    if (id === 'vodfox') assert.equal(damageCasts(model, 0, 120, true).length, 1);
  }
});
