import { test } from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/ccb-archive.json';
import { readMatrixArchive } from '../../lib/ccb/matrixArchive';
import { activeModifierSummaries, contractSummary, groupComplete, maximumContractScore, maximumRisk, modifiedStats, replacementId, resolvedDescription, stageModifiers, toggleContract, toggleContractGroup, totalRisk } from '../../lib/ccb/modifiers';
import { ccbActiveModifierSummaries, ccbAreaName, ccbContractSummary, ccbEnemyName, ccbGroupName, ccbMapName, ccbSeasonName, ccbSeasonShortName } from '../../lib/ccb/localization';
import { CCB_TEXT } from '../../components/ccb/strings';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import { siteMessages } from '../../lib/i18n/catalogues';
import { starterEntries } from '../../lib/i18n/starterPacks';
import { textKey, translationProblem } from '../../lib/i18n/siteText';
import { baseSelection, matrixSeasons } from '../../lib/ccb/matrix';
import { canDeployOnBothTiles } from '../../lib/ccb/operatorBuild';
import { buildBattleplanCatalogues, buildBattleplanManifestSummary, localizeArchive } from '../../lib/ccb/server';
import { buildBattleplanSearch, parseBattleplanUrl } from '../../lib/ccb/urlState';
import type { BattleplanSeason, Contract } from '../../lib/ccb/types';
import { decodeCcbPreset, encodeCcbPreset, readCcbPresets, validatePresetContents, writeCcbPresets } from '../../lib/ccb/presets';
import { TEAM_PRESET_KEY } from '../../lib/ccb/teamPreset';

const seasons = archive.seasons as unknown as BattleplanSeason[];
const arclight = seasons[3].maps.find(map => map.main)!;
const contracts = arclight.groups.flatMap(group => group.contracts);
const risk = (id: string): Contract => { const result = contracts.find(row => row.runeId === id || row.id === id); assert.ok(result, id); return result; };

test('stage contracts change battlefield parameters and retain raw row and column positions', () => {
  const base = { life: 3, deployment: 9, initialDp: 10, dpRecovery: 1 };
  const result = stageModifiers(base, [
    risk('global_lifepoint_1'), risk('global_pcharnum_2'), risk('global_costrecovery_2'), risk('melee_forbid_5'),
  ]);
  assert.deepEqual(result.battle, { life: 1, deployment: 5, initialDp: 10, dpRecovery: 0.5, squadSize: null });
  assert.deepEqual([...result.blocked], ['3,8', '4,8', '5,8', '6,8']);
  assert.equal(stageModifiers(base, [risk('global_squadnum_2')]).battle.squadSize, 7);
});

test('starting DP contracts add together and the no-recovery rune sets natural DP exactly to zero', () => {
  const area13 = seasons[0].maps.find(map => map.stage === 'level_crisis_v2_01-07')!;
  const candidates = area13.groups.flatMap(group => group.contracts);
  const selected = ['cost_battlebegin_1', 'cost_battlebegin_5', 'global_nocostrecovery_1'].map(id => {
    const match = candidates.find(row => row.runeId === id);
    assert.ok(match, id);
    return match;
  });
  const base = { life: 3, deployment: 8, initialDp: 0, dpRecovery: 1 };
  assert.deepEqual(stageModifiers(base, selected).battle, { ...base, initialDp: 150, dpRecovery: 0, squadSize: null });
  assert.equal(contractSummary(selected[2]), 'No natural DP recovery');
});

test('client titles and secondary map labels key by season, map and stage without changing contracts', () => {
  const [five] = seasons.filter(s => s.number === 5);
  const main = five.maps.find(m => m.main)!;
  const titles = { [five.id]: { en: 'Battleplan Obliteration', ja: '作戦コード「澄墨」', ko: '적묵 작전' } };
  const label = { stage: main.stage, name: 'Ink Stained Library', area: 'Yan' };
  const localized = (stage: string) => localizeArchive({ source: archive.source, seasons: [five] }, titles,
    { [five.id]: { maps: { [main.id]: { ...label, stage } } } }).seasons[0];
  const season = localized(main.stage);
  assert.equal(ccbSeasonShortName(season, 'en'), 'Obliteration');
  assert.equal(ccbSeasonName(season, 'ja'), titles[five.id].ja);
  assert.equal(ccbSeasonName(season, 'ko'), titles[five.id].ko);
  const site = season.maps.find(m => m.main)!;
  assert.equal(site.name, label.name);
  assert.equal(site.originalName, main.originalName);
  assert.equal(site.groups, main.groups);
  assert.deepEqual(localized('wrong').maps, five.maps);
});

