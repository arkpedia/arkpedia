import assert from 'node:assert/strict';
import test from 'node:test';
import { readMatrixArchive } from '../../lib/ccb/matrixArchive';
import battleplans from '../../config/ccb-archive.json';
import type { ContractGroup } from '../../lib/ccb/types';
import { reviewedBattleplanVideos } from '../../lib/ccb/reviewedVideos';
import {
  asContract, baseSelection, indicatorSlots, matrixScore, matrixSeasons, maximumMatrixScore, toggleIndicator,
  type MatrixCatalogue,
} from '../../lib/ccb/matrix';
import { maximumRisk, resolvedDescription } from '../../lib/ccb/modifiers';
import {
  CCB_PRESETS_KEY, HCM_PRESETS_KEY, decodeCcbPreset, encodeCcbPreset, readCcbPresets,
  validatePresetContents, writeCcbPresets,
} from '../../lib/ccb/presets';
import { TEAM_PRESET_KEY } from '../../lib/ccb/teamPreset';
import { buildYouTubeSearchUrl, matchBattleplanVideos, type BattleplanVideoMatch } from '../../lib/ccb/videos';

const { batches } = readMatrixArchive();
const patriot = batches[0].stages[0];

test('the first two batches retain their stages and each batch has reachable medal thresholds', () => {
  assert.deepEqual(batches.slice(0, 2).map(batch => batch.stages.map(stage => stage.code)), [['7-18', 'LS-4', 'H5-1', 'H9-2'], ['M8-8', '11-6', 'H6-3', 'H11-1']]);
  for (const stage of batches.slice(0, 2).flatMap(batch => batch.stages)) assert.deepEqual([stage.medalScore, stage.platedScore], [8, 15]);
  for (const stage of batches.flatMap(batch => batch.stages)) {
    assert.ok(stage.medalScore > 0 && stage.platedScore >= stage.medalScore);
    assert.ok(stage.indicators.some(row => row.essential && !row.exclusion), `${stage.code} has a fixed indicator`);
    assert.ok(stage.indicators.filter(row => row.essential).every(row => row.score === 0), 'base indicators give no score');
    assert.ok(maximumMatrixScore(stage) >= stage.platedScore);
  }
  assert.equal(patriot.name, 'Death of a Patriot');
  for (const batch of batches) {
    assert.ok(batch.stages.length > 0);
    for (const stage of batch.stages) {
      assert.equal(Boolean(stage.name), batch.official);
      assert.ok(stage.originalName);
    }
  }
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

test('matchBattleplanVideos filters by season, map, and mode without leaking unrelated seasons or sibling maps', () => {
  const video = (videoId: string, title: string, publishedAt: string) => ({
    videoId,
    title,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    publishedAt,
    channelLabel: 'Creator',
    isLivestream: false,
    liveStatus: 'none' as const,
  });

  const sampleVideos = [
    video('v-ccb3-main', '【Arknights】 The Era of Casters | CCB#3 Extinguished Sins 880 Points (Phase 2 Max)', '2026-09-20T00:00:00Z'),
    video('v-ccb4-prison', 'CC#4 Rotating Map 1 - Federal Prison 200 Points | AFK Easy Strategy | Arclight【Arknights】', '2026-10-20T00:00:00Z'),
    video('v-ccb5-score', 'Arknights CC 880 Inkwash Max Risk Clear', '2026-11-28T00:00:00Z'),
    video('v-ccb5-zh', '【明日方舟】危机合约#5 880分 满配通关', '2026-11-27T00:00:00Z'),
    video('v-ccb5-zh-score', '【明日方舟】危机合约 880分 Ink-Stained Archive 高难', '2026-11-26T00:00:00Z'),
    video('v-ccb5-map', 'Arknights CCB #5 Ink-Stained Archive Risk 800 Clear Guide', '2026-11-29T00:00:00Z'),
    video('v-ccb-generic-prison', 'Arknights Federal Prison 200 Points AFK Guide', '2026-10-25T00:00:00Z'),
    video('v-hcm-7-18', 'Arknights HCM 7-18 Max Score Clear', '2026-11-22T00:00:00Z'),
    video('v-hcm-ls4', 'Arknights HCM Batch #1 LS-4 Clear Guide', '2026-11-23T00:00:00Z'),
    video('v-hcm-b2', 'Arknights HCM Batch #2 Overview Guide', '2026-11-24T00:00:00Z'),
    video('v-batch-only', 'Arknights HCM Batch #1 All Stages Overview Guide', '2026-11-24T00:00:00Z'),
    video('v-unrelated', 'Arknights Top 10 Operator Skins Showcase', '2026-11-25T00:00:00Z'),
  ];

  // CCB#5 permanent map must reject CCB#3/CCB#4 videos, rank exact map match first,
  // and not confuse 3-digit risk scores ("CC 880" / "危机合约 880分") for a conflicting season number.
  const ccb5Main = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 5,
    seasonName: 'Battleplan Inkwash',
    mapName: 'Ink-Stained Archive',
    isMainMap: true,
    otherMapNames: ['Fissure Glacier', 'Gloomy Film Set', 'Moonfall Alley', 'Bloodthorn Tunnels'],
  });
  assert.deepEqual(
    ccb5Main.map(item => item.video.videoId),
    ['v-ccb5-map', 'v-ccb5-zh-score', 'v-ccb5-score', 'v-ccb5-zh'],
  );
  assert.equal(ccb5Main[0].kind, 'guides');
  assert.equal(ccb5Main[1].kind, 'clears');
  assert.equal(ccb5Main[2].kind, 'clears');
  assert.equal(ccb5Main[3].kind, 'clears');

  // CCB#5 with only older-season videos in the archive returns empty (never leaks CCB#3/CCB#4).
  const ccb5NoMatches = matchBattleplanVideos(
    sampleVideos.filter(item => ['v-ccb3-main', 'v-ccb4-prison', 'v-unrelated'].includes(item.videoId)),
    {
    mode: 'ccb',
    seasonNumber: 5,
    seasonName: 'Battleplan Inkwash',
    mapName: 'Ink-Stained Archive',
    isMainMap: true,
    otherMapNames: ['Fissure Glacier'],
  });
  assert.equal(ccb5NoMatches.length, 0);

  // Federal Prison appears in multiple seasons; a map name alone cannot identify the rotation.
  const ccb4Prison = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 4,
    seasonName: 'Battleplan Arclight',
    mapName: 'Federal Prison',
    isMainMap: false,
    otherMapNames: ['Suspended Focus', 'Cursed Bonefield'],
  });
  assert.deepEqual(ccb4Prison.map(item => item.video.videoId), ['v-ccb4-prison']);

  const ccb4Main = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 4,
    seasonName: 'Battleplan Arclight',
    mapName: 'Suspended Focus',
    isMainMap: true,
    otherMapNames: ['Federal Prison', 'Cursed Bonefield'],
  });
  assert.equal(ccb4Main.length, 0);

  // Neither the unscoped guide nor the explicit CC#4 run belongs on CC#1.
  const ccb1Prison = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 1,
    seasonName: 'Battleplan Pyrolysis',
    mapName: 'Federal Prison',
    isMainMap: false,
    otherMapNames: ['Ashen Wetland'],
  });
  assert.deepEqual(ccb1Prison.map(item => item.video.videoId), []);

  // CCB#3 permanent-map video matches Blood-Soaked Earth (main), not rotating Fissure Glacier.
  const ccb3Main = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 3,
    seasonName: 'Battleplan Extinguished Sins',
    mapName: 'Blood-Soaked Earth',
    isMainMap: true,
    otherMapNames: ['Fissure Glacier'],
  });
  assert.deepEqual(ccb3Main.map(item => item.video.videoId), ['v-ccb3-main']);

  const ccb3Rotating = matchBattleplanVideos(sampleVideos, {
    mode: 'ccb',
    seasonNumber: 3,
    seasonName: 'Battleplan Extinguished Sins',
    mapName: 'Fissure Glacier',
    isMainMap: false,
    otherMapNames: ['Blood-Soaked Earth'],
  });
  assert.equal(ccb3Rotating.length, 0);

  // HCM Batch #1 7-18 matches only 7-18, rejecting sibling LS-4 and Batch #2 videos.
  const hcmMatches = matchBattleplanVideos(sampleVideos, {
    mode: 'matrix',
    seasonNumber: 1,
    seasonName: 'Batch #1',
    mapName: 'Death of a Patriot',
    stageCode: '7-18',
    otherMapNames: ['Special Operations Drill'],
    otherStageCodes: ['LS-4', 'H5-1', 'H9-2'],
  });
  assert.deepEqual(hcmMatches.map(item => item.video.videoId), ['v-hcm-7-18']);
  assert.equal(hcmMatches[0].kind, 'clears');

  assert.match(
    buildYouTubeSearchUrl({ mode: 'matrix', seasonNumber: 1, mapName: 'Death of a Patriot', stageCode: '7-18' }),
    /youtube\.com\/results\?search_query=Arknights\+Holographic\+Combat\+Matrix\+7-18\+clear\+guide/,
  );
});

