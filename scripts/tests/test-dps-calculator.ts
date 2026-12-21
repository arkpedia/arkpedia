import archive from '../../config/dps-profiles.json';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculate,
  buildTargetLimit,
  createBuild as buildFromProfile,
  type Profile,
  initialTarget,
  buildConditions,
  buildLabel,
  mitigate,
  normalize,
} from '../../lib/dps/calculator';
import { deploymentSequence } from '../../lib/dps/deployment';
import { firstBurst, fallout } from '../../lib/dps/breakpoints';
import { elements } from '../../lib/dps/sources';
import { chartControls, targetControls } from '../../lib/dps/controls';
import { healingDuration, healingForTargets, healingMeasures } from '../../lib/dps/healing';
import { damageBasis, dpsLabel } from '../../lib/dps/damageLabels';
import { inEnglish } from '../../lib/dps/strings';
import { damageAtTime, damageCasts, damageTimeline, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import type { EnemyFightPhase } from '../../lib/dps/enemyFightPhases';
import { frame } from '../../lib/dps/skillCasts';
import { hpAt, patriotAttack, patriotFight, simulateSurvival, type Defense } from '../../lib/dps/survival';
import { calculatorRosterVersion, loadDpsCatalogue, mergeCalculatorProfiles, survivalRosterVersion, type PatriotStances, type SurvivalRoster } from '../../lib/dps/survivalRoster';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';
const profiles = archive.operators as unknown as Profile[];
const createBuild = (id: string, number: number) =>
  buildFromProfile(profiles.find((p) => p.id === id)!, number);
const dummy = { ...initialTarget, def: 0, res: 0 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.00001, a + ' vs ' + b);

const fullProfiles = () => mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} }, profiles);

test('every archived operator skill and rank reaches the calculator alongside reviewed models', () => {
  const roster = fullProfiles();
  const byId = new Map(roster.map(p => [p.id, p]));
  for (const op of getAllOperators()) {
    if (!op.internalName || !op.stats?.phases.length) continue;
    const p = byId.get(op.internalName.split('_').at(-1)!)!;
    assert.ok(p, op.name);
    for (const [index, skill] of getSkillList(op).entries()) {
      const entry = p.skills.find(s => s.slot === index + 1);
      assert.ok(entry, op.name + ' S' + (index + 1));
      assert.equal(entry.archive?.descriptions.length, skill.levels.length);
      assert.equal(entry.ranks.length, skill.levels.length);
    }
  }
  const ulpianus = byId.get('ulpia')!;
  assert.deepEqual(ulpianus.skills.map(s => s.slot), [1, 2, 3]);
  assert.equal(ulpianus.skills[2].useArchiveAction, undefined);
  assert.equal(buildFromProfile(byId.get('svash2')!, 1).skill, 2);
});

test('multi-target damage respects rank caps, separate splash packets and single-target bonuses', () => {
  const roster = fullProfiles();
  const build = (id: string, slot: number) => ({ ...buildFromProfile(roster.find(p => p.id === id)!, 1), skill: slot });
  const slash = build('svrash', 3);
  const one = calculate(slash, initialTarget);
  const six = calculate({ ...slash, targetCount: 50 }, initialTarget);
  assert.equal(buildTargetLimit(slash).maximum, 6);
  near(one.primaryDamage, Math.max(one.atk * 0.05, one.atk - initialTarget.def));
  assert.equal(six.targetCount, 6);
  near(six.damage, one.damage * 6);
  near(six.dps!, one.dps! * 6);

  const ignition = build('amgoat', 2);
  const splash = calculate({ ...ignition, targetCount: 3 }, initialTarget);
  near(splash.primaryDamage, 735 * 1.14 * 1.85 * .85 * 2);
  near(splash.damage, splash.primaryDamage + 2 * 735 * 1.14 * 1.85 * .80);
  near(calculate(ignition, { ...initialTarget, res: 80 }).damage, 735 * 1.14 * 1.85 * .4 * 2);
  assert.equal(splash.dps, null);
  const volcano = calculate({ ...build('amgoat', 3), targetCount: 9 }, initialTarget);
  assert.equal(volcano.targetCount, 6);
  assert.equal(volcano.attackInterval, 0.5);

  const bombs = build('cqbw', 3);
  assert.equal(buildTargetLimit(bombs).clustered, true);
  near(calculate({ ...bombs, targetCount: 6 }, initialTarget).damage, calculate(bombs, initialTarget).damage * 4 * 6);

  const surtr = build('surtr', 2);
  near(calculate(surtr, dummy).primaryDamage / calculate({ ...surtr, targetCount: 2 }, dummy).primaryDamage, 1.6);
  assert.equal(buildTargetLimit(build('popka', 1)).maximum, 2);
});

test('group DPS and an enemy HP bar use the same attacks with different target totals', () => {
  const profile = fullProfiles().find(p => p.id === 'svrash')!;
  const build = { ...buildFromProfile(profile, 1), skill: 3, targetCount: 6 };
  const one = { ...build, targetCount: 1 };
  const setup = { target: initialTarget, maxHp: 1_000_000, activation: 0, duration: 20 };
  const timeline = damageTimeline(build, initialTarget)!;
  near(timeline.skill!.dps, damageTimeline(one, initialTarget)!.skill!.dps * 6);
  assert.deepEqual(simulateEnemyHp({ ...setup, build })!.points, simulateEnemyHp({ ...setup, build: one })!.points);
  const ulpianus = buildFromProfile(fullProfiles().find(p => p.id === 'ulpia')!, 1);
  const groupAnchor = damageTimeline({ ...ulpianus, targetCount: 5 }, initialTarget)!;
  const singleAnchor = damageTimeline(ulpianus, initialTarget)!;
  near(groupAnchor.opening!.damage, singleAnchor.opening!.damage * 5);
  near(groupAnchor.skill!.dps, singleAnchor.skill!.dps * 2);
});

test('unmodeled actions require explicit damage values before entering the comparison', () => {
  const p = fullProfiles().find(p => p.name === 'Flametail')!;
  const build = { ...buildFromProfile(p, 1), skill: 1 };
  const unknown = calculate(build, initialTarget);
  assert.equal(unknown.available, false);
  assert.equal(unknown.dps, null);
  const configured = { ...build, customDamage: { type: 'Arts', percent: 200, hits: 2 }, targetCount: 3 } as const;
  const r = calculate(configured, initialTarget);
  near(r.damage, mitigate(r.base * 2, 'Arts', initialTarget) * 6);
  assert.equal(r.custom, true);
  assert.equal(damageTimeline(configured, initialTarget), null);
});

test('Survival uses the bundled roster until published content understands event recovery', async t => {
  const path = '/dps-survival.json';
  const published = 'https://catalogue.example' + path;
  const bundled = { version: survivalRosterVersion, enemies: [], operators: [] } satisfies SurvivalRoster;
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url === published ? { enemies: [], operators: [] } : bundled));
  const result = await loadDpsCatalogue<SurvivalRoster>(published, path, new AbortController().signal,
    roster => roster.version === survivalRosterVersion);
  assert.deepEqual(result, bundled);
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [published, path]);
});

test('Ulpianus recharges after his active window and applies each anchor throw to HP', () => {
  const build = createBuild('ulpia', 1);
  const timeline = damageTimeline(build, initialTarget)!;
  const casts = damageCasts(timeline, 0, 120, true);
  assert.deepEqual(casts, [{ start: 5, end: 30 }, { start: 55, end: 80 }, { start: 105, end: 130 }]);
  assert.equal(damageCasts(timeline, 10, 120, true)[1].start, 60);
  near(damageAtTime(timeline, 54.9, casts).dps, timeline.attackDps);
  near(damageAtTime(timeline, 55, casts).openingDamage, 9098.24);
  const fight = simulateEnemyHp({ build, target: initialTarget, maxHp: 1_000_000, activation: 0, duration: 120, repeat: true })!;
  assert.deepEqual([...fight.openingHits.keys()], [5, 55, 105]);
  const secondCast = fight.points.filter(point => point.time === 55);
  near(secondCast[0].hp - secondCast[1].hp, 9098.24);
});

test('automatic casts use deployment SP and respect the activation limit', () => {
  const timeline = damageTimeline(createBuild('ulpia', 1), initialTarget)!;
  const automatic = { ...timeline, recovery: { ...timeline.recovery!, automatic: true, limit: 2 } };
  assert.deepEqual(damageCasts(automatic, 40, 120, true).map(cast => cast.start), [5, 55]);
});

test('Offensive Recovery uses the build attack interval and spends a separate attack on an empowered volley', () => {
  const build = { ...createBuild('angel', 1), skill: 1 };
  const timeline = damageTimeline(build, dummy)!;
  const interval = frame(timeline.attackInterval);
  assert.equal(timeline.recovery?.kind, 'attack');
  const casts = damageCasts(timeline, 20, 15, true);
  assert.deepEqual(casts.slice(0, 2).map(cast => frame(cast.start)), [5 * interval, 10 * interval]);
  const first = casts[0].start;
  near(damageAtTime(timeline, first, casts).openingDamage, calculate(build, dummy).damage);
  const fight = simulateEnemyHp({ build, target: dummy, maxHp: 100_000, duration: 15, activation: 0, repeat: true })!;
  const skillHit = timeline.opening!.damage;
  const normalHit = calculate({ ...build, skill: 0 }, dummy).damage;
  near(hpAt(fight.points, 15), 100_000 - 15 * timeline.attackDps - casts.length * (skillHit - normalHit));
});

test('manually activated Offensive Recovery uses initial SP and respects earliest cast', () => {
  const timeline = damageTimeline({ ...createBuild('chen', 1), skill: 2 }, dummy)!;
  const interval = frame(timeline.attackInterval);
  const casts = damageCasts(timeline, 2, 60, true);
  assert.deepEqual(casts.slice(0, 2).map(cast => frame(cast.start)), [60, Math.floor(60 / interval) * interval + 20 * interval]);
});

