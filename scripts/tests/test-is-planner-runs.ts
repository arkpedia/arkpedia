import { test } from 'node:test';
import type { NextApiRequest, NextApiResponse } from 'next';
import handler from '../../pages/api/ccb/operator/[name]';
import type { OperatorBuildData } from '../../lib/ccb/types';
import { accountBuild, calculateOperatorBuild } from '../../lib/ccb/operatorBuild';
import { existsSync, readFileSync } from 'node:fs';
import { enemyStats } from '../../lib/is-planner/stages';
import type { StageBook } from '../../lib/is-planner/stageTypes';
import assert from 'node:assert/strict';
import { modifiedStats } from '../../lib/ccb/modifiers';
import { allowedOptions, allowedSquads, defaultRunState, runBuffs, selectedOptions } from '../../lib/is-planner/runs';
import type { RunData, RunEffect, RunItem } from '../../lib/is-planner/runTypes';

const stat = (key: string, field: string, value: number): RunEffect =>
  ({ key, selector: {}, blackboard: [{ key: field, value }] });
const item = (id: string, rest: Partial<RunItem>): RunItem => ({ id, name: id, description: 'Rule', ...rest });
const empty = (season: number): RunData => ({ season, mechanics: [], artifacts: [], squads: [], endings: [] });
const cost = (value: number) => stat('char_attribute_add', 'cost', value);

test('Sightseeing and Calm Seas never stack a manually selected starting relic twice', () => {
  for (const [id, season] of [['rogue_1_relic_a01', 2], ['rogue_2_relic_grace_52', 3]] as const) {
    const data = empty(season);
    data.artifacts = [item(id, { effects: [stat('char_attribute_additive_mul', 'max_hp', 0.45)] })];
    const state = defaultRunState(data);
    assert.equal(runBuffs(data, state, 0).contracts.length, 0);
    assert.equal(runBuffs(data, state, -1).contracts.length, 1);
    state.artifacts = [id, id];
    const result = runBuffs(data, state, -1);
    assert.equal(result.contracts.length, 1);
    assert.equal(modifiedStats({ hp: 1000 }, result.contracts, { side: 'operator' }).hp, 1450);
    assert.equal(modifiedStats({ hp: 1000 }, result.contracts, { side: 'enemy' }).hp, 1000);
  }
});

test('ingot buffs use complete groups of five, unknown count stays a rule, profession scope survives', () => {
  const data = empty(2);
  const guard = stat('char_blockcnt_add', 'value', 1);
  guard.selector.professionMask = 1;
  data.artifacts = [item('chalice', { aspdPerFiveIngots: 7 }), item('block', { effects: [guard] })];
  const state = { ...defaultRunState(data), artifacts: ['chalice', 'block'] };
  assert.equal(runBuffs(data, state).notes.length, 1);
  const result = runBuffs(data, { ...state, ingots: 14 });
  assert.equal(result.notes.length, 0);
  const stats = (className: string) =>
    modifiedStats({ aspd: 100, block: 2 }, result.contracts, { side: 'operator', className });
  assert.deepEqual(stats('Guard'), { aspd: 114, block: 3 });
  assert.deepEqual(stats('Vanguard'), { aspd: 114, block: 2 });
});

test('difficulty gates squads and Hours, intensified effects replace earlier versions', () => {
  const data = empty(6);
  data.squads = [item('upgraded', { minDifficulty: 9, effects: [cost(1)] })];
  const hours = { id: 'hours', name: 'Hours', description: '', multiple: true, options: [
    item('dim', { exclusive: 'first', maxDifficulty: 5, effects: [cost(2)] }),
    item('clear', { exclusive: 'first', minDifficulty: 6, effects: [cost(3)] }),
    item('awake', { exclusive: 'first' }), item('another', { exclusive: 'second' }),
  ] };
  data.mechanics = [hours];
  assert.equal(allowedOptions(hours, 5).length, 3);
  assert.equal(allowedSquads(data, 8).length, 0);
  assert.deepEqual(selectedOptions(hours, ['dim', 'clear', 'another', 'awake'], 9).map(x => x.id), ['awake', 'another']);
  const state = { ...defaultRunState(data), squad: 'upgraded', choices: { hours: ['dim', 'clear'] } };
  const dp = (level: number) => modifiedStats({ dp: 10 }, runBuffs(data, state, level).contracts, { side: 'operator' }).dp;
  assert.equal(dp(5), 12);
  assert.equal(dp(6), 13);
  assert.equal(dp(9), 14);
});