test('archive preserves every season/map and valid contract graph references', () => {
  assert.equal(seasons.length, 5);
  assert.equal(seasons.flatMap(row => row.maps).length, 25);
  for (const season of seasons) for (const map of season.maps) {
    assert.equal(season.maps.filter(row => row.main).length, 1);
    const rows = map.groups.flatMap(group => group.contracts);
    assert.ok(map.groups.length && rows.length >= 15, `${map.id} must include its criteria, including ungrouped rotational trees`);
    assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
    for (const row of rows) {
      assert.match(row.icon ?? '', /^g_/, `${map.id}/${row.id} must carry its own contract glyph`);
      assert.ok(row.effects.length);
      assert.ok(Number.isFinite(row.x) && Number.isFinite(row.y));
      assert.ok(row.adjacent.every(id => rows.some(other => other.id === id)), `${map.id}/${row.id}`);
      assert.ok(!resolvedDescription(row).includes('{'), `${map.id}/${row.id} has unresolved parameters`);
    }
    const owningGroups = new Map<string, string>();
    for (const group of map.groups) for (const row of group.contracts) {
      if (!row.exclusion) continue;
      const previousGroup = owningGroups.get(row.exclusion);
      assert.ok(previousGroup === undefined || previousGroup === group.id, `${map.id}/${row.exclusion} is a group-local exclusion`);
      owningGroups.set(row.exclusion, group.id);
    }
  }
  assert.equal(seasons.flatMap(season => season.maps.flatMap(map => map.groups.flatMap(group => group.contracts))).length, 806);
});

test('CCB tiers with the same packed mutex key stack additively', () => {
  let selected = toggleContract([], risk('enemy_atk_1'), contracts);
  selected = toggleContract(selected, risk('enemy_atk_2'), contracts);
  assert.equal(selected.length, 2);
  assert.equal(modifiedStats({ atk: 290 }, selected.map(risk), { side: 'enemy', id: 'enemy_1325_cbgpro' }).atk, 580);
});

test('tile-dependent penalties add and do not leak to other tiles or enemies', () => {
  const selected = [risk('char_lowland_attribute_mul_1'), risk('char_lowland_attribute_mul_2'), risk('char_highland_attribute_mul_1')];
  assert.deepEqual(modifiedStats({ hp: 1000, atk: 100 }, selected, { side: 'operator', className: 'Guard', tile: 'ground' }), { hp: 500, atk: 100 });
  assert.deepEqual(modifiedStats({ hp: 1000, atk: 100 }, selected, { side: 'operator', className: 'Sniper', tile: 'high' }), { hp: 1000, atk: 80 });
  assert.deepEqual(modifiedStats({ hp: 1000, atk: 100 }, selected, { side: 'enemy' }), { hp: 1000, atk: 100 });
});

test('node exclusions replace alternatives, while deselecting removes only that node', () => {
  const grouped = contracts.filter(row => row.exclusion);
  const first = grouped.find(row => grouped.some(other => other.id !== row.id && other.exclusion === row.exclusion))!;
  const second = grouped.find(row => row.id !== first.id && row.exclusion === first.exclusion)!;
  const selected = toggleContract([first.id, risk('enemy_atk_1').id], second, contracts);
  assert.deepEqual(selected, [risk('enemy_atk_1').id, second.id]);
  assert.deepEqual(toggleContract(selected, second, contracts), [risk('enemy_atk_1').id]);
  assert.equal(maximumContractScore(arclight.groups.find(row => row.id === 'pack_3')!.contracts), 150);
});