test('Defensive Recovery uses incoming hits for next-attack and permanent skills', () => {
  const caleido = damageTimeline({ ...createBuild('caledo', 1), skill: 1 }, dummy)!;
  assert.equal(caleido.recovery?.kind, 'hit');
  const firstCast = (seconds: number) => damageCasts(caleido, 0, 60, true, seconds)[0].start;
  assert.deepEqual(damageCasts(caleido, 0, 60, true, 0), []);
  assert.ok(firstCast(1) > 3);
  assert.ok(firstCast(2) > 6);
  assert.ok(firstCast(2) > firstCast(1));
  assert.ok(damageCasts(caleido, 0, 60, true, 1).length > damageCasts(caleido, 0, 60, true, 2).length);
  const hoshiguma = damageTimeline({ ...createBuild('hsgma2', 2), skill: 1 }, dummy)!;
  assert.deepEqual(damageCasts(hoshiguma, 0, 90, true, 2), [{ start: 30, end: Infinity }]);
});

test('the enemy HP simulation shares recovery timing through active and invulnerable phases', () => {
  const original = createBuild('ulpia', 1);
  const build = { ...original, character: { ...original.character, skills: original.character.skills.map(skill => ({
    ...skill, eventRecovery: { kind: 'hit' as const, automatic: false },
    ranks: skill.ranks.map(rank => ({ ...rank, initialSp: 0, sp: 2, duration: 5 })),
  })) } };
  const fight: EnemyFightPhase[] = [
    { name: 'First form', ...dummy, ends: { duration: 2 } },
    { name: 'Revival', ...dummy, invulnerable: true, ends: { duration: 4 } },
    { name: 'Second form', ...dummy },
  ];
  const run = simulateEnemyHp({ build, target: dummy, fight, maxHp: 100_000, duration: 15,
    activation: 0, repeat: true, hitInterval: 1 })!;
  assert.deepEqual(run.casts, [{ start: 6, end: 11 }, { start: 12, end: 17 }]);
  assert.deepEqual([...run.openingHits.keys()], [6, 12]);
  const timeline = fullFightDamageTimeline(build, run.phases)!;
  assert.deepEqual(damageCasts(timeline, 0, 15, true, 1), run.casts);
  near(hpAt(run.points, 2), hpAt(run.points, 4));
});

test('Ulpianus S3 plots a mitigated opening hit separately from skill and normal attack DPS', () => {
  const build = createBuild('ulpia', 1);
  const timeline = damageTimeline(build, initialTarget)!;
  assert.equal(timeline.skill?.duration, 25);
  near(timeline.opening!.damage, 9098.24);
  near(damageAtTime(timeline, 4.9, 5).dps, 499.6);
  near(damageAtTime(timeline, 5, 5).dps, 11312.8);
  near(damageAtTime(timeline, 6, 5).dps, 2214.56);
  near(damageAtTime(timeline, 29.9, 5).dps, 2214.56);
  near(damageAtTime(timeline, 30, 5).dps, 499.6);

  const armored = damageTimeline(build, { ...initialTarget, def: 517 })!;
  near(armored.opening!.damage, 8981.24);
  near(damageAtTime(armored, 6, 5).dps, 2167.76);
  near(damageAtTime(armored, 30, 5).dps, 452.8);
});

test('damage timelines use RES for Arts, handle retreat and omit healing or unknown skill windows', () => {
  const amiya = createBuild('amiya', 1);
  const chant = damageTimeline({ ...amiya, skill: 1 }, initialTarget)!;
  const noRes = damageTimeline({ ...amiya, skill: 1 }, { ...initialTarget, res: 0 })!;
  near(chant.skill!.dps, noRes.skill!.dps * 0.8);
  const chimera = damageTimeline({ ...amiya, skill: 3 }, initialTarget)!;
  assert.equal(damageAtTime(chimera, 35, 5).retreated, true);
  assert.equal(damageAtTime(chimera, 35, 5).dps, 0);
  assert.equal(damageTimeline(createBuild('susuro', 2), initialTarget), null);
  assert.equal(damageTimeline(createBuild('blaze2', 3), initialTarget)?.ramp?.ammoCap, 25);
});

test('Patriot’s damage timeline switches defenses and blocks damage without resetting the skill clock', () => {
  const fight: EnemyFightPhase[] = [
    { name: 'Marching', def: 2100, res: 90, ends: { hpRatio: 0 } },
    { name: 'Revival', def: 2100, res: 90, invulnerable: true, ends: { duration: 60 } },
    { name: 'Ruination', def: 700, res: 45, invulnerable: true, restore: 1, ends: { duration: 15 } },
    { name: 'Ruination', def: 700, res: 45 },
  ];
  const build = createBuild('ulpia', 1);
  const setup = { build, fight, target: initialTarget, maxHp: 45000, activation: 5, duration: 120 };
  const { phases, points } = simulateEnemyHp({ ...setup, manual: 12.1 })!;
  assert.equal(hpAt(points, 13), 0);
  assert.deepEqual(phases.map(phase => [phase.start, phase.name, phase.state]), [
    [0, 'Marching', 'active'], [12.1, 'Revival', 'invulnerable'], [72.1, 'Ruination', 'invulnerable'], [87.1, 'Ruination', 'active'],
  ]);
  const ulpianus = fullFightDamageTimeline(build, phases)!;
  near(damageAtTime(ulpianus, 5, 5).openingDamage, 7398.24);
  near(damageAtTime(ulpianus, 12, 5).dps, 1534.56);
  assert.equal(damageAtTime(ulpianus, 12.1, 5).dps, 0);
  assert.equal(damageAtTime(ulpianus, 72.1, 5).dps, 0);
  near(damageAtTime(ulpianus, 87.1, 5).dps, 379.6);
  near(damageAtTime(ulpianus, 87.1, 87.1).openingDamage, 8798.24);
  const blocked = damageAtTime(ulpianus, 87.1, 86.9);
  near(blocked.dps, 2094.56);
  assert.equal(blocked.openingDamage, 0);
  assert.equal(blocked.skillActive, true);

  const amiya = { ...createBuild('amiya', 2), skill: 1 };
  const arts = fullFightDamageTimeline(amiya, phases)!;
  near(damageAtTime(arts, 5, 5).dps, calculate(amiya, phases[0].target).dps!);
  near(damageAtTime(arts, 87.1, 87.1).dps, calculate(amiya, phases[3].target).dps!);

  const automatic = simulateEnemyHp(setup)!;
  const marchingEnds = 5 + (45000 - 5 * 32.98 - 7398.24) / 1534.56;
  near(automatic.phases[1].start, marchingEnds);
  near(hpAt(automatic.points, 5), 37436.86);
  near(hpAt(automatic.points, marchingEnds + 1), 0);
  near(hpAt(automatic.points, automatic.phases[2].start), 45000);
  const short = simulateEnemyHp({ ...setup, duration: 60 })!;
  assert.deepEqual(short.phases.map(phase => phase.name), ['Marching', 'Revival']);

  const openingEndsMarching = simulateEnemyHp({ ...setup, maxHp: 5000 })!;
  assert.equal(openingEndsMarching.phases[1].start, 5);
  near(openingEndsMarching.openingDamage!, 7398.24);
  assert.equal(hpAt(openingEndsMarching.points, 5), 0);
});

test('enemy HP uses one health bar by default and carries HP through a threshold form', () => {
  const build = { ...createBuild('ulpia', 1), skill: 0 };
  const fixed = { build, target: dummy, activation: 5, duration: 20, maxHp: 6596 };
  const single = simulateEnemyHp(fixed)!;
  near(hpAt(single.points, 5), 3298);
  near(single.defeatedAt!, 10);
  const fight: EnemyFightPhase[] = [
    { name: 'First form', def: 0, res: 0, ends: { hpRatio: 0.5 } },
    { name: 'Second form', def: 1000, res: 0 },
  ];
  const phased = simulateEnemyHp({ ...fixed, fight })!;
  near(phased.phases[1].start, 5);
  near(hpAt(phased.points, 5), 3298);
  near(phased.defeatedAt!, 5 + 3298 / 259.6);
});

test('survival uses the damage type and resolves a lethal hit before a simultaneous heal', () => {
  const defender: Defense = { hp: 350, def: 240, res: 25, dp: 10, blocksDirectHealing: false };
  const sussurro = { ...createBuild('susuro', 1), skill: 0 };
  const interval = calculate(sussurro, dummy).attackInterval;
  const attack = { atk: 480, interval, type: 'Arts' } as const;
  const arts = simulateSurvival(attack, defender, [{ build: sussurro, delay: 0 }], 15);
  near(arts.hitDamage, 360);
  near(arts.healed.defeatedAt!, interval);
  assert.equal(arts.healed.finalHp, 0);
  const physical = simulateSurvival({ ...attack, type: 'Physical' }, defender, [{ build: sussurro, delay: 0 }], 15);
  near(physical.hitDamage, 240);
  assert.equal(physical.healed.defeatedAt, null);
  assert.equal(physical.healed.lowest, 110);
  assert.equal(physical.healed.finalHp, 350);
  near(physical.alone.defeatedAt!, 2 * interval);
});

test('survival respects Haruka’s finite first cast, permanent later cast and activation delay', () => {
  const defender: Defense = { hp: 600, def: 0, res: 0, dp: 18, blocksDirectHealing: false };
  const attack = { atk: 200, interval: 2, type: 'Physical' } as const;
  const haruka = createBuild('haruka', 1);
  const first = simulateSurvival(attack, defender, [{ build: { ...haruka, firstHealingCast: true }, delay: 0 }], 40);
  assert.equal(first.alone.defeatedAt, 6);
  assert.equal(first.healed.defeatedAt, 30);
  const later = simulateSurvival(attack, defender, [{ build: haruka, delay: 0 }], 40);
  assert.equal(later.healed.defeatedAt, null);
  assert.equal(later.healed.finalHp, 600);
  const late = simulateSurvival(attack, defender, [{ build: haruka, delay: 10 }], 40);
  assert.equal(late.healed.defeatedAt, 6);
});

test('regeneration offsets damage between hits even when the defender rejects direct heals', () => {
  const defender: Defense = { hp: 500, def: 0, res: 25, dp: 18, blocksDirectHealing: true };
  const skadi = { build: createBuild('skadi2', 1), delay: 0 };
  const haruka = { build: createBuild('haruka', 2), delay: 0 };
  const attack = { atk: 600, interval: 2, type: 'Arts' } as const;
  const result = simulateSurvival(attack, defender, [skadi, haruka], 15);
  near(hpAt(result.healed.points, 3), 138.616);
  near(hpAt(result.alone.points, 3), 50);
  assert.deepEqual(result.healed, simulateSurvival(attack, defender, [skadi], 15).healed);
  assert.equal(result.healed.defeatedAt, 4);
});