test('reviewed videos belong to their precise map and season, including repeated CCB sites', () => {
  const sharedStarts = new Map<string, Set<string>>();
  const stages = [
    ...battleplans.seasons.flatMap(season => season.maps.map(map => ({
      mode: 'ccb' as const, seasonNumber: season.number, stageId: map.id, mapName: map.name,
    }))),
    ...batches.flatMap(batch => batch.stages.map(stage => ({
      mode: 'matrix' as const, seasonNumber: batch.number, stageId: stage.id, mapName: stage.originalName, stageCode: stage.code,
    }))),
  ];
  for (const stage of stages) {
    const clips = reviewedBattleplanVideos(stage.stageId, stage);
    if (stage.mode === 'ccb' || stage.seasonNumber <= 2) assert.ok(clips.length > 0, stage.stageId);
    const ids = new Set<string>();
    for (const { video, channelId } of clips) {
      assert.match(channelId ?? '', /^UC[a-zA-Z0-9_-]{22}$/, `missing verified channel ID: ${video.channelLabel}`);
      assert.match(video.videoId, /^[a-zA-Z0-9_-]{11}$/);
      const url = new URL(video.url);
      assert.equal(url.origin + url.pathname, 'https://www.youtube.com/watch');
      assert.equal(url.searchParams.get('v'), video.videoId);
      const start = url.searchParams.get('t') ?? '';
      if (start) assert.match(start, /^[1-9]\d*s$/);
      const starts = sharedStarts.get(video.videoId) ?? new Set<string>();
      if (starts.size) assert.ok(start && !starts.has('') && !starts.has(start), 'shared videos need distinct stage start times');
      starts.add(start);
      sharedStarts.set(video.videoId, starts);
      assert.ok(video.title && video.channelLabel && Number.isFinite(Date.parse(video.publishedAt)));
      assert.ok(!ids.has(video.videoId), `duplicated video on the same stage: ${video.videoId}`);
      ids.add(video.videoId);
    }
    assert.deepEqual(reviewedBattleplanVideos(stage.stageId, { ...stage, seasonNumber: stage.seasonNumber + 1 }), []);
  }
});

