import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);
}

function run(id: string, skill: number, activation: number, duration: number, options?: Partial<Build>, maxHp = 1e6) {
  const build = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), skill, stage: 0, ...options });
  const sim = simulateEnemyHp({ build, target, maxHp, activation, duration })!;
  assert.ok(sim, id);
  const model = fullFightDamageTimeline(build, sim.phases, sim)!;
  const at = (t: number) => damageAtTime(model, t, sim.casts);
  const shots = sim.points.flatMap(({ time, hp }, i, points) => i && hp < points[i - 1].hp
    ? [{ time, damage: points[i - 1].hp - hp }] : []);
  return { build, at, shots, model, ...calculate(build, target) };
}

test('Rathalos S Noir Corne earns ATK after five basics and loses just one stack at the end of S2', () => {
  const { at, shots, base } = run('noirc2', 2, 7, 16);
  near(shots[4].damage, base - 400);
  assert.equal(at(5.99).progress?.stacks, 0);
  assert.equal(at(6).progress?.stacks, 1);
  near(shots[5].damage, 7 * (1.8 * base * 1.07 - 400));
  assert.equal(at(8.39).progress?.stacks, 1);
  assert.equal(at(8.4).progress?.stacks, 0);
  near(shots[6].time, 9.6);
  near(shots[11].damage, 1.07 * base - 400);
  const full = run('noirc2', 2, 0, 3, { stage: 3, damageCondition: true });
  near(full.shots[0].damage, 7 * (1.8 * full.base * 1.27 - 400));
  near(full.shots[1].damage, full.base * 1.18 - 400);
});

test('Noir Corne loses only partial progress when attacks are interrupted', () => {
  const { model } = run('noirc2', 0, 0, 20, { elite: 0 });
  const interrupted = { ...model, phases: [
    ...model.phases!.slice(0, 1),
    { start: 10, model, state: 'invulnerable' as const },
    { start: 11, model, state: 'active' as const },
  ] };
  assert.equal(damageAtTime(interrupted, 16.7, []).progress?.stacks, 1);
  assert.equal(damageAtTime(interrupted, 16.8, []).progress?.stacks, 2);
});

test('Lightchaser gains ASPD on each Slow including the return bounce, counting only primary hits for HP', () => {
  const { at, shots, base } = run('halo2', 1, 0, 22, { targetCount: 2 });
  near(shots[0].damage, 2 * 2 * base * .8 * 1.1);
  assert.equal(at(0).progress?.stacks, 3);
  assert.equal(at(1.9).progress?.stacks, 6);
  near(shots[2].time, (57 + 55) / 30);
  assert.equal(at(21).progress?.stacks, 18);
  near(shots[4].damage, 2 * 2 * base * .8 * 1.14);
  const e1 = run('halo2', 1, 0, 12, { elite: 1, targetCount: 3 });
  assert.equal(e1.at(10).progress?.stacks, 12);
  near(e1.shots[0].damage, e1.atk * .8);
});

test('Lightchaser prices her S3 pair and DEC-Y cap, and DEC-X on the ordinary attack clock', () => {
  const { shots, at, base } = run('halo2', 3, 0, 3, { targetCount: 2, stage: 3, talentStacks: 24 });
  near(shots[0].damage, base * 1.7 * .8 * (1.1 + .25));
  assert.equal(at(0).progress?.stacks, 25);
  near(shots[1].damage, base * 1.82 * .8 * (1.1 + .25));
  const basic = run('halo2', 0, 0, 8, { stage: 3, alternateModule: true });
  near(basic.shots[0].damage, basic.base * .8 * 1.1 * 1.12);
  near(basic.shots[2].damage, basic.base * .8 * 1.19 * 1.12);
});