test('Faust replaces a basic shot after cooldown and Corrupted Knight pauses attacks to charge', () => {
  const defender: Defense = { hp: 4000, def: 500, res: 0, dp: 18, blocksDirectHealing: false };
  const attack = { atk: 1000, interval: 5, type: 'Physical' } as const;
  const bolt = simulateSurvival({ ...attack, abilities: [{
    name: 'Special bolt', type: 'Physical', scale: 2, firstReady: 17, cooldown: 17, delay: 0, mode: 'next-hit',
  }] }, defender, [], 45);
  assert.deepEqual(bolt.abilityHits.map(hit => hit.time), [20, 40]);
  assert.equal(hpAt(bolt.alone.points, 20), 1000);
  const charge = simulateSurvival({ ...attack, interval: 4, abilities: [{
    name: 'Charged attack', type: 'Physical', scale: 3, firstReady: 22, cooldown: 22, delay: 4, mode: 'charge',
  }] }, { ...defender, hp: 6000 }, [], 30);
  assert.equal(hpAt(charge.alone.points, 24), 3500);
  assert.equal(hpAt(charge.alone.points, 26), 1000);
});

test('defender skills change mitigation, HP cap and self-healing within their active window', () => {
  const defender: Defense = { hp: 1000, def: 100, res: 25, dp: 18, blocksDirectHealing: false };
  const cold = simulateSurvival({ atk: 400, interval: 5, type: 'Arts' }, defender, [], 15, {
    name: 'Cold Resistance', hp: 0.5, res: 1, duration: 5, start: 6,
  });
  near(hpAt(cold.alone.points, 6), 1050);
  near(hpAt(cold.alone.points, 10), 850);
  near(hpAt(cold.alone.points, 11), 850 / 1.5);
  assert.equal(cold.peakHp, 1500);
  assert.equal(cold.finalMaxHp, 1000);
  const shell = simulateSurvival({ atk: 200, interval: 4, type: 'Physical' }, defender, [], 12, {
    name: 'Shell Defense', def: 1.3, regenerationRatio: 0.03, duration: 8, start: 0,
  });
  near(hpAt(shell.alone.points, 4), 990);
  near(hpAt(shell.alone.points, 5), 1000);
  near(hpAt(shell.alone.points, 8), 900);
});

test('Survival Offensive Recovery charges on attacks and ignores attacks during the skill', () => {
  const defender: Defense = { hp: 10000, def: 100, res: 0, dp: 18, blocksDirectHealing: false, attackInterval: 1 };
  const enemy = { atk: 200, interval: 2, type: 'Physical' } as const;
  const skill = { name: 'Attack-charged defense', def: 0.5, duration: 3, start: 0, cycle: true,
    sp: { kind: 'attack', cost: 3, initial: 1 } } as const;
  const run = simulateSurvival(enemy, defender, [], 10, skill);
  assert.deepEqual(run.defenderWindows, [{ start: 2, end: 5 }, { start: 7, end: 10 }]);
  assert.equal(hpAt(run.alone.points, 2), 9900);
  assert.equal(hpAt(run.alone.points, 4), 9850);
  assert.deepEqual(simulateSurvival(enemy, { ...defender, attackInterval: 2 }, [], 10, skill).defenderWindows,
    [{ start: 4, end: 7 }]);
});

test('Survival Defensive Recovery uses each enemy packet, including separate and replacement skills', () => {
  const defender: Defense = { hp: 10000, def: 100, res: 0, dp: 18, blocksDirectHealing: false };
  const enemy = { atk: 200, interval: 4, type: 'Physical', basicHits: 4 } as const;
  const skill = { name: 'Hit-charged defense', def: 0.5, duration: 6, start: 0, cycle: true,
    sp: { kind: 'hit', cost: 5, initial: 0 } } as const;
  const withSkill = simulateSurvival({ ...enemy, abilities: [{
    name: 'Extra hit', type: 'Physical', scale: 1, firstReady: 1, cooldown: 60, delay: 0, mode: 'separate',
  }] }, defender, [], 18, skill);
  assert.deepEqual(withSkill.defenderWindows, [{ start: 4, end: 10 }, { start: 16, end: 22 }]);
  assert.equal(hpAt(withSkill.alone.points, 4), 9500);
  assert.equal(hpAt(withSkill.alone.points, 8), 9300);
  assert.deepEqual(simulateSurvival(enemy, defender, [], 9, skill).defenderWindows, [{ start: 8, end: 14 }]);

  const replacement = simulateSurvival({ ...enemy, interval: 2, basicHits: 1, abilities: [{
    name: 'Replacement', type: 'Physical', scale: 2, firstReady: 2, cooldown: 4, delay: 0, mode: 'next-hit',
  }] }, defender, [], 6, { ...skill, sp: { ...skill.sp, cost: 3 } });
  assert.deepEqual(replacement.defenderWindows, [{ start: 6, end: 12 }]);
  assert.equal(replacement.abilityHits.at(-1)?.damage, 300);
});

test('Survival resolves healing strikes on the next attack and ends recovery on defeat', () => {
  const defender: Defense = { hp: 5000, def: 0, res: 0, dp: 18, blocksDirectHealing: true, attackInterval: 2.5 };
  const skill = { name: 'Healing strike', healOnAttack: 0.25, duration: 0, start: 0, cycle: true,
    sp: { kind: 'attack', cost: 2, initial: 0 } } as const;
  const run = simulateSurvival({ atk: 100, interval: 1, type: 'Physical' }, defender, [], 15, skill);
  assert.deepEqual(run.defenderWindows, [{ start: 7.5, end: 7.5 }, { start: 15, end: 15 }]);
  assert.equal(hpAt(run.alone.points, 7.49), 4300);
  assert.equal(hpAt(run.alone.points, 7.5), 5000);
  const stopped = simulateSurvival({ atk: 5000, interval: 7.5, type: 'Physical' }, defender, [], 15, skill);
  assert.equal(stopped.alone.defeatedAt, 7.5);
  assert.deepEqual(stopped.defenderWindows, []);
  const hitRecovery = simulateSurvival({ atk: 100, interval: 1, type: 'Physical' }, { ...defender, attackInterval: 2 }, [], 8, {
    ...skill, sp: { ...skill.sp, kind: 'hit' },
  });
  assert.deepEqual(hitRecovery.defenderWindows, [{ start: 4, end: 4 }, { start: 8, end: 8 }]);
});

const patriot: PatriotStances = {
  marchingAtk: 2720, ruinationAtk: 1920, ruinationInterval: 3.6,
  revival: { atk: 1920, duration: 60, interval: 0.8 },
  aura: { name: 'True damage aura', type: 'True', mode: 'aura', scale: 0.0521, firstReady: 0.8, cooldown: 0.8, delay: 0 },
  spear: { name: 'Spear throw', type: 'Physical', mode: 'separate', scale: 1.35, firstReady: 15, cooldown: 20, delay: 3 },
};

test('Survival pauses outgoing attacks during Patriot’s revival but keeps counting incoming damage', () => {
  const defense: Defense = { hp: 100000, def: 500, res: 60, dp: 20, blocksDirectHealing: false, attackInterval: 1 };
  const fight = patriotFight(patriot, 4, 'melee', 8);
  const skill = { name: 'Permanent defense', def: 0.5, duration: null, start: 0, cycle: true,
    sp: { kind: 'attack', cost: 8, initial: 0 } } as const;
  assert.deepEqual(simulateSurvival(fight, defense, [], 80, skill).defenderWindows, [{ start: 69, end: null }]);
  assert.deepEqual(simulateSurvival(fight, defense, [], 80, { ...skill, sp: { kind: 'hit', cost: 5, initial: 0 } }).defenderWindows,
    [{ start: 8.8, end: null }]);
});

test('Patriot mitigates each Marching hit and uses the Ruination attack pattern selected by position', () => {
  const defense: Defense = { hp: 12000, def: 500, res: 60, dp: 20, blocksDirectHealing: false };
  const marching = simulateSurvival(patriotAttack(patriot, 4, 'marching', 'melee'), defense, [], 30);
  assert.equal(marching.basicHits, 4);
  near(hpAt(marching.alone.points, 4), 12000 - 4 * (2720 - 500));
  const melee = simulateSurvival(patriotAttack(patriot, 4, 'ruination', 'melee'), defense, [], 30);
  near(hpAt(melee.alone.points, 3.6), 12000 - 4 * 1920 * 0.0521 - (1920 - 500));
  const spear = simulateSurvival(patriotAttack(patriot, 4, 'ruination', 'spear'), defense, [], 45);
  assert.deepEqual(spear.abilityHits.map(hit => hit.time), [18, 38]);
  assert.equal(hpAt(spear.alone.points, 17.9), 12000);
  near(hpAt(spear.alone.points, 18), 12000 - (1920 * 1.35 - 500));
  const combined = simulateSurvival(patriotAttack(patriot, 4, 'ruination', 'spear-aura'), defense, [], 30);
  near(hpAt(combined.alone.points, 18), hpAt(spear.alone.points, 18) - 22 * 1920 * 0.0521);
});

test('Patriot’s full fight preserves HP and casts across phases and carries the aura clock through revival', () => {
  const defender: Defense = { hp: 25000, def: 500, res: 60, dp: 20, blocksDirectHealing: false };
  const haruka = { build: createBuild('haruka', 1), delay: 0, cycle: true };
  const result = simulateSurvival(patriotFight(patriot, 4, 'spear-aura', 8), defender, [haruka], 100);
  assert.deepEqual(result.enemyPhases, [{ name: 'Marching', start: 0 }, { name: 'Revival', start: 8 }, { name: 'Ruination', start: 68 }]);
  const hp = (time: number) => hpAt(result.alone.points, time);
  near(hp(8), 25000 - 4 * (2720 - 500));
  const aura = 1920 * 0.0521;
  near(hp(8) - hp(8.8), aura);
  near(hp(67.9) - hp(68), aura);
  near(hp(68) - hp(68.8), aura);
  near(hp(85.9) - hp(86), 1920 * 1.35 - 500);
  assert.deepEqual(result.abilityHits.map(hit => hit.time), [86]);
  assert.deepEqual(result.healerCycles[0].casts, [{ start: 17, end: 43 }, { start: 60, end: null }]);
  assert.ok(hpAt(result.healed.points, 68) > hp(68));

  const distant = simulateSurvival(patriotFight(patriot, 4, 'spear', 8), defender, [], 100);
  near(hpAt(distant.alone.points, 85.9), hp(8));
  assert.equal(distant.aura, null);
});