test('enemy-specific modifiers stay scoped; replacement ids follow selected contracts', () => {
  const selected = [risk('gx_cbjedi_2'), risk('gx_cbjedi_3'), risk('enemy_atk_1')];
  assert.equal(replacementId('enemy_1328_cbjedi', selected), 'enemy_1328_cbjedi_2');
  assert.equal(modifiedStats({ atk: 100 }, selected, { side: 'enemy', id: 'enemy_1328_cbjedi_2' }).atk, 240);
  assert.equal(modifiedStats({ atk: 100 }, selected, { side: 'enemy', id: 'enemy_1325_cbgpro' }).atk, 140);
});

test('ASPD penalties change attack interval and combine with module ASPD', () => {
  const value = modifiedStats({ interval: 100 / 108, aspd: 108 }, [risk('gx_char_attackspeed_1')], { side: 'operator', className: 'Guard', tile: 'ground' });
  assert.ok(Math.abs(value.interval! - 100 / 88) < 1e-9);
});

test('class conditions and deployment durations are respected', () => {
  const selected = [risk('char_deploy_attribute_add_2'), risk('skill_cost_slow_7')];
  assert.equal(modifiedStats({ atk: 100, dp: 20 }, selected, { side: 'operator', className: 'Vanguard', elapsed: 0 }).atk, 25);
  assert.equal(modifiedStats({ atk: 100, dp: 20 }, selected, { side: 'operator', className: 'Vanguard', elapsed: 10 }).atk, 100);
  assert.equal(modifiedStats({ dp: 20 }, selected, { side: 'operator', className: 'Caster' }).dp, 40);
  assert.equal(modifiedStats({ dp: 20 }, selected, { side: 'operator', className: 'Guard' }).dp, 20);
});

test('damage reduction remains separate from DEF/RES; unknown stats remain unknown', () => {
  const selected = [risk('enemy_physical_reduction_1'), risk('enemy_physical_reduction_2')];
  assert.deepEqual(modifiedStats({ physicalTaken: 100, def: 500, res: null }, selected, { side: 'enemy' }), { physicalTaken: 40, def: 500, res: null });
  assert.match(contractSummary(risk('enemy_atk_1')), /ATK \+40%/);
});

test('active modifiers combine compatible tiers like the in-game summary', () => {
  const selected = [risk('enemy_atk_1'), risk('enemy_atk_2'), risk('char_lowland_attribute_mul_1'), risk('char_lowland_attribute_mul_2')];
  const summaries = activeModifierSummaries(selected);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].text, 'All enemies: ATK +100%');
  assert.equal(summaries[0].score, 50);
  assert.equal(summaries[1].text, 'All operators on ground tiles: HP -50%');
});

test('a completed group adds its bonus risk, and only while complete', () => {
  const main = seasons[0].maps.find(row => row.main)!;
  const group = main.groups.find(row => (row.bonus ?? 0) > 0 && !row.contracts.some(contract => contract.exclusion))!;
  const all = group.contracts.map(row => row.id);
  const base = group.contracts.reduce((sum, row) => sum + row.score, 0);
  assert.equal(groupComplete(group, all), true);
  assert.equal(totalRisk(main.groups, all), base + group.bonus!);
  assert.equal(groupComplete(group, all.slice(1)), false);
  assert.equal(totalRisk(main.groups, all.slice(1)), base - group.contracts[0].score);
  assert.equal(maximumRisk(main.groups), main.groups.reduce((sum, row) => sum + maximumContractScore(row.contracts) + (row.bonus ?? 0), 0));
});

test('a duplicated rune can complete its stronger group without inflating the map maximum', () => {
  const map = seasons[1].maps.find(row => row.name === 'Immortal Hall')!;
  const group = map.groups.find(row => row.id === 'pack_1')!;
  const rows = map.groups.flatMap(row => row.contracts);
  const [required, other] = rows.filter(row => row.runeId === 'enemy_atk_1');
  assert.ok(group.contracts.includes(required));
  const selected = fillContracts(rows, [required.id]);
  assert.equal(maximumRisk(map.groups), 870);
  assert.equal(totalRisk(map.groups, selected), 870);
  assert.equal(groupComplete(group, selected), true);
  const replaced = toggleContract(selected, other, rows);
  assert.ok(!replaced.includes(required.id));
  assert.equal(totalRisk(map.groups, replaced), 860);
  assert.equal(groupComplete(group, replaced), false);
});

