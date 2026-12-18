import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateBuild, createBuild, skillRank, type BuildResult } from '../../endfield/lib/build';
import { snapshotRecords } from '../../endfield/lib/files';
import { operatorBuildData } from '../../endfield/lib/pageData';
import { calculateSkillEffects } from '../../endfield/lib/skillEffects';

const stats = (values: Record<string, number> = {}, potential = 0): BuildResult => ({
  stats: Object.entries({ ATK: 1000, 'Critical Rate': 25, 'Critical DMG': 50, ...values }).map(([name, value]) =>
    ({ name, value, base: value, percent: false })),
  effects: Array.from({ length: potential }, () => ({ name: '', description: '' })), sets: [], skills: [],
});
function preview(id: string, metrics: Record<string, string>, result: BuildResult, mode: 'normal' | 'critical' | 'average' = 'normal') {
  return calculateSkillEffects(id, { stats: Object.entries(metrics).map(([name, value]) => ({ name, value })) },
    result, 'Nature', mode).filter(row => row.kind !== 'rank');
}

test('Kay deals Physical basics and Nature skills, with direct boosts scoped to the specific hits', () => {
  const sheet = stats({ 'Physical DMG Bonus': 5, 'Nature DMG Bonus': 20, 'All DMG Bonus': 10, 'Combo Skill DMG Bonus': 15 }, 5);
  const id = 'chr_0040_sweetpie_';
  assert.equal(preview(id + 'NormalAttack', { 'BATK SEQ 1 Multiplier': '100%' }, sheet)[0].value, "1'150");
  const battle = preview(id + 'NormalSkill', { 'DMG Multiplier': '300%', 'Bonus DMG Multiplier per Hot Edgy Naives': '100%' }, sheet);
  assert.deepEqual(battle.map(row => row.value), ["3'900", "1'560"]);
  assert.match(battle[1].formula, /P3/);
  const [hit, sp] = preview(id + 'ComboSkill', { 'DMG Multiplier': '70%', 'SP Recovery': '12' }, sheet);
  assert.deepEqual(hit.sources, ['ATK', 'All DMG Bonus', 'Nature DMG Bonus', 'Combo Skill DMG Bonus']);
  assert.equal(hit.value, "1'218");
  assert.equal(sp.value, '15.6');
  assert.match(hit.formula, /P5/);
  assert.equal(preview(id + 'UltimateSkill', { 'SEQ 2 DMG Multiplier': '200%' }, sheet)[0].value, "3'120");
});

test('energy efficiency includes baseline and leaves conditional additional energy in rank details', () => {
  const rows = preview('chr_0040_sweetpie_ComboSkill', { 'Ultimate Energy Gain': '5', 'Additional Ultimate Energy Gain': '10' },
    stats({ 'Ultimate Gain Efficiency': 150.4 }));
  assert.deepEqual(rows.map(row => row.value), ['7.52']);
  assert.deepEqual(rows[0].sources, ['Ultimate Gain Efficiency']);
});

test('critical hit and expected value use separate sheet inputs and never multiply DoT', () => {
  const metrics = { 'Explosion DMG Multiplier': '100%', 'DMG Over Time Multiplier': '50%' };
  const id = 'chr_0014_aurora_UltimateSkill';
  assert.deepEqual(preview(id, metrics, stats(), 'critical').map(e => e.value), ["1'500", '500']);
  assert.deepEqual(preview(id, metrics, stats(), 'average').map(e => e.value), ["1'125", '500']);
  assert.equal(preview(id, metrics, stats({ 'Critical Rate': 150 }), 'average')[0].value, "1'500");
});

test('healing uses outgoing bonuses, never the caster’s received bonus, and shields use HP or DEF', () => {
  const sheet = stats({ Agility: 200, 'Treatment Bonus': 20, 'Treatment Received Bonus': 80, HP: 7000, DEF: 100, 'Shield Applied': 10 }, 5);
  const [snack] = preview('chr_0040_sweetpie_UltimateSkill', { 'Base Treatment': '180', 'Treatment Increase per Agility': '0.42' }, sheet);
  assert.deepEqual(snack.sources, ['Agility', 'Treatment Bonus']);
  assert.equal(snack.value, '316.8');
  assert.equal(preview('chr_0009_azrila_UltimateSkill', { 'Shield Conversion Ratio (HP)': '18%' }, sheet)[0].value, "1'663.2");
  assert.equal(preview('chr_0020_meurs_ComboSkill', { 'Base Shield': '360', 'Shield Increase per Defense': '2.25' }, sheet)[0].value, '643.5');
});

