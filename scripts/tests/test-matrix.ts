import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/ccb-matrix.json';
import {
  asContract, baseSelection, indicatorSlots, matrixScore, matrixSeasons, maximumMatrixScore, toggleIndicator,
  type MatrixArchive, type MatrixCatalogue,
} from '../../lib/ccb/matrix';
import { resolvedDescription } from '../../lib/ccb/modifiers';
import {
  CCB_PRESETS_KEY, HCM_PRESETS_KEY, decodeCcbPreset, encodeCcbPreset, readCcbPresets,
  validatePresetContents, writeCcbPresets,
} from '../../lib/ccb/presets';
import { TEAM_PRESET_KEY } from '../../lib/ccb/teamPreset';
import { buildYouTubeSearchUrl, matchBattleplanVideos } from '../../lib/ccb/videos';

const { batches } = archive as unknown as MatrixArchive;
const patriot = batches[0].stages[0];

test('the archive holds two batches of four stages with their medal thresholds', () => {
  assert.deepEqual(batches.map(batch => batch.stages.map(stage => stage.code)), [['7-18', 'LS-4', 'H5-1', 'H9-2'], ['M8-8', '11-6', 'H6-3', 'H11-1']]);
  for (const stage of batches.flatMap(batch => batch.stages)) {
    assert.deepEqual([stage.medalScore, stage.platedScore], [8, 15]);
    assert.ok(stage.indicators.some(row => row.essential && !row.exclusion), `${stage.code} has a fixed indicator`);
    assert.ok(stage.indicators.filter(row => row.essential).every(row => row.score === 0), 'base indicators give no score');
    assert.ok(maximumMatrixScore(stage) >= stage.platedScore);
  }
  assert.equal(patriot.name, 'Death of a Patriot');
  assert.equal(batches[1].stages[0].name, null);
});

test('base indicators: the fixed one stays, and each group always keeps exactly one', () => {
  const start = baseSelection(patriot);
  assert.deepEqual(start, ['base', 'enemy_leveltype_attribute_a']);
  assert.deepEqual(toggleIndicator(patriot, start, 'base'), start);
  assert.deepEqual(toggleIndicator(patriot, start, 'enemy_leveltype_attribute_a'), start, 'a base group cannot be emptied');
  assert.deepEqual(toggleIndicator(patriot, start, 'enemy_leveltype_attribute_b'), ['base', 'enemy_leveltype_attribute_b']);
  assert.equal(matrixScore(patriot, start), 0);
});

test('extra indicators toggle, alternatives replace each other, and only they score', () => {
  let selected = baseSelection(patriot);
  selected = toggleIndicator(patriot, selected, 'enemy_patrt_5');
  selected = toggleIndicator(patriot, selected, 'enemy_sotiab_2');
  assert.equal(matrixScore(patriot, selected), 7);
  selected = toggleIndicator(patriot, selected, 'enemy_sotiab_3');
  assert.ok(!selected.includes('enemy_sotiab_2'));
  assert.equal(matrixScore(patriot, selected), 8);
  selected = toggleIndicator(patriot, selected, 'enemy_patrt_5');
  assert.equal(matrixScore(patriot, selected), 3);
  // The game's rows: the free indicators, then the groups of alternatives.
  assert.deepEqual(indicatorSlots(patriot, false).map(slot => slot.alternatives.length), [1, 1, 1, 1, 1, 2, 2, 2, 3]);
  assert.deepEqual(indicatorSlots(patriot, true).map(slot => [slot.fixed, slot.alternatives.length]), [[true, 1], [false, 2]]);
  assert.equal(maximumMatrixScore(patriot), 5 + 3 + 2 + 2 + 2 + 3 + 3 + 3 + 2);
});

