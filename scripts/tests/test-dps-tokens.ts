import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Build, type Profile } from '../../lib/dps/calculator';
import { targetControls, chartControls } from '../../lib/dps/controls';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
function build(id: string, slot: number, rank = 10, fields: Partial<Build> = {}) {
  const p = roster.find(op => op.id === id)!;
  return { ...createBuild(p, 1), stage: 0, skill: slot, rank, ...fields };
}
const near = (actual: number | null, expected: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
const neutral = { ...initialTarget, def: 0, res: 0 };

test('every summon or substitute action resolves at all ranks, with recovery preserved for hybrid skills', () => {
  const hybrids = ['blkngt:1', 'kalts:1', 'kalts:2', 'kalts:3', 'vigil:2', 'necras:3', 'makoto:1', 'makoto:3'];
  const damage = ['bstalk:2', 'blkngt:2', 'vigil:1', 'makoto:2', 'radian:1', 'radian:2', 'radian:3', 'toledo:2'];
  for (const key of [...hybrids, ...damage]) {
    const [id, slot] = key.split(':');
    for (let rank = 1; rank <= 10; rank++) {
      const result = calculate(build(id, Number(slot), rank), initialTarget);
      assert.ok(result.available && result.damage > 0 && Number.isFinite(result.damage), key);
      if (hybrids.includes(key)) assert.ok(result.hps || result.healingPerHeal, key);
      assert.ok(result.note.length > 0);
    }
  }
});

test('Mon3tr follows level and promotion separately from Kal’tsit’s healing ATK and speed', () => {
  const first = calculate(build('kalts', 2, 1, { elite: 1, level: 1 }), neutral);
  near(first.damage, 827 * 1.2);
  const active = calculate(build('kalts', 2, 10, { targetCount: 9 }), initialTarget);
  near(active.damage, 3 * (1402 * 1.9 - 400));
  near(active.dps, active.damage / 2);
  near(active.hps, 490 * 30 / 43);
  const scales = [1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.3, 2.6];
  for (const [index, scale] of scales.entries()) {
    const duration = index < 8 ? 18 : index === 8 ? 19 : 20;
    const result = calculate(build('kalts', 3, index + 1), initialTarget);
    const damage = [];
    for (let sec = 0; sec < duration; sec += 2) damage.push(1402 * (1 + scale * (duration - sec) / duration));
    near(result.components.True, damage.reduce((a, b) => a + b) / damage.length);
    near(result.hps, 490 * 30 / 86);
  }
});

test('tactical-point skills use token ATK, separate defense packets, and the correct activation type', () => {
  near(calculate(build('bstalk', 2, 4, { elite: 1, level: 1, trust: 0, potential: 6 }), neutral).damage, 240);
  near(calculate(build('blkngt', 1), neutral).dps, 474 * 1.55 / .8);
  near(calculate(build('blkngt', 2, 10, { targetCount: 3 }), initialTarget).damage, 474 * 2.1 * .8 * 3);
  const pack = calculate(build('vigil', 1), initialTarget);
  near(pack.damage, 371 - (400 - 175) + 2 * 371 * .05);
  const next = calculate(build('vigil', 2, 10, { potential: 5 }), initialTarget);
  near(next.damage, 371 * 2 - (400 - 200) + 371 * .05);
  near(next.healingPerHeal, 1100 * .2);
  assert.equal(next.dps, null);
});

test('Makoto chooses a single channel after mitigation, both axes remain usable, and the alternate phase heals', () => {
  const b = build('makoto', 3);
  const raw = 825 * 1.8 * 2.3;
  const armor = calculate(b, { ...initialTarget, def: 5000 });
  near(armor.components.Arts, raw * .8);
  assert.equal(armor.components.Physical, 0);
  const resist = calculate(b, { ...initialTarget, res: 90 });
  near(resist.components.Physical, raw - 400);
  assert.equal(resist.components.Arts, 0);
  near(calculate(b, neutral).components.Arts, raw);
  near(armor.hps, 825 * 1.8 * .35);
  assert.deepEqual(targetControls([b]).defenses, new Set(['def', 'res']));
  assert.deepEqual(new Set(chartControls([b], initialTarget, 'dps').axes), new Set(['def', 'res']));
  const low = build('makoto', 3, 1, { targetCount: 10 });
  const result = calculate(low, neutral);
  assert.equal(result.targetCount, 3);
  assert.equal(healingMeasures(low, result.healing!, 10).directTargets, 3);
  near(calculate(build('makoto', 1), neutral).healingPerHeal, 825 * 1.8 * .6);
  near(calculate(build('makoto', 2, 10, { potential: 5 }), neutral).damage, (825 + 34) * 1.85 * 2.5);
});

test('the correct attacker supplies Necrass volleys, de Toledo attacks and Raidian towers', () => {
  near(calculate(build('necras', 3, 7), neutral).damage, 678 * 6.5 * 2);
  near(calculate(build('necras', 3, 8), neutral).damage, 678 * 7 * 3);
  near(calculate(build('toledo', 2), initialTarget).damage, 470 * .8 * 1.32);
  near(calculate(build('radian', 1), neutral).damage, 471 + 486 * .12);
  near(calculate(build('radian', 2, 10, { targetCount: 9 }), neutral).damage, (773 + 486 * .12) * 1.8 * 3);
  near(calculate(build('radian', 3), initialTarget).damage, (741 + 486 * .12) * 2.5 * .8 * 1.35);
});