test('Xaihi and Mimino apply caps to the attribute contribution before potential', () => {
  const amp = { 'Base Cryo Amp': '24%', 'Base Nature Amp': '24%', 'Amp Increase per Intellect': '0.03%', 'MAX Amp from INT': '36%' };
  const id = 'chr_0011_seraph_UltimateSkill';
  assert.deepEqual(preview(id, amp, stats({ Intellect: 400 })).map(e => e.value), ['36%', '36%']);
  assert.deepEqual(preview(id, amp, stats({ Intellect: 1500 }, 5)).map(e => e.value), ['66%', '66%']);
  const [sus] = preview('chr_0039_mimino_UltimateSkill', { 'Base Physical Susceptibility': '10%',
    'Susceptibility Increase per Will': '0.02%', 'Max Susceptibility from Will': '12%' }, stats({ Will: 650 }, 5));
  assert.equal(sus.value, '24.2%');
  assert.deepEqual(sus.sources, ['Will']);
});

test('only the active Arcana applies, including the INT tie-break', () => {
  const metrics = { 'Array Arcana: INT · Susceptibility': '4%', 'Array Arcana: WILL · Base Susceptibility': '4%',
    'Array Arcana: WILL · Max Bonus Susceptibility from Will': '8%', 'Array Arcana: WILL · Will for MAX Bonus Susceptibility': '640' };
  const id = 'chr_0032_lizhiyan_ComboSkill';
  assert.deepEqual(preview(id, metrics, stats({ Intellect: 320, Will: 320 }, 1)).map(e => e.value), ['4%']);
  assert.deepEqual(preview(id, metrics, stats({ Intellect: 319, Will: 320 }, 1)).map(e => e.value), ['14%']);
});

test('Liino’s two identically named coefficients apply to different treatments and the stance end triples the beat', () => {
  const statsList = [
    ['Base Treatment for 1st Treatment', '729'], ['Treatment Increase per Agility', '1.7'],
    ['DMG Multiplier per Beat', '60%'], ['Base Treatment per Beat', '81'], ['Treatment Increase per Agility', '0.19'],
    ['Amp Increase per Will', '0.04%'], ['MAX Amp from Will', '60%'],
  ];
  const rows = calculateSkillEffects('chr_0035_liino_UltimateSkill', { stats: statsList.map(([name, value]) => ({ name, value })) },
    stats({ Agility: 100, Will: 500 }, 5), 'Electric');
  assert.deepEqual(rows.filter(r => r.kind === 'healing').map(r => r.value), ['899', '100', '300']);
  assert.deepEqual(rows.filter(r => r.kind === 'damage').map(r => r.value), ['720', "2'160"]);
  assert.deepEqual(rows.filter(r => r.kind === 'buff').map(r => r.value), ['24%']);
});

test('no multiplier leaks from Purrchena’s ultimate into normal protection or unsupported effects', () => {
  const sheet = stats({}, 5);
  assert.equal(preview('chr_0038_purrche_NormalSkill', { Protection: '90%' }, sheet)[0].value, '90%');
  assert.equal(preview('chr_0038_purrche_UltimateSkill', { Susceptibility: '1.5%' }, sheet)[0].value, '1.8%');
  assert.deepEqual(preview('chr_0031_mifu_NormalSkill', { 'World Splitter DMG Multiplier': '400%' }, sheet), []);
  assert.deepEqual(preview('chr_0034_typhoea_NormalSkill', { 'Power Shot Nature Burst DMG Multiplier': '1.1' }, sheet), []);
});

test('all available ranks retain original metrics and show finite projections with real build stats', async t => {
  const page = await operatorBuildData(snapshotRecords, null);
  if (!page?.operators.some(op => op.skills.some(skill => skill.ranks.length))) return t.skip('Snapshot predates skill ranks');
  for (const op of page.operators) {
    const result = calculateBuild(page.data, { ...createBuild(op.id), potential: 5 });
    for (const skill of op.skills) {
      for (let i = 1; i <= skill.ranks.length; i++) {
        const rank = skillRank(skill, i);
        const effects = calculateSkillEffects(skill.id, rank, result, op.element, 'average');
        assert.equal(effects.filter(e => e.kind === 'rank').length, rank.stats.length, skill.id);
        assert.ok(effects.every(e => !/NaN|Infinity|undefined/.test(e.value + e.formula)), skill.id);
        if (rank.stats.some(m => /DMG Multiplier|BATK|Base Treatment/.test(m.name))) {
          assert.ok(effects.some(e => e.kind === 'healing' || e.kind === 'damage'), skill.id);
        }
      }
    }
  }
});