test('rotating maps count each duplicated rune once toward group completion and map maximum', () => {
  for (const [number, name, max] of [[2, 'Moonfall Alley', 470], [5, 'Moonfall Alley', 470], [5, 'Gloomy Film Set', 330]] as const) {
    const map = seasons[number - 1].maps.find(row => row.name === name)!;
    const [group] = map.groups;
    const selected = fillContracts(group.contracts);
    assert.equal(maximumContractScore(group.contracts), max, name);
    assert.equal(groupComplete(group, selected), true, name);
    assert.equal(maximumRisk(map.groups), max, name);
    assert.equal(totalRisk(map.groups, selected), max, name);
  }
});

test('category toggles reach the best compatible score and clear only that category', () => {
  for (const map of seasons.flatMap(season => season.maps)) {
    const all = map.groups.flatMap(group => group.contracts);
    for (const group of map.groups) {
      const members = new Set(group.contracts.map(row => row.id));
      const outside = all.find(row => !members.has(row.id)
        && group.contracts.every(member => member.runeId !== row.runeId && (!row.exclusion || member.exclusion !== row.exclusion)));
      const before = outside ? [outside.id] : [];
      const next = toggleContractGroup(before, group, all);
      const included = group.contracts.filter(row => next.includes(row.id));
      assert.equal(included.reduce((sum, row) => sum + row.score, 0), maximumContractScore(group.contracts), group.name);
      assert.equal(included.length, new Set(included.map(row => row.runeId)).size);
      const exclusions = included.flatMap(row => row.exclusion ? [row.exclusion] : []);
      assert.equal(exclusions.length, new Set(exclusions).size);
      if (groupComplete(group, next)) assert.deepEqual(toggleContractGroup(next, group, all), before);
    }
  }
});

function fillContracts(rows: Contract[], selected: string[] = []): string[] {
  for (const row of [...rows].sort((a, b) => b.score - a.score)) {
    const next = toggleContract(selected, row, rows);
    if (next.length > selected.length) selected = next;
  }
  return selected;
}

test('a legacy team remains available until the browser writes its preset library', () => {
  const member = { name: 'Amiya', build: { elite: 1, level: 45, potential: 3, trust: 100, moduleIndex: -1, moduleStage: 0, tile: null, elapsed: 10 } };
  const legacy = JSON.stringify({ version: 1, members: [member] });
  const saved = new Map<string, string>([[TEAM_PRESET_KEY, legacy]]);
  const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } };
  const presets = readCcbPresets(storage, ['Amiya']);
  assert.equal(presets[0]?.name, 'Saved team');
  assert.deepEqual(presets[0]?.operators?.[0].build, member.build);
  writeCcbPresets(storage, presets);
  assert.deepEqual(readCcbPresets(storage, ['Amiya'])[0].operators, presets[0].operators);
  writeCcbPresets(storage, []);
  assert.deepEqual(readCcbPresets(storage, ['Amiya']), []);
  assert.equal(saved.get(TEAM_PRESET_KEY), legacy);
});

test('preset codes preserve an empty risk selection and reject unavailable maps and contracts', () => {
  const rules = { name: '演習 café', risks: { seasonId: seasons[3].id, mapId: arclight.id, contracts: [] } };
  const preset = decodeCcbPreset(encodeCcbPreset(rules));
  assert.equal(preset.name, rules.name);
  assert.deepEqual(preset.risks, rules.risks);
  assert.equal(preset.operators, undefined);
  validatePresetContents(preset, seasons, []);
  assert.throws(() => validatePresetContents({ ...rules, risks: { ...rules.risks, mapId: 'missing' } }, seasons, []), /battlefield is unavailable/);
  assert.throws(() => validatePresetContents({ ...rules, risks: { ...rules.risks, contracts: ['missing'] } }, seasons, []), /contract that is unavailable/);
});

