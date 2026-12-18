import { strict as assert } from 'node:assert';
import test from 'node:test';
import { combatOptions, resetCombatOptions } from '../../components/dps/combatOptions';
import profiles from '../../config/dps-profiles.json';
import { buildConditions, calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { inEnglish } from '../../lib/dps/strings';

const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  profiles.operators as unknown as Profile[]);
function build(id: string, skill: number, module?: string) {
  const p = roster.find(row => row.id === id)!;
  const index = module ? [p.module, p.alternateModule, p.thirdModule].findIndex(m => m?.name === module) : -1;
  if (module) assert(index >= 0, id + ' ' + module);
  return { ...createBuild(p, 0), skill, stage: module ? 3 : 0, alternateModule: index === 1, thirdModule: index === 2 };
}
const controls = (b: Build) =>
  combatOptions(b, { t: k => k, word: inEnglish }).map(c => c.field);

test('Qiubai only offers target control on actions that use the talent', () => {
  for (const skill of [1, 2, 3]) {
    const b = build('qiubai', skill);
    const both = { ...b, control: 'both' as const };
    const affectsDamage = calculate(b, initialTarget).damage !== calculate(both, initialTarget).damage;
    assert.equal(affectsDamage, skill !== 1);
    assert.equal(controls(b).includes('control'), affectsDamage);
    if (skill === 1) assert.deepEqual(buildConditions(both), buildConditions(b));
  }
});

test('one-off casts omit pure ASPD switches while active attacks and revival healing keep them', () => {
  for (const b of [build('chyue', 1, 'FGT-Y'), build('amiya2', 2, 'AFT-X')]) {
    assert(!controls(b).includes('moduleActive'));
  }
  for (const b of [build('surtr', 3, 'AFT-X'), build('flameb', 1, 'DRE-Y')]) {
    assert(controls(b).includes('moduleActive'));
  }
});

test('distance reduces direct Therapist healing unless the skill or WAH-Y removes it', () => {
  for (const b of [build('lumen', 1), build('ceylon', 1), build('nowell', 2), build('lumen', 3, 'WAH-Y'),
    build('finlpp', 0, 'WAH-Y'), build('nowell', 1, 'WAH-Y')]) {
    assert(!controls(b).includes('distantHealingTarget'));
    const far = { ...b, distantHealingTarget: true };
    assert.deepEqual(buildConditions(b), buildConditions(far));
    assert.equal(calculate(b, initialTarget).hps, calculate(far, initialTarget).hps);
  }
  for (const b of [build('whispr', 0), build('lumen', 3, 'WAH-X'), build('nowell', 1)]) {
    assert(controls(b).includes('distantHealingTarget'));
    const near = calculate(b, initialTarget).healingPerHeal!;
    const distant = calculate({ ...b, distantHealingTarget: true }, initialTarget).healingPerHeal!;
    assert(near > 0 && Math.abs(distant / near - 0.8) < 1e-6);
  }
});

test('Lumen distance is consistent on the dedicated profile and merged roster across WAH stages', () => {
  for (const list of [profiles.operators as unknown as Profile[], roster]) {
    const b = createBuild(list.find(p => p.id === 'lumen')!, 1);
    for (const alternateModule of [false, true]) for (const stage of [0, 1, 2, 3]) {
      const current = { ...b, stage, alternateModule, healingTargetHasStatus: true };
      const reduced = !stage || !alternateModule;
      const close = calculate(current, initialTarget).healingPerHeal!;
      const far = calculate({ ...current, distantHealingTarget: true }, initialTarget).healingPerHeal!;
      assert.equal(controls(current).includes('distantHealingTarget'), reduced);
      assert(close > 0 && Math.abs(far / close - (reduced ? 0.8 : 1)) < 1e-6);
    }
  }
});