test('HCM presets encode under hcm1., isolate browser storage from CCB, and validate indicator slots', () => {
  const catalogue: MatrixCatalogue = batches.map(batch => ({
    ...batch,
    stages: batch.stages.map(stage => ({ ...stage, details: null })),
  }));
  const seasons = matrixSeasons(catalogue);
  const validIds = toggleIndicator(patriot, baseSelection(patriot), 'enemy_patrt_5');
  const preset = {
    name: 'Patriot 5pt',
    risks: { seasonId: batches[0].id, mapId: patriot.id, contracts: validIds },
  };

  const code = encodeCcbPreset(preset, 'matrix');
  assert.ok(code.startsWith('hcm1.'));
  assert.deepEqual(decodeCcbPreset(code, 'matrix'), { ...preset, creator: undefined });
  assert.throws(() => decodeCcbPreset(code, 'ccb'), /valid CCB preset code/);
  assert.throws(() => decodeCcbPreset(encodeCcbPreset(preset, 'ccb'), 'matrix'), /valid HCM preset code/);

  validatePresetContents(preset, seasons, [], catalogue);
  // Missing fixed base indicator is rejected.
  assert.throws(
    () => validatePresetContents({ name: 'Incomplete', risks: { seasonId: batches[0].id, mapId: patriot.id, contracts: ['enemy_patrt_5'] } }, seasons, [], catalogue),
    /conflicting or incomplete indicators/,
  );
  // Conflicting extra alternatives are rejected.
  assert.throws(
    () => validatePresetContents({ name: 'Conflicting', risks: { seasonId: batches[0].id, mapId: patriot.id, contracts: [...baseSelection(patriot), 'enemy_sotiab_2', 'enemy_sotiab_3'] } }, seasons, [], catalogue),
    /conflicting or incomplete indicators/,
  );
  // Conflicting base-OR alternatives and unknown indicator IDs are rejected.
  assert.throws(
    () => validatePresetContents({ name: 'Dual base', risks: { seasonId: batches[0].id, mapId: patriot.id, contracts: ['base', 'enemy_leveltype_attribute_a', 'enemy_leveltype_attribute_b'] } }, seasons, [], catalogue),
    /conflicting or incomplete indicators/,
  );
  assert.throws(
    () => validatePresetContents({ name: 'Unknown', risks: { seasonId: batches[0].id, mapId: patriot.id, contracts: [...baseSelection(patriot), 'nonexistent_indicator'] } }, seasons, [], catalogue),
    /indicator that is unavailable/,
  );

  const store = new Map<string, string>();
  store.set(TEAM_PRESET_KEY, JSON.stringify({
    version: 1,
    members: [{ name: 'Amiya', build: { elite: 2, level: 80, potential: 6, trust: 200, moduleIndex: -1, moduleStage: 0, tile: 'high', elapsed: 0 } }],
  }));
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
  assert.equal(readCcbPresets(storage, ['Amiya'], 'matrix').length, 0, 'legacy CCB team does not leak into HCM presets');
  writeCcbPresets(storage, [{ ...preset, id: 'p1' }], 'matrix');
  assert.ok(store.has(HCM_PRESETS_KEY));
  assert.ok(!store.has(CCB_PRESETS_KEY));
  assert.equal(readCcbPresets(storage, ['Amiya'], 'matrix').length, 1);
  assert.equal(readCcbPresets(storage, ['Amiya'], 'ccb').length, 1);
});

test('resolvedDescription strips Arknights rich-text tags and decodes HTML entities while keeping unit angle brackets', () => {
  const sample = asContract({
    ...patriot.indicators[0],
    description: '<@ba.vup>ATK +20%</> &amp; <Guerrilla Shieldguard Leaders> gain &lt;Shield&gt;',
  });
  assert.equal(resolvedDescription(sample), 'ATK +20% & <Guerrilla Shieldguard Leaders> gain <Shield>');
});

test('matchBattleplanVideos ranks map/stage guides and clears and builds YouTube search fallback URLs', () => {
  const sampleVideos = [
    {
      videoId: 'v-ccb-map',
      title: 'Arknights CCB #5 Cursed Bonefield Risk 800 Clear Guide',
      url: 'https://www.youtube.com/watch?v=v-ccb-map',
      thumbnail: 'https://i.ytimg.com/vi/v-ccb-map/hqdefault.jpg',
      publishedAt: '2026-11-20T00:00:00Z',
      channelLabel: 'KyostinV',
      isLivestream: false,
      liveStatus: 'none' as const,
    },
    {
      videoId: 'v-hcm-stage',
      title: 'Arknights HCM 7-18 Max Score Clear',
      url: 'https://www.youtube.com/watch?v=v-hcm-stage',
      thumbnail: 'https://i.ytimg.com/vi/v-hcm-stage/hqdefault.jpg',
      publishedAt: '2026-11-22T00:00:00Z',
      channelLabel: 'Dr. Leon',
      isLivestream: false,
      liveStatus: 'none' as const,
    },
    {
      videoId: 'v-unrelated',
      title: 'Arknights Top 10 Operator Skins Showcase',
      url: 'https://www.youtube.com/watch?v=v-unrelated',
      thumbnail: 'https://i.ytimg.com/vi/v-unrelated/hqdefault.jpg',
      publishedAt: '2026-11-25T00:00:00Z',
      channelLabel: 'Showcase',
      isLivestream: false,
      liveStatus: 'none' as const,
    },
  ];

  const ccbMatches = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 5,
    seasonName: 'Operation Arclight',
    mapName: 'Cursed Bonefield',
  });
  assert.equal(ccbMatches.length, 1);
  assert.equal(ccbMatches[0].video.videoId, 'v-ccb-map');
  assert.equal(ccbMatches[0].kind, 'guides');

  const hcmMatches = matchBattleplanVideos(sampleVideos, {
    mode: 'matrix',
    seasonNumber: 1,
    seasonName: 'Batch #1',
    mapName: 'Death of a Patriot',
    stageCode: '7-18',
  });
  assert.equal(hcmMatches.length, 1);
  assert.equal(hcmMatches[0].video.videoId, 'v-hcm-stage');
  assert.equal(hcmMatches[0].kind, 'clears');

  assert.match(
    buildYouTubeSearchUrl({ mode: 'matrix', seasonNumber: 1, mapName: 'Death of a Patriot', stageCode: '7-18' }),
    /youtube\.com\/results\?search_query=Arknights\+Holographic\+Combat\+Matrix\+7-18\+clear\+guide/,
  );
});