test('tosses apply conditional effects once and leave unsimulated rules visible', () => {
  const data = empty(6);
  const extra = stat('enemy_attribute_add', 'magic_resistance', 20);
  data.mechanics = [{ id: 'tongbao', name: 'Tongbao', description: '', multiple: true, options: [
    item('risk', { effects: [stat('enemy_attribute_add', 'magic_resistance', 10)], dreadfulOrRemnant: [extra] }),
    item('painter', { effects: [stat('char_attribute_add', 'attack_speed', -20)], remnant: [stat('char_attribute_add', 'attack_speed', 80)] }),
    item('conditional', { partial: true, effects: [cost(-1)] }), item('unmodeled', {}),
  ] }];
  const state = { ...defaultRunState(data), choices: { tongbao: ['risk', 'painter', 'conditional', 'unmodeled'] } };
  const stats = (floor: string, kind: string) => {
    const { contracts, applied, notes } = runBuffs(data, state, 0, { floor, kind });
    assert.equal(notes.length, 2);
    assert.equal(applied.length, 3);
    return [modifiedStats({ res: 0 }, contracts, { side: 'enemy' }).res,
      modifiedStats({ aspd: 100 }, contracts, { side: 'operator' }).aspd];
  };
  assert.deepEqual(stats('2', 'Operation'), [10, 80]);
  assert.deepEqual(stats('3', 'Dreadful Foe'), [30, 80]);
  assert.deepEqual(stats('Remnant', 'Dreadful Foe'), [30, 160]);
});

for (const [season, id, control, effect, statName, multiplier, matched, other] of [
  [4, 'ro3_n_1_4', 'collapse', 'Non-linear Movement', 'hp', 1.15, 'Tainted Carcass', 'Hornbeast'],
  [5, 'ro4_n_1_1', 'epochs', 'King of Sarkaz · Formative', 'atk', 1.2, 'Sarkaz Swordsman', 'Hound'],
  [6, 'ro5_n_1_1', 'hours', 'Shen-Chu · Dim', 'atk', 1.1, "'Body of Sui'", 'Fieldmus'],
] as const) {
  const path = (section: string) => `data/is-planner/${section}-${season}.json`;
  test(`IS${season} · ${effect} uses enemy IDs in ${id}, without changing ${other}`, {
    skip: !existsSync(path('runs')) || !existsSync(path('stages')),
  }, () => {
    const data: RunData = JSON.parse(readFileSync(path('runs'), 'utf8'));
    const book: StageBook = JSON.parse(readFileSync(path('stages'), 'utf8'));
    const stage = book.stages.find(s => s.id === id)!;
    const choice = data.mechanics.find(c => c.id === control)!.options.find(o => o.name === effect)!;
    const { contracts } = runBuffs(data, { ...defaultRunState(data), choices: { [control]: [choice.id] } });
    const result = (active: boolean, name: string) =>
      enemyStats(book, stage, stage.variants[0], 0, 1, false, active ? contracts : [])
        .enemies.find(e => e.name === name)!.modified[statName]!;
    assert.equal(result(true, matched), result(false, matched) * multiplier);
    assert.equal(result(true, other), result(false, other));
  });
}