test('Haruka deployment timing charges twice and uses the weaker heal on her finite first cast', () => {
  const defense: Defense = { hp: 10000, def: 0, res: 0, dp: 20, blocksDirectHealing: false };
  const attack = { atk: 200, interval: 2, type: 'Physical' } as const;
  const result = simulateSurvival(attack, defense, [{ build: createBuild('haruka', 1), delay: 0, cycle: true }], 90);
  assert.deepEqual(result.healerCycles[0].casts, [{ start: 17, end: 43 }, { start: 60, end: null }]);
  const hp = (time: number) => hpAt(result.healed.points, time);
  near(hp(18.6) - hp(18.59), 401.25);
  near(hp(44) - hp(43), -200);
  near(hp(61.6) - hp(61.59), 561.75);
});

test('SP cycles honor Sussurro’s two-use limit and resume defender skills after their cooldown', () => {
  const defense: Defense = { hp: 10000, def: 100, res: 0, dp: 20, blocksDirectHealing: false };
  const attack = { atk: 200, interval: 2, type: 'Physical' } as const;
  const result = simulateSurvival(attack, defense, [{ build: createBuild('susuro', 1), delay: 0, cycle: true }], 120, {
    name: 'DEF Up', def: 0.5, duration: 10, start: 0, sp: { cost: 15, initial: 5 }, cycle: true,
  });
  assert.deepEqual(result.healerCycles[0].casts.map(cast => cast.start), [15, 60]);
  assert.deepEqual(result.defenderWindows.slice(0, 3), [{ start: 10, end: 20 }, { start: 35, end: 45 }, { start: 60, end: 70 }]);
  near(hpAt(result.alone.points, 8) - hpAt(result.alone.points, 10), 50);
  near(hpAt(result.alone.points, 18) - hpAt(result.alone.points, 20), 100);
});
test('damage labels identify the modeled unit, including multi-hit and one-off sources', () => {
  const hit = (operator: string, skill: number, extra: { plotSummon?: boolean } = {}) =>
    calculate({ ...createBuild(operator, 1), skill, ...extra }, initialTarget);
  assert.equal(inEnglish(damageBasis(hit('angel', 3))), 'per volley');
  assert.equal(inEnglish(damageBasis(hit('chen', 2))), 'per cast');
  assert.equal(inEnglish(damageBasis(hit('doroth', 1))), 'per trigger');
  assert.equal(inEnglish(damageBasis(hit('phatm2', 2, { plotSummon: true }))), 'per tick');
  assert.equal(inEnglish(damageBasis(hit('phatm2', 1))), 'per attack (cycle average)');
  assert.equal(inEnglish(damageBasis(hit('chen', 0))), 'per attack', 'both hits belong to one normal attack');
  assert.equal(inEnglish(dpsLabel([{ skill: 3 }])), 'Skill DPS');
  assert.equal(inEnglish(dpsLabel([{ skill: 0 }])), 'Attack DPS');
  assert.equal(inEnglish(dpsLabel([{ skill: 3 }, { skill: 0 }])), 'DPS');
});

test('target inputs and chart defaults follow the selected skill and its damage', () => {
  const skadi = createBuild('skadi', 1);
  const amiya = createBuild('amiya', 2);
  const arts = { ...amiya, skill: 1 };
  const physical = chartControls([skadi], initialTarget, 'seconds');
  assert.deepEqual(physical.axes, ['def']);
  assert.deepEqual(physical.metrics, ['dps', 'damage', 'damagePerHit', 'totalSkillDamage']);
  assert.ok(chartControls([arts], initialTarget).metrics.includes('totalSkillDamage'));
  assert.equal(physical.metric, 'dps');
  assert.equal(physical.burstTimeline, false);
  assert.deepEqual([...targetControls([skadi]).defenses], ['def']);
  assert.deepEqual(chartControls([arts], initialTarget).axes, ['res']);
  assert.deepEqual(chartControls([amiya], initialTarget).axes, [], 'True damage has no resistance curve');

  const chen = { ...createBuild('chen', 3), skill: 2 };
  assert.deepEqual(chartControls([chen], initialTarget).axes, ['def', 'res'], 'equal damage prefers DEF');
  assert.deepEqual(chartControls([chen, arts], initialTarget).axes, ['res', 'def'], 'Arts leads with Amiya');
  assert.deepEqual(chartControls([chen, skadi], { ...initialTarget, def: 3000 }).axes, ['def', 'res'],
    'target edits do not reorder a mixed comparison');
});

test('elemental buildup and elemental HP damage expose their own controls', () => {
  const virtuosa = createBuild('cello', 1);
  const charts = chartControls([virtuosa], initialTarget);
  assert.deepEqual(charts.axes, ['injuryRes']);
  assert.equal(charts.defaultMetric, 'seconds');
  assert.equal(charts.burstTimeline, true);
  assert.deepEqual(targetControls([virtuosa]).bursts, ['Necrosis']);
  assert.ok(targetControls([virtuosa]).defenses.has('elementalRes'), 'applies to fallout');
  const dia = { ...createBuild('kaitou', 2), skill: 1 };
  assert.deepEqual(chartControls([dia], initialTarget, 'injury').axes, ['injuryRes', 'res']);
  const nymph = { ...createBuild('nymph', 3), skill: 3 };
  assert.deepEqual(chartControls([nymph], { ...initialTarget, burst: 'Necrosis' }).axes, ['elementalRes']);
});

test('DEF, Arts RES, elemental RES and injury resistance mitigate independently', () => {
  const wall = { ...dummy, def: 10000, res: 99, elementalRes: 45, injuryRes: 100 };
  assert.equal(mitigate(200, 'Physical', wall), 10);
  assert.equal(mitigate(200, 'Arts', wall), 10);
  near(mitigate(200, 'Elemental', wall), 110);
  assert.equal(mitigate(200, 'True', wall), 200);
  const b = createBuild('phatm2', 1);
  near(calculate(b, wall).injury, calculate(b, dummy).injury * 0.05);
  assert.equal(calculate(b, { ...wall, burst: 'Burn' }).injury, 0);
});

test('Haruka S2 compares first and later healing activations per ally', () => {
  const b = createBuild('haruka', 1);
  const first = calculate({ ...b, firstHealingCast: true }, dummy);
  const later = calculate(b, dummy);
  assert.equal(b.skill, 2);
  near(first.healing!.direct!.amount, 401.25);
  near(first.hps!, 250.78125);
  near(later.healing!.direct!.amount, 561.75);
  near(later.healing!.conditional!.amount, 187.25);
  near(later.hps!, 351.09375);
  assert.equal(later.healing!.direct!.targets, 2);
  assert.equal(calculate({ ...b, stage: 3 }, dummy).healing!.direct!.targets, 3);
  assert.equal(later.dps, null);
  assert.equal(later.damage, 0);
  const normal = calculate({ ...b, skill: 0 }, dummy);
  assert.ok(normal.components.Arts > 0);
  assert.equal(normal.hps, null);
  near(normal.healing!.conditional!.amount, 133.75);
  const setup = chartControls([b], dummy);
  assert.equal(setup.defaultMetric, 'hps');
  assert.deepEqual(setup.metrics, ['hps', 'healingPerHeal']);
  assert.deepEqual(setup.axes, []);
  assert.equal(targetControls([b]).defenses.size, 0);
  const mixed = chartControls([b, createBuild('skadi', 2)], dummy, 'hps');
  assert.equal(mixed.metric, 'hps');
  assert.ok(mixed.metrics.includes('dps'));
  assert.deepEqual(mixed.axes, []);
});

test('Skadi uses her own ATK for regeneration and switches to True damage on S3', () => {
  const b = createBuild('skadi2', 1);
  near(calculate({ ...b, skill: 0 }, dummy).hps!, 44.308);
  near(calculate({ ...b, skill: 1 }, dummy).hps!, 354.464);
  near(calculate(b, dummy).hps!, 88.616);
  near(calculate({ ...b, abyssalAlly: true }, dummy).hps!, 96.14);
  near(calculate({ ...b, stage: 3, alternateModule: true }, dummy).hps!, 97.664);
  const damage = calculate({ ...b, skill: 3 }, dummy);
  assert.equal(damage.hps, null);
  near(damage.dps!, 310.156);
  near(damage.components.True, damage.dps!);
});

test('Mon3tr S2 sends two falloff chains through Reconstruction and applies Tactical Coordination', () => {
  const b = createBuild('monstr', 1);
  const r = calculate(b, dummy);
  assert.equal(b.skill, 2);
  near(r.atk, 558 * 1.15);
  near(r.attackInterval, 55 / 30);
  const heal = r.healing!;
  near(heal.direct!.echoDelay!, 0.6);
  const combined = healingForTargets(heal, 4, healingDuration(b));
  assert.equal(combined.directTargets, 3);
  near(combined.perHeal, r.atk * (1 + 0.75 + 0.75 ** 2));
  near(combined.perSecond!, combined.perHeal * 2 / r.attackInterval);
  near(combined.total!, combined.perSecond! * 30);
  const upgraded = calculate({ ...b, stage: 3 }, dummy);
  near(healingForTargets(upgraded.healing!, 3).perHeal, upgraded.atk * (2 + 0.85));
});

test('Eyjafjalla S2 has a group heal and one shared Elemental Injury barrier', () => {
  const b = createBuild('agoat2', 1);
  const r = calculate(b, dummy);
  assert.equal(b.skill, 2);
  assert.equal(r.available, true);
  assert.equal(r.damage, 0);
  assert.equal(r.dps, null);
  assert.equal(r.hps, null);
  assert.equal(r.healingPerHeal, 469);
  assert.deepEqual(r.healing!.cast, { amount: 469, barrier: { amount: 4221, duration: 20 } });
  const { perHeal, perSecond, total, directTargets } = healingForTargets(r.healing!, 4, healingDuration(b));
  assert.deepEqual({ perHeal, perSecond, total, directTargets }, { perHeal: 1876, perSecond: null, total: 1876, directTargets: 4 });
  assert.equal(healingMeasures(b, r.healing!, 4).injuryBarrier, 4221);
  assert.equal(calculate({ ...b, rank: 1 }, dummy).healing!.cast!.barrier!.duration, 10);
  assert.equal(chartControls([b], dummy).defaultMetric, 'healingPerHeal');
  assert.deepEqual(chartControls([b], dummy).metrics, ['healingPerHeal', 'totalHealing', 'injuryBarrier']);
  assert.equal(chartControls([b, createBuild('haruka', 2)], dummy).defaultMetric, 'healingPerHeal');
});