test('reset clears hidden combat assumptions without altering the selected build', () => {
  const vigil = { ...build('vigil', 3, 'TAC-Y'), potential: 3, rank: 8, trust: 80, level: 88 };
  const reset = resetCombatOptions({ ...vigil, position: 1, moduleActive: true });
  assert.equal(reset.moduleActive, undefined);
  assert.equal(reset.position, undefined);
  assert.deepEqual(calculate(reset, initialTarget), calculate(vigil, initialTarget));
  const reed = { ...build('reed2', 3), reedContacts: 6, reedCinder: true, targetCount: 2 };
  const clear = resetCombatOptions(reed);
  assert.equal(clear.reedCinder, undefined);
  assert.equal(clear.reedContacts, undefined);
  assert.equal(clear.targetCount, 2);
});

test('Muelsyse hides and resets dependent copy stats without changing the selected skill', () => {
  const active = { ...build('mlyss', 2), copyForm: 4, copyAtk: 840, copyFrames: 38, copyCount: 4 };
  for (const key of ['copyForm', 'copyAtk', 'copyFrames', 'copyCount'] as const) assert.ok(controls(active).includes(key));
  const melee = normalize({ ...active, copyForm: 1 });
  assert.equal(melee.copyCount, undefined);
  assert.ok(!controls(melee).includes('copyCount'));
  assert.equal(melee.copyAtk, 840);
  const reset = resetCombatOptions(active);
  for (const b of [reset, normalize({ ...active, copyForm: 0 })]) {
    assert.equal(b.skill, 2);
    for (const key of ['copyForm', 'copyAtk', 'copyFrames', 'copyCount'] as const) assert.equal(b[key], undefined);
    assert.ok(!controls(b).includes('copyFrames'));
  }
  const clamped = normalize({ ...active, copyFrames: 0, copyAtk: 1e5, copyCount: 8 });
  assert.deepEqual([clamped.copyFrames, clamped.copyAtk, clamped.copyCount], [1, 9999, 5]);
});

test('Astgenne’s DEC-X rank changes both Fragile and the displayed time, with separate Arts Amplification', () => {
  for (const [stage, seconds, fragile, amplifier] of [[0, 7, 1.14, 1], [1, 7, 1.14, 1], [2, 6, 1.18, 1.08], [3, 5, 1.19, 1.12]]) {
    const b = { ...build('halo2', 1, 'DEC-X'), stage, damageCondition: true };
    const option = combatOptions(b, { t: k => k, word: inEnglish }).find(c => c.field === 'damageCondition');
    assert.equal(option?.label, 'Enemy in range for over ' + seconds + ' s');
    const r = calculate(b, { ...initialTarget, res: 0 });
    assert.ok(Math.abs(r.damage - r.atk * fragile * amplifier) < 1e-6);
  }
  for (const [stage, cap] of [[0, 18], [1, 18], [2, 23], [3, 25]]) {
    const b = { ...build('halo2', 1, 'DEC-Y'), stage, talentStacks: 99 };
    const r = calculate(b, initialTarget);
    const aspd = 100 + cap + (b.character.module?.stages[stage - 1]?.stats.attack_speed ?? 0);
    assert.equal(r.attackInterval, Math.round(1.9 * 3000 / aspd) / 30);
    assert.ok(Math.abs(r.atk - r.base * (stage === 3 ? 2.12 : 2)) < 1e-6);
  }
});

test('single charged attacks omit speed-only stacks and keep the DEC-Y full ATK option', () => {
  for (const b of [build('halo', 1), build('halo', 1, 'CHA-Y'), build('halo2', 2), build('halo2', 2, 'DEC-X')])
    assert.ok(!controls(b).includes('talentStacks'));
  const upgraded = build('halo2', 2, 'DEC-Y');
  assert.ok(controls(upgraded).includes('talentStacks'));
  assert.ok(calculate({ ...upgraded, talentStacks: 25 }, initialTarget).damage > calculate(upgraded, initialTarget).damage);
});
