import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuild, selectedModule, type Profile } from '../../lib/dps/build';
import { buildTargetLimit, normalize } from '../../lib/dps/buildLimits';
import { buildStats, summonStats } from '../../lib/dps/buildStats';
import { moduleData } from '../../lib/dps/moduleData';

const phase = { maxLevel: 90, start: 100, end: 278, interval: 1, block: 2 };
const gear = (name: string) => ({
  name, level: 60, stages: [1, 2, 3].map(() => ({
    stats: { atk: 10, def: 5, attack_speed: 3, block_cnt: 1 },
    tokenStats: { drone: { atk: 20, attack_speed: 15 } },
    trait: {}, talents: { 0: [
      { elite: 2, level: 60, potential: 1, values: { attack_speed: 12 } },
      { elite: 2, level: 60, potential: 3, values: { attack_speed: 15 } },
    ] },
  })),
});
const profile: Profile = {
  id: 'angel', name: 'Fixture', region: 'EN', rarity: 6, branch: 'Marksman', normalTargets: 'block',
  phases: [phase, phase, phase], trust: 50, potential: [{ ATK: 10, ATTACK_SPEED: 2 }, { DEF: 20, ATTACK_SPEED: 3 }],
  talents: [[{ elite: 1, level: 70, potential: 1, values: { attack_speed: 6 } }]], skills: [],
  module: gear('MAR-X'), alternateModule: gear('MAR-Y'), thirdModule: gear('TEST'),
};
const build = { ...createBuild(profile, 7), alternateModule: true, level: 60, stage: 3, potential: 3, trust: 99 };

test('level and promotion gate a selected module before it can increase the target limit', () => {
  const input = { ...build, level: 59.4, targetCount: 20 };
  const low = normalize(input);
  assert.deepEqual([low.level, low.stage, low.targetCount], [59, 0, 2]);
  assert.equal(input.stage, 3);
  assert.equal(moduleData(low), undefined);
  assert.equal(buildStats(low).first.attack_speed, 6);
  assert.equal(normalize({ ...build, elite: 1 }).stage, 0);
  assert.equal(buildTargetLimit(build).maximum, 3);
  assert.equal(normalize({ ...input, level: 59.5 }).targetCount, 3);
  assert.equal(normalize({ ...build, targetCount: Infinity }).targetCount, 1);
  assert.equal(selectedModule({ ...build, thirdModule: true })?.name, 'TEST');
});

test('interpolated ATK, paired trust steps and module talents honor the selected potential', () => {
  const stats = buildStats(build);
  assert.equal(stats.base, 218 + 49 + 10 + 10);
  assert.equal(stats.baseSpeed, 108);
  assert.equal(stats.defense, undefined);
  assert.equal(buildStats({ ...build, trust: 100 }).base, stats.base + 1);
  for (const [potential, speed] of [[2, 12], [3, 15]]) {
    const selected = { ...build, potential };
    assert.equal(buildStats(selected).first.attack_speed, speed);
    assert.equal(moduleData(selected)?.talents[0].attack_speed, speed);
  }
  assert.equal(moduleData({ ...build, stage: 2 })?.talents[0].def_penetrate_fixed, 6);
  assert.equal(moduleData(build)?.talents[0].def_penetrate_fixed, 10);
});

test('archived per-level overrides and capped trust contribute to both ATK and DEF', () => {
  const base = { hp: 800, atk: 200, def: 0, res: 0, dp: 10, block: 1, redeploy: 70, interval: 1 };
  const stats = { elite: 2, minLevel: 1, maxLevel: 90, base, max: base, rangeId: '',
    overrides: { '60': { atk: 432, def: 321 } } };
  const buildStatsTable = { phases: [stats, stats, stats], trust: { hp: 0, atk: 50, def: 100 } };
  const result = buildStats({ ...build, trust: 200, character: { ...profile, buildStats: buildStatsTable } });
  assert.equal(result.base, 432 + 50 + 10 + 10);
  assert.equal(result.defense, 321 + 100 + 20 + 5);
});

test('repeated equipment groups preserve table order and use the last matching value', () => {
  const archet = { ...build, operator: 'archet', alternateModule: false, character: { ...profile, id: 'archet' } };
  const data = moduleData(archet);
  assert.deepEqual(data?.groups.filter(group => group.slot === '0').map(group => group.values.interval), [2.2, 1.8]);
  assert.equal(data?.talents[0].interval, 1.8);
});

test('summons use their own keyframes and token bonuses, with at least one frame per attack', () => {
  const token = { id: 'drone', name: 'Drone', phases: [phase, phase, { ...phase, interval: 1.01, start: 200, end: 378 }] };
  assert.deepEqual(summonStats(build, token, 20), { atk: 318 + 20, interval: 22 / 30 });
  assert.equal(summonStats(build, token, 100000).interval, 1 / 30);
});