test('non-class ally selectors and enemy dynamic abilities produce readable labels', () => {
  const tokenContract: Contract = {
    id: 'test_token_cost', runeId: 'test_token_cost', name: 'Test', description: 'Token cost', score: 10, group: 'test',
    exclusion: null, x: 0, y: 0, adjacent: [],
    effects: [{ key: 'char_cost_add', selector: { professionMask: 256, heightTypeMask: 3 }, blackboard: [{ key: 'value', value: 10 }] }],
  };
  const zeroMaskContract: Contract = {
    ...tokenContract, id: 'test_zero_cost', runeId: 'test_zero_cost',
    effects: [{ key: 'char_cost_add', selector: { professionMask: 0 }, blackboard: [{ key: 'value', value: 5 }] }],
  };
  const dynamicContract: Contract = {
    id: 'test_attracted_immune', runeId: 'test_attracted_immune', name: 'Test', description: 'Attract', score: 10, group: 'test',
    exclusion: null, x: 0, y: 0, adjacent: [],
    effects: [{ key: 'enemy_dynamic_ability_new', selector: {}, blackboard: [{ key: 'key', valueStr: 'AttractedImmune' }] }],
  };
  assert.equal(contractSummary(tokenContract), 'Allied tokens / devices: DP cost +10');
  assert.equal(contractSummary(zeroMaskContract), 'Operators: DP cost +5');
  assert.equal(contractSummary(dynamicContract), 'All enemies: shift / pull immunity');
});

test('CCB and HCM URL helpers parse, deduplicate, preserve external params, and keep defaults clean', () => {
  // CCB: default season/map with no risks produces an empty query string.
  const ccbDefault = parseBattleplanUrl('', seasons, false, []);
  assert.equal(ccbDefault.seasonId, seasons[0].id);
  assert.equal(ccbDefault.mapId, (seasons[0].maps.find(m => m.main) ?? seasons[0].maps[0]).id);
  assert.deepEqual(ccbDefault.selections, {});

  assert.equal(buildBattleplanSearch({
    currentSearch: '',
    seasonId: ccbDefault.seasonId,
    mapId: ccbDefault.mapId,
    defaultSeasonId: ccbDefault.seasonId,
    seasonDefaultMapId: ccbDefault.mapId,
    matrixMode: false,
  }), '');

  // CCB: incompatible exclusion-group contracts keep the latest valid choice, unknown IDs are dropped, and unrelated params survive.
  const conflictGroup = arclight.groups.find(group => {
    const counts = new Map<string, Contract[]>();
    for (const c of group.contracts) if (c.exclusion) counts.set(c.exclusion, [...(counts.get(c.exclusion) ?? []), c]);
    return [...counts.values()].some(list => list.length > 1);
  })!;
  const [exclA, exclB] = conflictGroup.contracts.filter(c => c.exclusion && c.exclusion === conflictGroup.contracts.find(x => x.exclusion)?.exclusion);
  const ccbParsed = parseBattleplanUrl(
    `?settings=profile&season=${seasons[3].id}&map=${arclight.id}&risks=${exclA.id},missing_id,${exclB.id}`,
    seasons,
    false,
    [],
  );
  assert.equal(ccbParsed.seasonId, seasons[3].id);
  assert.equal(ccbParsed.mapId, arclight.id);
  assert.deepEqual(ccbParsed.selections[`${seasons[3].id}/${arclight.id}`], [exclB.id]);

  // Interactive browsing syncs season/map without writing risks= (so page reload clears transient risks).
  assert.equal(buildBattleplanSearch({
    currentSearch: '?settings=profile',
    seasonId: seasons[3].id,
    mapId: arclight.id,
    defaultSeasonId: seasons[0].id,
    seasonDefaultMapId: arclight.id,
    matrixMode: false,
  }), `?settings=profile&season=${seasons[3].id}`);

  // Switching season/map drops any stale deep-linked risks= while keeping dropSelection=false preserves initial deep-link risks.
  assert.equal(buildBattleplanSearch({
    currentSearch: `?settings=profile&risks=${exclB.id}`,
    seasonId: seasons[3].id,
    mapId: arclight.id,
    defaultSeasonId: seasons[0].id,
    seasonDefaultMapId: arclight.id,
    matrixMode: false,
    dropSelection: true,
  }), `?settings=profile&season=${seasons[3].id}`);
  assert.equal(buildBattleplanSearch({
    currentSearch: `?settings=profile&risks=${exclB.id}`,
    seasonId: seasons[3].id,
    mapId: arclight.id,
    defaultSeasonId: seasons[0].id,
    seasonDefaultMapId: arclight.id,
    matrixMode: false,
  }), `?settings=profile&risks=${exclB.id}&season=${seasons[3].id}`);

  // HCM: Matrix URL sync handles OR-base swaps + extra indicators cleanly.
  const batches = readMatrixArchive().batches;
  const mSeasons = matrixSeasons(batches.map(batch => ({
    ...batch,
    stages: batch.stages.map(stage => ({ ...stage, details: null })),
  })));
  const batch = batches[0];
  const stageWithOr = batch.stages.find(s => s.indicators.some(i => i.essential && i.exclusion)) ?? batch.stages[0];
  const base = baseSelection(stageWithOr);
  const orAlternative = stageWithOr.indicators.find(i => i.essential && i.exclusion && !base.includes(i.id));
  const extraIndicator = stageWithOr.indicators.find(i => !i.essential);
  const chosenTokens = [orAlternative?.id, extraIndicator?.id, 'unknown_indicator'].filter(Boolean).join(',');
  const hcmParsed = parseBattleplanUrl(
    `?batch=${batch.id}&stage=${stageWithOr.id}&indicators=${chosenTokens}`,
    mSeasons,
    true,
    batches,
  );
  assert.equal(hcmParsed.seasonId, batch.id);
  assert.equal(hcmParsed.mapId, stageWithOr.id);
  const hcmSelected = hcmParsed.selections[`${batch.id}/${stageWithOr.id}`];
  assert.ok(hcmSelected);
  if (orAlternative) assert.equal(hcmSelected.includes(orAlternative.id), true);
  if (extraIndicator) assert.equal(hcmSelected.includes(extraIndicator.id), true);
  assert.equal(hcmSelected.includes('unknown_indicator'), false);
});