test('Eyjafjalla S1 and S3 include Replenishing Mist and independent Elemental Injury recovery', () => {
  const s1 = { ...createBuild('agoat2', 1), skill: 1 };
  const first = calculate(s1, dummy);
  const s1Measures = healingMeasures(s1, first.healing!, 4);
  const interval = 86 / 30;
  const boostedAtk = 469 * 1.4;
  assert.equal(s1Measures.directTargets, 2);
  assert.equal(s1Measures.elementalTargets, 4);
  assert.equal(s1Measures.totalHealing, null);
  near(s1Measures.hps!, 2 * boostedAtk / interval + 2 * 3 * 0.1 * boostedAtk);
  near(s1Measures.elementalPerSecond!, boostedAtk / interval + 2 * 3 * 0.1 * boostedAtk + 4 * 0.08 * boostedAtk);

  const s3 = { ...s1, skill: 3 };
  const third = calculate(s3, dummy);
  const fourAllies = healingMeasures(s3, third.healing!, 4);
  const oneAlly = healingMeasures(s3, third.healing!, 1);
  const sequence = 469 * 0.6 * 5;
  near(fourAllies.healingPerHeal!, sequence);
  near(oneAlly.healingPerHeal!, sequence);
  near(fourAllies.hps!, sequence / interval + 4 * 3 * 46.9);
  near(oneAlly.hps!, sequence / interval + 3 * 46.9);
  near(fourAllies.totalHealing!, fourAllies.hps! * 50 - 10 * interval * 46.9);
  near(fourAllies.totalElementalRecovery!, fourAllies.totalHealing! - sequence / interval * 50 * 0.5);
  near(third.healing!.support!.maxHp, 0.3);
  near(third.healing!.support!.injuryReduction, 0.6);
});

test('Eyjafjalla module stages change recovery, talent strength, and conditional cadence', () => {
  const s3 = { ...createBuild('agoat2', 1), skill: 3, stage: 3 };
  const x = calculate(s3, dummy);
  near(x.atk, 513);
  near(x.healing!.elemental!.ratio, 0.6);
  near(x.healing!.support!.maxHp, 0.4);
  near(x.healing!.support!.injuryReduction, 0.7);
  const alternate = { ...s3, alternateModule: true };
  const y = calculate(alternate, dummy);
  near(y.atk, 529);
  near(y.healing!.mist!.amount, 529 * 0.13);
  assert.equal(y.healing!.mist!.duration, 8);
  near(y.attackInterval, 86 / 30);
  const injured = calculate({ ...alternate, traitActive: true }, dummy);
  near(injured.attackInterval, 79 / 30);
  near(injured.hps!, 5 * 529 * 0.6 / (79 / 30) + 3 * 529 * 0.13);
});

test('Lumen S3 spends ammo only on cleanses and respects the target distance', () => {
  const b = createBuild('lumen', 1);
  const r = calculate(b, dummy);
  assert.equal(b.skill, 3);
  near(r.attackInterval, 2.2);
  near(r.healingPerHeal!, 906.75);
  assert.equal(healingForTargets(r.healing!, 1, healingDuration(b)).total, null);
  const cleansing = { ...b, healingTargetHasStatus: true };
  const statusHeal = calculate(cleansing, dummy);
  near(statusHeal.healingPerHeal!, 1813.5);
  assert.equal(statusHeal.healing!.direct!.ammo, 8);
  const combined = healingForTargets(statusHeal.healing!, 4, healingDuration(cleansing));
  assert.equal(combined.directTargets, 1);
  near(combined.total!, 14508);
  near(calculate({ ...cleansing, distantHealingTarget: true }, dummy).healingPerHeal!, statusHeal.healingPerHeal! * 0.8);
  assert.equal(calculate({ ...cleansing, rank: 1 }, dummy).healing!.direct!.ammo, 3);
});

test('Survival applies Eyjafjalla S2 at cast and Mon3tr’s second heal after its delay', () => {
  const defender: Defense = { hp: 3000, def: 0, res: 0, dp: 20, blocksDirectHealing: false };
  const enemy = { atk: 1400, interval: 1, type: 'Physical' } as const;
  const eyja = simulateSurvival(enemy, defender, [{ build: createBuild('agoat2', 1), delay: 1.5 }], 4);
  near(hpAt(eyja.healed.points, 1), 1600);
  near(hpAt(eyja.healed.points, 1.5), 2069);
  const mon3tr = simulateSurvival(enemy, defender, [{ build: createBuild('monstr', 1), delay: 0 }], 4);
  near(hpAt(mon3tr.healed.points, 1.9), 2241.7);
  near(hpAt(mon3tr.healed.points, 2.5), 1483.4);
});

test('direct-healing Medics account for cadence, target count and regeneration', () => {
  const sussurro = createBuild('susuro', 1);
  const s = calculate(sussurro, dummy);
  near(s.healing!.direct!.amount, 1096);
  assert.equal(s.healing!.direct!.targets, 1);
  near(s.hps!, 1096 / (43 / 30));
  const lowCostAlly = calculate({ ...sussurro, lowCostHealingTarget: true }, dummy);
  near(lowCostAlly.hps!, s.hps! * 1.2);
  const ptilopsis = createBuild('plosis', 2);
  const p = calculate(ptilopsis, dummy);
  near(p.healing!.direct!.amount, 390);
  assert.equal(p.healing!.direct!.targets, 3);
  assert.ok(p.hps! > calculate({ ...ptilopsis, skill: 0 }, dummy).hps!);
  const perfumer = calculate(createBuild('flower', 3), dummy);
  assert.ok(perfumer.healing!.regeneration > 0);
  near(perfumer.hps!, perfumer.healing!.direct!.amount / perfumer.attackInterval + perfumer.healing!.regeneration);
});
test('Tragodia S2 matches P1 level and module breakpoints from both reference builds', () => {
  const before = { ...createBuild('phatm2', 1), level: 60 },
    after = { ...before, level: 90, stage: 3 };
  const r = calculate(before, dummy),
    z = calculate(after, dummy);
  assert.equal(r.base, 503);
  assert.equal(z.base, 572);
  near(r.summon!.injury, 1509);
  near(z.summon!.injury, 2024.88);
  near(calculate(after, { ...dummy, tier: 'Grunt' }).summon!.injury, 1716);
  assert.equal(firstBurst(before, dummy).count, null);
  assert.equal(firstBurst(after, dummy).count, 12);
  const p6 = calculate({ ...after, potential: 6, stage: 0 }, dummy);
  near(p6.summon!.damage, 9954);
  near(p6.dps!, 553 / 1.2);
  const s1 = calculate({ ...after, stage: 0, potential: 6, skill: 1 }, dummy);
  near(s1.empowered!.damagePerHit, 829.5);
  near(s1.empowered!.injuryPerHit, 328.482);
});
test('Tragodia S1 opens with a double hit and RIT-X increases injury against elites and bosses', () => {
  const build = { ...createBuild('phatm2', 1), skill: 1 };
  const grunt = { ...dummy, tier: 'Grunt' as const }, elite = { ...dummy, tier: 'Elite' as const };
  assert.equal(firstBurst(build, grunt).count, firstBurst(build, elite).count);
  const equipped = { ...build, stage: 3 };
  near(calculate(equipped, elite).injury, calculate(equipped, grunt).injury * 1.18);
  for (const [target, actions, seconds] of [[grunt, 3, 3.2], [elite, 2, 1.6], [dummy, 4, 4.8]] as const) {
    const result = firstBurst(equipped, target);
    assert.equal(result.count, actions);
    near(result.seconds!, seconds);
  }
});
test('elemental HP and damage-derived injury occur in different target states', () => {
  const dia = { ...createBuild('kaitou', 1), skill: 1 };
  const fresh = calculate(dia, { ...dummy, res: 50 }),
    burst = calculate(dia, { ...dummy, res: 50, burst: 'Necrosis' });
  near(fresh.injury, fresh.components.Arts * 0.15);
  assert.equal(fresh.components.Elemental, 0);
  assert.ok(burst.components.Elemental > 0);
  assert.equal(burst.injury, 0);
  assert.equal(fallout('Necrosis', dummy)?.count, 15);
});
test('a one-use trap has per-trigger damage and no implied continuous DPS', () => {
  const r = calculate({ ...createBuild('doroth', 1), skill: 1 }, { ...dummy, def: 500 });
  near(r.damage, r.atk * 4.5 - 325);
  assert.equal(r.dps, null);
  const ling = calculate(createBuild('ling', 1), dummy);
  near(ling.damage, ling.atk * 0.2);
  near(ling.interval!, 0.5);
});
test('deployment casts read the marked ally at each strike and respect available SP', () => {
  const owner = createBuild('svash2', 1),
    skadi = createBuild('skadi', 2),
    ulpia = createBuild('ulpia', 3),
    phantom = createBuild('phatom', 4);
  const first = deploymentSequence(owner, skadi, dummy, 2, 1);
  assert.deepEqual(
    first.slice(-2).map((e) => e.time),
    [1, 1.4],
  );
  near(first.at(-1)!.damage, calculate(skadi, dummy).atk * 3.8);
  const split = deploymentSequence(owner, ulpia, dummy, 2, 1.1);
  near(split.find((e) => e.time === 1)!.atk, calculate({ ...ulpia, skill: 0 }, dummy).atk);
  near(split.at(-1)!.atk, calculate(ulpia, dummy).atk);
  const early = deploymentSequence(owner, { ...ulpia, rank: 1 }, dummy, 2, 0);
  assert.ok(early.find((e) => inEnglish(e.label) === 'Ally skill active')!.time > 1.4);
  assert.equal(phantom.skill, 2);
  const normal = calculate({ ...phantom, skill: 0 }, dummy);
  const full = deploymentSequence(owner, phantom, dummy, 2, 0);
  near(full.at(-1)!.atk, normal.base * 3);
  const spent = deploymentSequence(owner, phantom, dummy, 2, 0, 1.1);
  near(spent.at(-2)!.atk, normal.base * 3);
  near(spent.at(-1)!.atk, normal.base * 2.8);
  assert.equal(spent.some(e => inEnglish(e.label) === 'Night Raid hit'), false);
  const night = deploymentSequence(owner, { ...phantom, skill: 3 }, dummy, 1, 5);
  near(night[1].damage, night[0].atk * 3);
  near(night[2].damage, night[0].atk * 3.8);
});
test('supported ranks, operators, modules and target states return finite numbers', () => {
  for (const p of profiles)
    for (const skill of p.skills.length ? p.skills : [{ slot: 0, ranks: [{}], elite: 0 }]) {
      for (let rank = 1; rank <= skill.ranks.length; rank++)
        for (const stage of [0, 3])
          for (const burst of ['None', elements[p.id] ?? 'Burn']) {
            const b = normalize({ ...createBuild(p.id, 1), skill: skill.slot, rank, stage });
            const r = calculate(b, { ...dummy, burst });
            const healing = r.healing ? Object.values(healingMeasures(b, r.healing, 4)) : [];
            for (const n of [r.damage, r.injury, r.dps, r.hps, r.injuryRate, r.summon?.damage, r.summon?.injury, ...healing])
              assert.ok(
                n == null || (Number.isFinite(n) && n >= 0),
                p.id + ' S' + skill.slot + ' Lv' + rank + ' module ' + stage,
              );
          }
    }
  assert.deepEqual(
    normalize({ ...createBuild('phatm2', 1), elite: 0, level: 90, stage: 3, skill: 3, rank: 10 }),
    { ...createBuild('phatm2', 1), elite: 0, level: 50, stage: 0, skill: 0, rank: 4 },
  );
});
test('every audited elemental owner exposes an offensive elemental source', () => {
  assert.equal(Object.keys(elements).length, 27);
  for (const [operator, element] of Object.entries(elements)) {
    const b = createBuild(operator, 1),
      p = profiles.find((op) => op.id === operator)!;
    const sources = [0, ...p.skills.map((skill) => skill.slot)].flatMap((skill) =>
      ['None', element].map((burst) =>
        calculate({ ...b, skill, stage: p.module ? 3 : 0 }, { ...dummy, burst }),
      ),
    );
    assert.ok(
      sources.some((r) => r.injury > 0 || r.components.Elemental > 0 || r.effects.some((e) => e.amount > 0)),
      p.name,
    );
  }
});
test('CN Rampage, conversion attacks and manual activation distinguish source states', () => {
  const c = createBuild('caledo', 1);
  assert.ok(calculate(c, dummy).injury > 0);
  const n = { ...createBuild('nymph', 1), skill: 3 };
  const arts = calculate(n, dummy),
    element = calculate(n, { ...dummy, burst: 'Necrosis' });
  near(arts.components.Arts, element.components.Elemental);
  assert.equal(element.components.Arts, 0);
  const grace = { ...createBuild('graceb', 2), skill: 2 };
  const converted = calculate(grace, { ...dummy, burst: 'Nervous Impairment', def: 2500 });
  near(converted.components.Elemental, converted.atk * 7.5);
  assert.equal(converted.dps, null);
  const deep = calculate(createBuild('deepcl', 3), dummy);
  assert.ok(deep.sourceAtk > 0 && deep.sourceAtk !== deep.atk);
  near(deep.damage, deep.sourceAtk);
});