test('a score of 600 identifies the permanent site in the five archived Battleplans', () => {
  for (const season of battleplans.seasons.filter(season => season.number <= 5)) {
    for (const map of season.maps) {
      const maximum = maximumRisk(map.groups as ContractGroup[]);
      assert.equal(maximum >= 600, map.main, `${season.name}: ${map.name} max ${maximum}`);
    }
  }
});

test('English strategy comes first and both preferred guides get a place before the stage limit', () => {
  const query = { mode: 'matrix' as const, seasonNumber: 1, mapName: 'Death of a Patriot', stageCode: '7-18' };
  const make = (id: string, channel: string, language?: string): BattleplanVideoMatch => ({
    video: {
      videoId: id, title: 'Arknights HCM 7-18 strategy guide', channelLabel: channel,
      publishedAt: '2026-01-01', url: '', thumbnail: '', isLivestream: false, liveStatus: 'none',
    },
    kind: 'guides', relevanceLabel: '7-18', score: 10, guidanceLanguage: language,
  });
  const reviewed = [
    make('chinese', 'CN creator', 'zh'),
    { ...make('english-clear', 'Other creator', 'en'), kind: 'clears' as const },
    make('ecko', 'Renamed channel', 'en'),
    make('not-ecko', 'Eckogen', 'en'),
  ];
  reviewed[2].channelId = 'UCdZ_vbPUXSCg1p2nHeFad3Q';
  reviewed[3].channelId = 'unrelated-channel-id';
  const archive = [
    ...Array.from({ length: 15 }, (_, index) => make(String(index), 'Other creator').video),
    { ...make('kyo', 'KyoStinV').video, publishedAt: '2020-01-01' },
    { ...make('wrong-stage', 'KyoStinV').video, title: 'Arknights HCM LS-4 strategy guide' },
  ];
  const picks = matchBattleplanVideos(archive, query, 4, reviewed);
  assert.deepEqual(picks.map(pick => pick.video.videoId), ['ecko', 'not-ecko', 'english-clear', 'kyo']);
  const moonfallClear = { ...make('480-point-run', 'Narwheryl', 'en'), kind: 'clears' as const };
  const moonfallGuide = make('200-point-guide', 'Narwheryl', 'en');
  assert.deepEqual(matchBattleplanVideos([], query, 2, [moonfallClear, moonfallGuide]).map(pick => pick.video.videoId),
    ['200-point-guide', '480-point-run'], 'the English instructional guide comes before the same creator’s English clear');
  const clear = { ...make('kyo-en', 'KyoStinV', 'en'), kind: 'clears' as const };
  const chineseGuide = make('kyo-zh', 'KyoStinV', 'zh');
  assert.deepEqual(matchBattleplanVideos([], query, 1, [chineseGuide, clear]).map(pick => pick.video.videoId),
    ['kyo-en'], 'English gameplay beats non-English guidance by the same preferred creator');
  assert.deepEqual(matchBattleplanVideos(archive, query, 1).map(pick => pick.video.videoId), ['kyo'],
    'the legacy archive-only numeric limit still works');
  assert.deepEqual(matchBattleplanVideos([], query, 12, reviewed).map(pick => pick.video.videoId),
    ['ecko', 'not-ecko', 'english-clear', 'chinese'], 'archive outage preserves English ranking and a CN fallback');
});