test('canDeployOnBothTiles checks trait and upgrade module effectText without matching unrelated mission text', () => {
  assert.equal(canDeployOnBothTiles('Can be deployed on Ranged Tiles', []), true);
  assert.equal(canDeployOnBothTiles('Blocks 1 enemy', [
    {
      type: 'Upgrade',
      stages: [{ stage: 'Stage 1', effectText: 'Can also be deployed on Melee tiles', effectLabel: 'New trait', attributesIncreased: '' }],
    },
  ]), true);
  assert.equal(canDeployOnBothTiles('Blocks 2 enemies', [
    {
      type: 'Original',
      stages: [{ stage: 'Stage 1', effectText: 'Can also be deployed on Ranged tiles', effectLabel: 'Trait', attributesIncreased: '' }],
    },
    {
      type: 'Upgrade',
      mission: { requirement1: 'Clear stage with operator deployed on Ranged tiles' },
      stages: [{ stage: 'Stage 1', effectText: 'ATK +10%', effectLabel: 'Talent', attributesIncreased: '' }],
    },
  ]), false);
});

test('buildBattleplanCatalogues splits CCB and HCM stages while sharing operator and legend tables', () => {
  const catalogues = buildBattleplanCatalogues();
  const { ccb, matrix } = catalogues;
  assert.ok(ccb.seasons.length > 0);
  assert.equal(ccb.matrix.length, 0);
  assert.equal(matrix.seasons.length, 0);
  assert.ok(matrix.matrix.length > 0);
  assert.deepEqual(ccb.operators, matrix.operators);
  assert.deepEqual(ccb.operatorIcons, matrix.operatorIcons);
  assert.equal(ccb.hiddenSpawnsPlaced, matrix.hiddenSpawnsPlaced);

  const summary = buildBattleplanManifestSummary(catalogues);
  assert.ok(summary.ccbSummary);
  assert.equal(summary.ccbSummary.seasons.length, ccb.seasons.length);
  assert.equal(summary.ccbSummary.operatorCount, ccb.operators.length);
  assert.ok(summary.ccbSummary.seasons.every(season => season.name.length > 0 && season.permanent.length > 0));
  assert.ok(summary.matrixSummary);
  assert.equal(summary.matrixSummary.batches.length, matrix.matrix.length);
  assert.equal(summary.matrixSummary.operatorCount, matrix.operators.length);
  assert.ok(summary.matrixSummary.batches.every(batch => batch.stages.length > 0));

  const pyrolysis = ccb.seasons.find(season => season.id === 'crisis_v2_season_1_1')!;
  assert.equal(ccbSeasonName(pyrolysis, 'en'), 'Battleplan Pyrolysis');
  assert.equal(ccbSeasonShortName(pyrolysis, 'en'), 'Pyrolysis');
  assert.equal(ccbSeasonName(pyrolysis, 'ja'), '作戦コード「濁燃」');
  assert.equal(ccbSeasonName(pyrolysis, 'ko'), '파이롤리시스 작전');
  assert.equal(ccbSeasonName(pyrolysis, 'zh-CN'), '浊燃作战');
  const ashen = pyrolysis.maps.find(map => map.id === 'crisis_v2_01-01')!;
  assert.equal(ccbMapName(ashen, 'en'), 'Ashen Wetland');
  assert.equal(ccbMapName(ashen, 'zh-CN'), '灰烬泽地');
  assert.equal(ccbAreaName(ashen, 'en'), 'Victoria');
  assert.equal(ccbAreaName(ashen, 'ja'), 'ヴィクトリア');
  assert.equal(ccbAreaName(ashen, 'ko'), '빅토리아');
  assert.equal(ccbAreaName(ashen, 'zh-CN'), '维多利亚');
  const hostile = ashen.groups.find(group => group.id === 'pack_1')!;
  assert.equal(ccbGroupName(hostile, 'en'), 'Hostile Forces');
  assert.equal(ccbGroupName(hostile, 'zh-CN'), '恶敌');
  assert.equal(ccbGroupName({ id: '__rotation', name: 'Test criteria', originalName: 'Test criteria' }, 'ja', 'テスト指標'), 'テスト指標');

  const localizedEnemy = ashen.details?.enemies.find(enemy => enemy.names?.ja && enemy.names?.ko && enemy.names?.['zh-CN']);
  assert.ok(localizedEnemy, 'CCB stage enemies carry official JP/KR/ZH-CN names from enemy_handbook_table');
  assert.equal(ccbEnemyName(localizedEnemy, 'en'), localizedEnemy.name);
  assert.equal(ccbEnemyName(localizedEnemy, 'ja'), localizedEnemy.names!.ja);
  assert.equal(ccbEnemyName(localizedEnemy, 'ko'), localizedEnemy.names!.ko);
  assert.equal(ccbEnemyName(localizedEnemy, 'zh-CN'), localizedEnemy.names!['zh-CN']);

  const enemyAtk1 = hostile.contracts.find(contract => contract.runeId === 'enemy_atk_1')!;
  assert.match(ccbContractSummary(enemyAtk1, {}, 'en'), /All enemies: ATK \+40%/);
  assert.equal(ccbContractSummary(enemyAtk1, {}, 'zh-CN'), '所有敌人的攻击力+40%(同类效果叠加)');
  const zhActive = ccbActiveModifierSummaries([enemyAtk1], {}, 'zh-CN');
  assert.equal(zhActive[0].text, '所有敌人的攻击力+40%(同类效果叠加)');
  assert.ok(!/[A-Za-z]{4,}/.test(zhActive[0].text), 'zh-CN active modifier summary must not leak English');

  const excludeContract = ashen.groups.flatMap(g => g.contracts).find(c => c.runeId === 'skill_cost_block_1')!;
  assert.equal(ccbContractSummary(excludeContract, {}, 'en'), 'Guard / Sniper cannot be deployed');
  assert.equal(ccbContractSummary(excludeContract, {}, 'zh-CN'), '禁止使用近卫和狙击干员');
});