test('Tragodia’s summon can be plotted independently over its six active seconds', () => {
  const b = { ...createBuild('phatm2', 1), plotSummon: true };
  const tick = calculate(b, dummy);
  near(tick.interval!, 0.5);
  near(tick.damage * 12, tick.summon!.damage);
  near(tick.injury * 12, tick.summon!.injury);
  assert.equal(tick.splash, 0);
});
test('Skadi’s blocked-target module modifies her hits while the ally strike reads her ATK', () => {
  const skadi = { ...createBuild('skadi', 1), stage: 3, alternateModule: true };
  const blocked = { ...skadi, traitActive: true };
  const open = calculate(skadi, dummy),
    closed = calculate(blocked, dummy);
  near(closed.atk, open.atk);
  near(closed.damage, open.damage * 1.15);
  near(deploymentSequence(createBuild('svash2', 2), blocked, dummy, 1, 0).at(-1)!.damage, closed.atk * 3.8);
});
test('Frost S2 only contributes the three follow-up shots inside operator range', () => {
  const b = createBuild('rfrost', 1),
    target = { ...dummy, def: 290 };
  const trap = calculate(b, target),
    volley = calculate({ ...b, trapInRange: true }, target);
  near(volley.damage - trap.damage, 3 * mitigate(trap.atk * 1.8, 'Physical', target));
  assert.equal(volley.interval, null);
});

test('only enemies of content Global has released must have a Global combat record', async () => {
  const { missingCombatRecords } = await import('../../lib/dps/enemyTargets');
  const bundle = (release_date: string | null, ids: string[]) => ({
    content: { kind: 'integrated_strategies', id: 'rogue_x', name: 'x', release_date },
    enemies: ids.map(id => ({ id })),
  }) as unknown as Parameters<typeof missingCombatRecords>[0][number];
  const database = { enemy_global: [] };
  // A theme only CN has: no release date, no Global record, not an error.
  assert.deepEqual(missingCombatRecords([bundle(null, ['enemy_cn_only'])], database), []);
  // Released content with a missing record still fails the build.
  assert.deepEqual(missingCombatRecords([bundle('2026-01-01', ['enemy_global', 'enemy_lost'])], database), ['enemy_lost']);
});

test('archived enemy targets use the combat rank and inherit per-level defenses', async () => {
  const { enemyTargets } = await import('../../lib/dps/enemyTargets');
  const enemies = enemyTargets();
  const levels = (id: string) => enemies.find((e) => e.id === id)!.levels;
  assert.deepEqual(
    levels('enemy_1502_crowns').map((l) => [l.def, l.res, l.tier]),
    [
      [120, 50, 'Boss'],
      [150, 50, 'Boss'],
      [250, 50, 'Boss'],
    ],
  );
  assert.equal(levels('enemy_2093_skzams')[0].tier, 'Boss');
  const colossus = levels('enemy_10078_mprein_2')[0];
  assert.deepEqual([colossus.tier, colossus.injuryRes, colossus.elementalRes], ['Elite', 10, 0]);
  assert.equal(new Set(enemies.map((e) => e.id)).size, enemies.length);

  const defenses = (level: number, id: string) => levels(id).find(row => row.level === level)!.forms
    ?.map(form => [form.name, form.def, form.res]);
  for (const level of [0, 1]) {
    assert.deepEqual(defenses(level, 'enemy_1506_patrt'), [['Marching', 2100, 90], ['Ruination', 700, 45]]);
    assert.deepEqual(levels('enemy_1506_patrt').find(row => row.level === level)?.fight?.slice(1, 3).map(phase => phase.ends),
      [{ duration: 60 }, { duration: 15 }]);
  }
  assert.deepEqual(levels('enemy_1506_patrt').map(row => row.hp), [45000, 60000]);
  assert.deepEqual(levels('enemy_1503_talula')[0].fight?.[0].ends, { hpRatio: 0.5 });
  assert.deepEqual(levels('enemy_1533_stmkgt')[0].fight?.[1].ends, { duration: 8 });
  assert.deepEqual(defenses(0, 'enemy_1533_stmkgt'), [['First form', 2000, 40], ['Second form', 500, 0]]);
  assert.deepEqual(defenses(1, 'enemy_1533_stmkgt'), [['First form', 2400, 40], ['Second form', 400, 0]]);
  assert.deepEqual(defenses(0, 'enemy_1165_duhond'), [['Refraction active', 0, 70], ['Silenced', 0, 0]]);
  assert.deepEqual(defenses(0, 'enemy_1172_dugago')?.slice(0, 3), [
    ['Ground', 550, 70], ['Statue', 1350, 100], ['Flying', 550, 70],
  ]);
  assert.deepEqual(defenses(0, 'enemy_1353_esabr'), [['Normal', 100, 0], ['Overload', 300, 30]]);
  assert.deepEqual(defenses(0, 'enemy_1372_ltntpt'), [['Melancholic variation', 200, 15], ['Passionate variation', 100, 15]]);
  assert.deepEqual(defenses(0, 'enemy_1509_mousek'), [['Barrier active', 3350, 30], ['Barrier broken', 350, 30]]);
  assert.deepEqual(defenses(0, 'enemy_1530_white'), [['First form', 1200, 70], ['Second form', 400, 20]]);
  assert.deepEqual(defenses(1, 'enemy_1554_lrtsia'), [['First form', 500, 80], ['Second form', 2500, 40]]);
  assert.equal(levels('enemy_1528_manfri')[0].forms, undefined);
  assert.match(levels('enemy_1528_manfri')[0].defenseNote ?? '', /Only base defenses/);
  for (const row of enemies.flatMap(enemy => enemy.levels)) {
    assert.ok([row.def, row.res, row.elementalRes, row.injuryRes].every(Number.isFinite));
    assert.ok(row.hp === undefined || row.hp > 0);
    if (!row.forms) continue;
    assert.equal(new Set(row.forms.map(form => form.id)).size, row.forms.length);
    assert.ok(row.forms.every(form => Number.isFinite(form.def) && Number.isFinite(form.res)));
  }
  assert.ok(enemies.some(enemy => enemy.id === 'enemy_10009_sggem' && enemy.levels[0].hp === 20));
});

test('a periodic source restarts on the first eligible contact after fallout', () => {
  const build = { ...createBuild('yu', 1), skill: 0 };
  const t = { ...dummy, tier: 'Grunt' as const };
  const perHit = calculate(build, t).injury;
  const r = firstBurst(build, { ...t, thresholdOverride: perHit * 3 });
  assert.equal(r.count, 3);
  assert.equal(r.seconds, 2);
  assert.equal(r.recovery, 10);
  assert.equal(r.repeat, 12);
  assert.equal(firstBurst(build, { ...t, thresholdOverride: perHit }).seconds, 0);
});