test('Click builds focus before S1, while Kjera S2 adds a fresh drone beside her existing one', () => {
  const click = run('cammou', 1, 3, 30);
  near(click.shots[0].time, 35 / 30);
  near(click.shots[0].damage, click.base * .8 * 1.2);
  near(click.shots[1].damage, click.base * .8 * 1.35);
  near(click.shots[2].damage, click.atk * .8 * 1.5);
  near(click.shots.at(-1)!.damage, click.base * .8 * 2.1);
  const kjera = run('kjera', 2, 3, 6);
  near(kjera.shots[0].damage, kjera.base * 1.1 * .8 * 1.2);
  near(kjera.shots[2].damage, kjera.atk * .8 * (1 + .5 + .2));
  near(kjera.shots[3].damage, kjera.atk * .8 * (1 + .65 + .35));
});

test('Minimalist S2 advances both drone contacts and weights the caster crit only on his hits', () => {
  const { base, shots, at } = run('malist', 2, 3, 5);
  near(shots[2].damage, base * .8 * 2 * (2 * 1.125 + .5 + .65));
  assert.equal(at(3).progress?.stacks, 4);
  near(shots[3].damage, base * .8 * (1.125 + .8));
});

test('Rockrock stops after Overload and Lappland S3 has a single non-stacking one-second aura', () => {
  const rock = run('rockr', 2, 0, 62);
  assert.equal(rock.at(45).dps, 0);
  assert.ok(rock.at(60).dps > 0);
  near(rock.shots.at(-1)!.time, 61.3);
  const lappland = run('whitw2', 3, 0, 41);
  near(lappland.shots.find(s => s.time === 1)!.damage, lappland.atk * .8 * 1.2);
  near(lappland.shots.at(-1)!.time, 40);
  near(lappland.shots.at(-1)!.damage, lappland.atk * .8 * 1.2);
});

test('Goldenglow E0 S1 builds the extra drone from scratch without self-destruction', () => {
  const options = { elite: 0, rank: 1 };
  const warm = run('gdglow', 1, 10, 13, options);
  const skillShots = warm.shots.filter(shot => shot.time >= 10);
  near(skillShots[0].time, 10 + 11 / 30);
  near(skillShots[0].damage, 331.2 * .8 * (1 + 1.1 + .2));
  near(skillShots[1].damage, 331.2 * .8 * (1 + 1.1 + .35));
  const partial = run('gdglow', 1, 3, 5, options);
  near(partial.shots[2].damage, 331.2 * .8 * (1 + .5 + .2));
  const fresh = run('gdglow', 1, 0, 25, options);
  near(fresh.shots[0].damage, 331.2 * .8 * (1 + .2 + .2));
  near(fresh.shots.reduce((sum, shot) => sum + shot.damage, 0), 17831.808);
  near(damagePerActivation(fresh.build, target, fresh)!, 17831.808);
});

test('Goldenglow keeps her original lock and prices explosions per drone and contact', () => {
  const { shots, atk, base } = run('gdglow', 3, 4, 10);
  near(shots[0].damage, base * .95 * 1.2);
  near(shots[3].damage, atk * .95 * (.985 * (.65 + .2 + .2) + .015 * 3 * 3));
  const reset = .985 * .2 + .015 * 3;
  const second = .97 * (.8 + .35 + .35) + .03 * 3 * 3;
  near(shots[4].damage, atk * .95 * (.985 * second + .015 * reset * 3));
  const permanent = run('gdglow', 2, 0, 120, { alternateModule: true, stage: 3, actors: 1 });
  near(permanent.shots[0].damage, permanent.atk * (1 + reset));
  near(permanent.shots.at(-1)!.damage, permanent.damage);
  assert.ok(permanent.at(120).skillActive);
  assert.equal(damageTimeline({ ...permanent.build, variableMode: 1 }, target), null);
});

test('Bellone live rates follow remaining HP even once DEF reduction is capped', () => {
  const { at, shots, base } = run('demetr', 0, 0, 5, { stage: 3, potential: 5, talentHp: 60, talentStacks: 5 }, 10000);
  const packet = base - 400 * .6;
  near(shots[0].damage, packet);
  near(shots[1].damage, packet * (1 + .5 * packet / 10000 / .8));
  near(at(shots[0].time).dps, shots[1].damage * 30 / 23);
});