test('reviewed English CCB seasons keep their translated map, group, contract and enemy labels', () => {
  const { ccb } = buildBattleplanCatalogues();
  const CJK = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;

  for (const season of ccb.seasons.filter(s => s.number <= 5)) {
    assert.ok(!CJK.test(ccbSeasonName(season, 'en')), `season ${season.id} leaked CJK`);
    assert.ok(!CJK.test(ccbSeasonShortName(season, 'en')), `season short ${season.id} leaked CJK`);
    for (const map of season.maps) {
      assert.ok(!CJK.test(ccbMapName(map, 'en')), `map ${map.id} leaked CJK`);
      assert.ok(!CJK.test(ccbAreaName(map, 'en')), `area ${map.id} leaked CJK`);
      const enemies = [...(map.details?.enemies ?? []), ...(map.details?.variants ?? [])];
      const names = Object.fromEntries(enemies.map(enemy => [enemy.id, ccbEnemyName(enemy, 'en')]));
      for (const enemy of enemies) {
        assert.ok(!CJK.test(ccbEnemyName(enemy, 'en')), `enemy ${map.id}/${enemy.id} leaked CJK`);
      }
      for (const group of map.groups) {
        assert.ok(!CJK.test(ccbGroupName(group, 'en')), `group ${map.id}/${group.id} leaked CJK`);
        for (const contract of group.contracts) {
          const enText = ccbContractSummary(contract, names, 'en');
          assert.ok(enText.length > 0, `empty EN summary for ${map.id}/${contract.runeId}`);
          assert.ok(!CJK.test(enText), `contract ${map.id}/${contract.runeId} leaked CJK: ${enText}`);
          const zhText = ccbContractSummary(contract, names, 'zh-CN');
          assert.equal(zhText, resolvedDescription(contract), `zh-CN should preserve official CN description for ${map.id}/${contract.runeId}`);
        }
        for (const item of ccbActiveModifierSummaries(group.contracts, names, 'en')) {
          assert.ok(!CJK.test(item.text), `active modifier ${map.id}/${item.id} leaked CJK: ${item.text}`);
        }
      }
    }
  }

  // Spot-check Season 5 Deprivation (global_deploy_cost_post_delta) and Elemental Resistance contracts.
  const inkwash = ccb.seasons.find(season => season.id === 'crisis_v2_season_5_1')!;
  const s5Main = inkwash.maps.find(map => map.main)!;
  const s5Contracts = s5Main.groups.flatMap(group => group.contracts);
  const extraCost1 = s5Contracts.find(contract => contract.runeId === 'extra_cost_1')!;
  const extraCost2 = s5Contracts.find(contract => contract.runeId === 'extra_cost_2')!;
  const elemRes = s5Contracts.find(contract => contract.runeId === 'enemy_element_res_1')!;
  assert.equal(ccbContractSummary(extraCost1, {}, 'en'), 'On deployment: lose up to 5 additional DP');
  assert.equal(ccbContractSummary(extraCost2, {}, 'en'), 'On deployment: lose up to 10 additional DP');
  assert.equal(ccbContractSummary(extraCost1, {}, 'zh-CN'), '我方单位在部署时将额外扣除5点部署费用，不足时扣除所有剩余费用');
  assert.equal(ccbContractSummary(elemRes, {}, 'en'), 'All enemies: Elemental Damage Resistance +30, Elemental Resistance +30');
});

test('every starter language pack translates every CCB_TEXT message with valid placeholders', async () => {
  const entries = Object.entries(CCB_TEXT.messages);
  assert.ok(entries.length >= 100);
  const allMessages = siteMessages();
  for (const lang of STARTER_LANGUAGES) {
    const pack = await starterEntries(lang, allMessages);
    assert.ok(pack, `starter pack missing for ${lang}`);
    for (const [key, english] of entries) {
      const fullKey = textKey(CCB_TEXT.feature, key);
      const translated: string | undefined = pack[fullKey];
      assert.ok(typeof translated === 'string' && translated.trim().length > 0, `${lang} missing ${fullKey}`);
      assert.equal(translationProblem(english, translated), null, `${lang} invalid placeholders for ${fullKey}`);
    }
  }
});