test('Tragodia S3 resets the mark on burst and reapplies it after accelerated recovery', () => {
  const build = { ...createBuild('phatm2', 1), skill: 3 };
  const r = firstBurst(build, dummy);
  near(r.seconds!, 5); // The fifth second's independent tick reaches the boss threshold.
  near(r.recovery!, 10 / 1.5);
  near(r.repeat!, 12.8);
  const s1 = firstBurst({ ...build, skill: 1 }, dummy);
  near(s1.recovery!, 10);
  near(s1.seconds!, 8);
  const summon = firstBurst({ ...build, skill: 2, stage: 3 }, dummy, 'summon');
  near(summon.seconds!, 5.5);
  assert.equal(summon.repeat, null);
  assert.equal(summon.limited, true);
});

test('Corrosion recovery handles both faster recovery and physical hit cooldown reductions', () => {
  const thumpy = { ...createBuild('thumpy', 1), skill: 0 };
  const r = firstBurst(thumpy, dummy);
  near(r.recovery!, 5);
  assert.ok(firstBurst({ ...thumpy, potential: 3 }, dummy).recovery! < r.recovery!);
  const botany = firstBurst({ ...createBuild('botany', 2), skill: 2 }, dummy);
  near(botany.recovery!, 8 / 1.25);
  near(botany.repeat!, 16.5);
});

test('externally triggered injury returns a count without inventing an action interval', () => {
  const r = firstBurst({ ...createBuild('yu', 1), skill: 1 }, dummy);
  assert.ok(r.count! > 1);
  assert.equal(r.seconds, null);
  assert.equal(r.repeat, null);
});

test('burn fields scale injury with Arts damage dealt and Botani S1 uses its opening bonus once', () => {
  const blaze = { ...createBuild('blaze2', 1), skill: 1 };
  near(calculate(blaze, { ...dummy, res: 50 }).injury, calculate(blaze, dummy).injury / 2);
  const botani = { ...createBuild('botany', 1), skill: 1 };
  const injury = calculate(botani, dummy).injury;
  assert.equal(firstBurst(botani, { ...dummy, thresholdOverride: 2 * injury }).count, 3);
  const thumpy = { ...createBuild('thumpy', 1), skill: 0, stage: 3 };
  near(calculate(thumpy, dummy, 1).atk - calculate(thumpy, dummy).atk, 5);
});

test('normal attacks from casters, ritualists and summoners respect RES', () => {
  for (const id of ['warmy', 'nymph', 'ebnhlz', 'threye', 'ling', 'deepcl']) {
    const build = { ...createBuild(id, 1), skill: 0, stage: 0 };
    const r = calculate(build, { ...dummy, def: 9999, res: 40 });
    near(r.components.Arts, r.atk * 0.6);
    assert.equal(r.components.Physical, 0);
  }
});

test('Exusiai mitigates every shot independently and uses the equipped module on aerial targets', () => {
  const build = createBuild('angel', 1);
  const wall = { ...dummy, def: 10000 };
  for (const [skill, shots, scale] of [[0, 1, 1], [1, 3, 1.45], [2, 4, 1.25], [3, 5, 1.1]]) {
    const r = calculate({ ...build, skill }, wall);
    near(r.damage, shots * r.atk * scale * .05);
    if (skill === 1) assert.equal(r.dps, null);
  }
  const equipped = { ...build, stage: 3 };
  const grounded = calculate(equipped, dummy);
  near(calculate({ ...equipped, traitActive: true }, dummy).damage, grounded.damage * 1.1);
  const normal = calculate({ ...build, skill: 0 }, dummy);
  assert.ok(calculate(build, dummy).interval! < normal.interval!);
});

test('Exusiai alternate module applies ground ASPD and staged DEF ignore independently', () => {
  const b = { ...createBuild('angel', 1), stage: 3, alternateModule: true };
  const t = { ...dummy, def: 400 };
  const r = calculate(b, t);
  near(calculate({ ...b, penetrationStacks: 25 }, t).damage - r.damage, 250 * 5);
  near(calculate({ ...b, stage: 2, penetrationStacks: 25 }, t).damage -
    calculate({ ...b, stage: 2 }, t).damage, 150 * 5);
  const ground = calculate({ ...b, traitActive: true }, t);
  near(ground.damage, r.damage);
  assert.ok(ground.interval! < r.interval!);
});

test('Exusiai MAR-Y carries shots from normal attacks into S3 and tracks HP one volley at a time', () => {
  const build = { ...createBuild('angel', 1), skill: 3, stage: 3, alternateModule: true };
  const target = { ...dummy, def: 250 };
  const model = damageTimeline(build, target)!;
  const sample = (time: number) => damageAtTime(model, time, 5);
  near(sample(0).dps, (713.38 - 250) / .9);
  assert.deepEqual(sample(5).penetration, { stacks: 5, cap: 25, ignore: 50 });
  // The first S3 volley consumes stacks 5 through 9 and leaves 10.
  const volley = 5 * (784.718 - 250) + 50 + 60 + 70 + 80 + 90;
  near(sample(5).dps, volley / .8);
  assert.equal(sample(5.4).penetration?.stacks, 10);
  assert.deepEqual(sample(7.8).penetration, { stacks: 25, cap: 25, ignore: 250 });
  near(sample(7.8).dps, 5 * 784.718 / .8);
  near(sample(20).dps, 713.38 / .9);
  const run = simulateEnemyHp({ build, target, activation: 5, duration: 45, maxHp: 30000 })!;
  near(hpAt(run.points, 5.39), 30000 - 5 * (713.38 - 250) - 100);
  near(hpAt(run.points, 5.4), hpAt(run.points, 5.39) - volley);
  assert.equal(run.defeatedAt, 11);
  near(hpAt(run.points, 11), 0);
  const repeats = damageCasts(model, 5, 80, true);
  assert.deepEqual(repeats.map(c => c.start), [10, 55]);
  near(damageAtTime(model, 55, repeats).dps, 5 * 784.718 / .8);
  for (const variant of [{ stage: 1 }, { alternateModule: false }, { stage: 0 }])
    assert.equal(damageTimeline({ ...build, ...variant }, target)!.penetration, undefined);
});

test('MAR-Y2 S2 starts at selected stacks and handles the cap and per-hit floor', () => {
  const build = { ...createBuild('angel', 1), skill: 2, stage: 2, alternateModule: true, penetrationStacks: 23 };
  const target = { ...dummy, def: 980 };
  const model = damageTimeline(build, target)!;
  assert.equal(damageAtTime(model, 0, 0).penetration?.ignore, 138);
  assert.equal(damageAtTime(model, .9, 0).penetration?.ignore, 150);
  const raw = calculate(build, dummy).damage / 4;
  const volley = [23, 24, 25, 25].reduce((sum, n) => sum + Math.max(.05 * raw, raw - 980 + n * 6), 0);
  near(damageAtTime(model, 0, 0).dps, volley / .9);
  const run = simulateEnemyHp({ build, target, activation: 0, duration: .9, maxHp: 10000 })!;
  near(hpAt(run.points, .9), 10000 - volley);
});

test('MAR-Y S1 replaces one attack on the offensive recovery frame with ASPD bonuses', () => {
  for (const variant of [{ potential: 3 }, { traitActive: true }]) {
    const build = { ...createBuild('angel', 1), skill: 1, stage: 3, alternateModule: true, ...variant };
    const model = damageTimeline(build, initialTarget)!;
    const run = simulateEnemyHp({ build, target: initialTarget, activation: 0, duration: 45, maxHp: 100000, repeat: true })!;
    assert.equal(run.openingHits.size, 10);
    const first = run.casts[0].start;
    const volley = calculate(build, initialTarget).damage + 40 + 50 + 60;
    near(run.openingHits.get(first)!, volley);
    near(hpAt(run.points, first - .001) - hpAt(run.points, first), volley);
    assert.equal(damageAtTime(model, first, run.casts).penetration?.stacks, 7);
  }
});

test('MAR-Y preserves the hit that triggered revival and expires after five seconds without damage', () => {
  const build = { ...createBuild('angel', 1), skill: 0, stage: 3, alternateModule: true };
  const target = { ...dummy, def: 250 };
  const form = { name: 'First', def: 250, res: 0 };
  for (const duration of [2, 6]) {
    const fight = [{ ...form, ends: { hpRatio: 0 } }, { ...form, invulnerable: true, ends: { duration } },
      { ...form, restore: 1 }];
    const run = simulateEnemyHp({ build, target, maxHp: 900, fight, activation: 5, duration: 15 })!;
    const model = fullFightDamageTimeline(build, run.phases)!;
    assert.equal(damageAtTime(model, 1.8, []).dps, 0);
    assert.equal(damageAtTime(model, 3.9, []).penetration?.stacks, 2);
    const short = duration === 2;
    if (!short) assert.equal(damageAtTime(model, 6.8, []).penetration?.stacks, 0);
    near(hpAt(run.points, short ? 4.5 : 8.1), 900 - (short ? 483.38 : 463.38));
  }
});

test('Ch’en splits Unsheath into independently mitigated packets and amplifies skill damage after defense', () => {
  const b = {...createBuild('chen', 1), skill: 2, stage: 3};
  const r = calculate(b, {...dummy, def: 600, res: 75});
  near(r.components.Arts, 5 * r.atk * .25 * 1.1);
  near(r.components.Physical, (5 * r.atk - 600) * 1.1);
  near(calculate({...b, skill: 0}, dummy).damage, r.atk * 2);
  near(calculate({...b, skill: 3}, dummy).damage, r.atk * 3.2 * 10 * 1.1);
});
test('Virtuosa stacks the skill with her aura and amplifies only the bonus portion of Mental Inversion on S3', () => {
  const b = {...createBuild('cello', 1), stage: 3};
  const s3 = calculate(b, dummy);
  near(s3.damage, 0);
  near(s3.injury, s3.atk * .1 * (1 + .33 * 2.5) * 1.18);
  for (const skill of [1,2,3]) {
    const r = firstBurst({...b, skill}, dummy);
    assert.ok(r.seconds !== null && r.seconds >= 0);
    if (skill !== 2) assert.ok(r.repeat !== null && r.repeat >= 15);
  }
  const s2 = calculate({...b,skill:2}, dummy);
  near(s2.periodic, s2.atk * .1 * 1.33 * 1.18);
  near(s2.injury, s2.atk * .25 * 1.33 * 1.18);
  near(calculate({...b,skill:1}, {...dummy,burst:'Necrosis'}).damage,0);
});

