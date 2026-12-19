import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profile = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]).find(p => p.id === 'surtr')!;
const target = { ...initialTarget, res: 50 };
function near(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-6, value + ' != ' + expected);
}
function twilight(settings: Partial<Build> = {}) {
  const build = normalize({ ...createBuild(profile, 1), stage: 0, skill: 3, ...settings });
  const result = calculate(build, target);
  const run = simulateEnemyHp({ build, target, duration: 55, activation: 0, maxHp: 1e6 })!;
  const model = fullFightDamageTimeline(build, run.phases, run)!;
  const at = (time: number) => damageAtTime(model, time, run.casts);
  const shots = run.points.flatMap(({ hp, time }, i, points) => i && hp < points[i - 1].hp
    ? [{ frame: Math.round(time * 30), damage: points[i - 1].hp - hp }] : []);
  return { result, model, at, shots, end: run.casts[0].end };
}

test('Surtr S3 startup, fractional drain, lethal protection and forced retreat across all ranks', () => {
  for (let rank = 1; rank <= 10; rank++) {
    const { result, model, at, shots, end } = twilight({ rank });
    near(at(.5).progress!.selfHp!, 2916);
    near(at(.5).dps, 0);
    near(at(.6).progress!.selfHp!, 7916);
    // After 10 ticks, sum of the 0..9 steps at a 0.2-second cadence.
    near(at(2.6).progress!.selfHp!, 7916 * (1 - 45 * .2 * .2 * .2 / 60));
    assert.ok(at(25).progress!.selfHp! > 1);
    near(at(25.2).progress!.selfHp!, 1);
    near(end, 33.2);
    near(shots[0].frame, 18 + Math.round(38 * 12 / 40));
    near(shots[0].damage, result.atk * .7);
    near(shots.at(-1)!.frame, 979);
    assert.equal(at(end).retreated, true);
    near(at(end).dps, 0);
    assert.equal(damageCasts(model, 0, 120, true).length, 1);
  }
});

test('Remnant Ash potential and AFT-Y upgrade change only the protected cycles', () => {
  near(twilight({ potential: 3 }).end, 34.2);
  for (const stage of [2, 3]) for (const potential of [1, 3]) {
    const settings = { alternateModule: true, stage, potential };
    const { end, shots, at } = twilight(settings);
    const manual = twilight({ ...settings, moduleTalentActive: true });
    assert.deepEqual(manual.shots, shots);
    near(end, 25.2 + (stage === 3 ? 9 : 8) + (potential === 3 ? 1 : 0));
    const fast = stage === 3 ? 29 : 31;
    near(at(24).progress!.interval, 38 / 30);
    near(at(27).progress!.interval, fast / 30);
    near(shots[19].frame, 751);
    near(shots[20].frame, 778 + Math.round(fast * 12 / 40));
    near(shots[21].frame - shots[20].frame, fast);
    assert.ok(shots.at(-1)!.frame < end * 30);
  }
});