test('buildable selector uses the actual operator and equipped upgrade, independently of CCB tile height',
  { skip: !existsSync('data/is-planner/runs-2.json') }, async t => {
    const original = process.env.ARKPEDIA_CONTENT_DISABLED;
    process.env.ARKPEDIA_CONTENT_DISABLED = '1';
    t.after(() => {
      if (original === undefined) delete process.env.ARKPEDIA_CONTENT_DISABLED;
      else process.env.ARKPEDIA_CONTENT_DISABLED = original;
    });
    const run: RunData = JSON.parse(readFileSync('data/is-planner/runs-2.json', 'utf8'));
    // Emperor's Favor grants +15% to melee. Silver Forks grants +25% to ranged.
    const { contracts } = runBuffs(run, { ...defaultRunState(run), artifacts: ['rogue_1_relic_a14', 'rogue_1_relic_a18'] });
    assert.equal(contracts.length, 2);
    const height = stat('char_attribute_add', 'cost', 5);
    height.selector.heightTypeMask = 2;
    contracts.push({ ...contracts[0], effects: [height] });
    for (const [name, baseMultiplier, upgrade, upgradedMultiplier] of [
      ['Thorns', 1.15], ['Amiya', 1.25], ['Rope', 1.4], ['Shaw', 1.4],
      ['Ela', 1.25, 'uniequip_002_ela', 1.4], ['Doc', 1.15, 'uniequip_002_rdoc', 1.4],
      ['Dobermann', 1.15, 'uniequip_002_doberm', 1.4], ['Pallas', 1.15, 'uniequip_003_pallas', 1.4],
      ['Violet Mizutsune Orchid', 1.25, 'uniequip_002_orchd2', 1.25],
    ] as const) {
      let data: OperatorBuildData | undefined;
      const response = { setHeader() {}, status() { return response; }, json(value: OperatorBuildData) { data = value; } };
      await handler({ method: 'GET', query: { name } } as unknown as NextApiRequest, response as unknown as NextApiResponse);
      assert.ok(data?.stats, name);
      const operator = data;
      const check = (multiplier: number, moduleIndex: number, level: number) => {
        for (const tile of ['ground', 'high'] as const) {
          const result = calculateOperatorBuild(operator, {
            ...accountBuild(operator), tile, level, elite: 2, moduleIndex, moduleStage: 2,
          }, contracts)!;
          assert.ok(Math.abs(result.modified.atk! - result.original.atk * multiplier) < 1e-6, name + ' on ' + tile);
          assert.equal(result.modified.dp, result.original.dp + (result.tile === 'high' ? 5 : 0));
        }
      };
      check(baseMultiplier, -1, 90);
      if (upgrade) {
        const index = operator.modules.findIndex(module => module.moduleId === upgrade);
        assert.ok(index >= 0);
        check(baseMultiplier, index, 1);
        check(upgradedMultiplier, index, 90);
      }
    }
  });

test('Mystery effects are limited to Bizarre Fragments', { skip: !existsSync('data/is-planner/runs-5.json') }, () => {
  const run: RunData = JSON.parse(readFileSync('data/is-planner/runs-5.json', 'utf8'));
  const state = { ...defaultRunState(run), artifacts: [1, 2, 7].map(i => 'rogue_4_relic_encounter_' + i) };
  const normal = runBuffs(run, state, 0, { floor: '1' });
  assert.equal(normal.contracts.length, 0);
  assert.equal(normal.notes.length, 3);
  const fragment = runBuffs(run, state, 0, { floor: 'Fragment' });
  const stats = (deploymentType: 'melee' | 'ranged') =>
    modifiedStats({ hp: 1000, def: 100, atk: 100 }, fragment.contracts, { side: 'operator', deploymentType, className: 'Guard' });
  assert.deepEqual(stats('melee'), { hp: 650, def: 700, atk: 75 });
  assert.deepEqual(stats('ranged'), { hp: 650, def: 100, atk: 75 });
  assert.ok(fragment.notes.some(note => note.includes('Frozen')));
});