test('the model words every source, note and condition in full English', () => {
  // The page words these through DPS_MODEL_TEXT. A missing parameter would leave a {placeholder}.
  const unworded = /[{}]|undefined|\[object/;
  for (const p of fullProfiles()) for (const slot of [0, ...p.skills.map(skill => skill.slot)]) for (const on of [false, true]) {
    const b = normalize({ ...buildFromProfile(p, 1), skill: slot, rank: 10, stage: on ? 3 : 0, traitActive: on, lastStand: on,
      alternateModule: on, targetCount: on ? 3 : 1, plotSummon: on });
    const r = calculate(b, { ...initialTarget, burst: on ? 'Necrosis' : 'None' });
    const words = [inEnglish(buildLabel(b), ' · '), inEnglish(buildConditions(b), ' · '), inEnglish(r.source), inEnglish(r.note),
      inEnglish(damageBasis(r)), ...r.effects.flatMap(e => [inEnglish(e.label), inEnglish(e.condition)]),
      inEnglish(r.healing?.note), inEnglish(r.healing?.conditional?.label)];
    for (const text of words) assert.doesNotMatch(text, unworded, `${p.id} S${slot}: ${text}`);
    assert.ok(inEnglish(r.source), `${p.id} S${slot} names its source`);
  }
});

test('skill damage separates active attacks, conditional finishers, ticks and healing', () => {
  const roster = fullProfiles();
  const build = (id: string, skill: number) => ({ ...buildFromProfile(roster.find(p => p.id === id)!, 1), skill });
  const mlynar = build('mlynar', 3);
  const slash = calculate(mlynar, initialTarget);
  assert.equal(slash.coverage, 'partial');
  near(slash.dps!, (385 * 5 * 1.8 * 1.10 - 400 + 385 * 5 * .12) / 1.2);
  assert.equal(buildTargetLimit(mlynar).maximum, 5);
  near(calculate(build('mlynar', 2), initialTarget).dps!, 2 * (385 * 3 * 1.9 * 1.10 - 400) / 1.5);
  assert.match(inEnglish(slash.note), /before kills/);

  const gnosis = calculate(build('gnosis', 3), initialTarget);
  near(gnosis.dps!, 535 * 1.5 * 0.95 / 0.7);
  near(gnosis.effects[0].amount, 535 * 6 * 1.5 * 0.95);
  assert.match(inEnglish(gnosis.effects[0].condition), /Frozen/);
  const immune = calculate({ ...build('gnosis', 3), gnosisStatus: 'immune' }, initialTarget);
  near(immune.dps!, 535 * .8 / .7);
  assert.equal(immune.effects.length, 0);
  near(calculate(build('gnosis', 1), initialTarget).damage, 535 * 1.7 * (1.25 * .8 + 1.5 * .95));
  near(calculate(build('gnosis', 2), initialTarget).damage, 535 * 2 * 1.25 * .8);
  near(calculate({ ...build('gnosis', 2), gnosisStatus: 'frozen' }, initialTarget).damage, 535 * 2 * 1.5 * .95);
  const absinthe = calculate(build('absin', 2), initialTarget);
  near(absinthe.dps!, 703 * 4 * 0.9 * 0.8 / 1.6);
  assert.equal(absinthe.strikes, 4);
  assert.match(inEnglish(absinthe.note), /50%/);

  const bassline = calculate(build('baslin', 2), initialTarget);
  assert.equal(bassline.dps, null);
  assert.equal(bassline.damage, 0);
  near(bassline.hps!, 523 * 1.8 / 2.5);
  const ifrit = calculate(build('ifrit', 3), initialTarget);
  assert.equal(ifrit.interval, 1);
  assert.equal(ifrit.hit!.res, 0);
  assert.equal(slash.hit, undefined);
  near(slash.components.True, 385 * 5 * .12);
  near(gnosis.hit!.beforeDefense, 535 * 1.5);
  near(absinthe.hit!.beforeDefense, 703 * 0.9);
  assert.equal(bassline.hit, undefined);
  near(ifrit.dps!, 1050 * 1.4);
  const volley = calculate(build('angel', 3), initialTarget);
  assert.equal(volley.coverage, 'reviewed');
  assert.equal(volley.strikes, 5);
  near(volley.hit!.beforeDefense, 667.8 * 1.1);
  near(volley.hit!.def, initialTarget.def);
  near(volley.dps!, 5 * (667.8 * 1.1 - 400) / 0.8);
});

test('rank caps, per-target repeats, trait packets and RES ignore use the selected build', () => {
  const roster = fullProfiles();
  const build = (id: string, skill: number) => ({ ...buildFromProfile(roster.find(p => p.id === id)!, 1), skill });
  const bellone = build('demetr', 2);
  assert.equal(buildTargetLimit({ ...bellone, rank: 3 }).maximum, 2);
  assert.equal(buildTargetLimit({ ...bellone, rank: 4 }).maximum, 3);
  const blue = calculate({ ...build('bluep', 2), targetCount: 3 }, initialTarget);
  near(blue.primaryDamage, (915 - 400) * 2 + 75 * .8);
  near(blue.damage, (915 - 400) * 4 + 3 * 75 * .8);
  near(blue.components.Arts, 3 * 75 * .8);
  const bagpipe = calculate(build('bpipe', 3), initialTarget);
  near(bagpipe.dps!, 3 * (.75 * (671 * 2.2 - 400) + .25 * (671 * 2.2 * 1.3 - 400)) / 1.7);
  const flinger = calculate(build('rosmon', 0), initialTarget);
  near(flinger.damage, (748 * 1.08 - 240) + (748 * 1.08 * 0.5 - 240));
  assert.equal(flinger.hit, undefined);
  assert.equal(blue.hit, undefined);
  const pozemka = calculate(build('bgsnow', 1), { ...initialTarget, def: 1800 });
  const shot = 946 * 1.6;
  near(pozemka.damage, 0.6 * shot * 0.05 + 0.4 * (shot * 2.25 - 1800));
  assert.equal(pozemka.hit, undefined);
  const tomimi = calculate(build('tomimi', 1), initialTarget);
  near(tomimi.components.Physical, 635 * 2 - 400);
  const greyThroat = calculate(build('swllow', 1), initialTarget);
  assert.equal(greyThroat.strikes, 2);
  near(greyThroat.attackInterval, 28 / 30);
  const typhon = build('typhon', 2);
  near(calculate(typhon, initialTarget).damage, calculate({ ...typhon, targetCount: 2 }, initialTarget).damage);
  const chain = calculate({ ...build('pudd', 2), targetCount: 4 }, initialTarget);
  near(chain.damage, chain.primaryDamage * (1 + 0.85 + 0.85 ** 2 + 0.85 ** 3));
  near(calculate(build('durnar', 2), initialTarget).components.Arts, 648 * 1.87 * 0.8);
  const abjurer = calculate(build('flwr2', 2), initialTarget);
  assert.equal(abjurer.dps, null);
  near(abjurer.healingPerHeal!, abjurer.atk * 0.75);
  const talulah = calculate(build('oxi', 2), initialTarget);
  assert.equal(talulah.dps, null);
  near(talulah.components.Arts, 965 * 3 * 0.8);
  assert.equal(buildTargetLimit(build('weedy', 3)).assumptionLimit, true);
  for (const [elite, potential, ignore] of [[1, 1, 12], [1, 5, 14], [2, 1, 20], [2, 5, 22]]) {
    const surtr = calculate({ ...build('surtr', 2), elite, potential, targetCount: 2 }, { ...initialTarget, res: 60 });
    near(surtr.primaryDamage, surtr.atk * (0.4 + ignore / 100));
  }
  for (const id of ['ray', 'coldst', 'snhunt']) {
    const loaded = calculate(build(id, 0), initialTarget);
    assert.ok(loaded.damage > 0);
    assert.equal(loaded.dps, null);
  }
  for (const b of [build('therex', 0), build('flamtl', 1), build('forcer', 1), build('mlynar', 0)]) {
    const out = calculate(b, initialTarget);
    assert.equal(out.coverage, 'unmodeled', b.operator);
    assert.equal(out.dps, null);
    assert.equal(out.damage, 0);
    assert.equal(out.hps, null);
  }
});

test('an older roster recompiles every archived rank from its original text', () => {
  const operators = deploymentAllies();
  const stale = structuredClone(operators);
  for (const op of stale) for (const skill of op.skills) if (skill.archive) {
    delete skill.archive.modelVersion;
    skill.archive.actions.fill(null);
    for (const rank of skill.ranks) rank.atk_scale = 99;
  }
  const merge = (entries: Profile[]) => mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: entries, enemyIcons: {} }, profiles);
  const fresh = merge(operators);
  const upgraded = merge(stale);
  for (const [index, op] of fresh.entries()) for (const [offset, skill] of op.skills.entries()) {
    const result = upgraded[index].skills[offset];
    const label = op.name + ' S' + skill.slot;
    assert.deepEqual(result.archive, skill.archive, label);
    assert.deepEqual(result.ranks, skill.ranks, label);
  }
});

test('self buffs and critical strikes respect potential, promotion and the per-hit floor', () => {
  const roster = fullProfiles();
  const build = (id: string, skill: number) => ({ ...buildFromProfile(roster.find(p => p.id === id)!, 1), skill });
  const kroos = build('kroos', 1);
  for (const [level, potential, probability, multiplier] of [[54, 1, .1, 1.5], [55, 1, .2, 1.5], [55, 5, .2, 1.6]]) {
    const enemy = { ...initialTarget, def: 700 };
    const hit = calculate({ ...kroos, level, potential }, enemy);
    const raw = hit.base * 1.4;
    near(hit.damage, 2 * (raw * .05 * (1 - probability) + (raw * multiplier - 700) * probability));
    assert.equal(hit.dps, null);
  }
  const ash = build('svrash', 3);
  near(calculate(ash, initialTarget).dps!, (763 * 3.1 - 400) / 1.3);
  const ashP5 = calculate({ ...ash, potential: 5 }, initialTarget);
  near(ashP5.dps!, (ashP5.base * 3.12 - 400) / 1.3);
  near(calculate(build('amgoat', 3), initialTarget).dps!, 735 * 2.44 * .8 / .5);
  const finisher = calculate({ ...build('gnosis', 3), potential: 5 }, { ...initialTarget, res: 80 });
  near(finisher.effects[0].amount, finisher.base * 6 * 1.54 * .35);
});
