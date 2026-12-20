import assert from 'node:assert/strict';
import test from 'node:test';
import { isSerializableProps } from 'next/dist/lib/is-serializable-props';
import { packPageProps, restorePageProps } from '@/lib/content/pageRows';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { packSimulatorPage, restoreSimulatorPage } from '@/lib/gacha/simulatorPageData';
import { packBacklogPage } from '@/lib/pulls/backlogPageRows';
import { packRewardPage, restoreRewardPage } from '@/lib/pulls/rewardTrackerPage';
import type { TrackerBacklog } from '@/lib/pulls/backlogPageData';
import { packSeries, restoreSeries } from '@/lib/pulls/rewardTrackerSeries';
import { excludeStageKinds } from '@/lib/pulls/stageKinds';
import { encodeStoryProps, restoreStoryProps, type StoryPageProps } from '@/lib/story/storyPageData';
import { regionalFreeRewards, type RegionalWindow } from '@/lib/time/regional';
import { packRegionalPage } from '@/lib/time/regionalPage';

const list = <T>(make: (i: number) => T) => Array.from({ length: 24 }, (_, i) => make(i));
const release = { release: 'published', assets: { 'arkpedia-image-assets': 'different' }, media: { legacy: 'custom' } };
const sponsor = { version: 1, campaigns: [{ name: 'Current' }], now: 100 };

function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) frozen(child);
  }
  return value;
}

function replay<T extends object>(props: T, encode: (props: T) => object, restore: (wire: never) => object) {
  const expected = JSON.stringify(props);
  const data = encode(frozen(props));
  isSerializableProps('/fixture', 'getStaticProps', data);
  const wire = frozen(JSON.parse(JSON.stringify(data)));
  for (const value of [props, wire, wire]) {
    assert.equal(JSON.stringify(restorePageProps({ restorePageProps: restore }, value)), expected);
  }
  return wire;
}

const time = (poolId: string): RegionalWindow => ({
  startAt: '2026-10-15T04:00:00.000Z', endAt: '2026-10-29T19:00:00.000Z', poolId, timingSource: 'official',
});

test('simulator restores independent calendars by name, including corrected hours, art, aliases and unpublished lineups', () => {
  const banners = list<HeadhuntingBanner>(i => {
    const name = i === 0 ? 'Kernel Locating #6 (Global)' : i === 1 ? 'Kernel #02 (Global)' : `Standard Pool #${i} (Global)`;
    return {
      name, year: 0, category: '', cn_date: i === 1 ? null : '2026/09/20–2026/10/04',
      global_date: i ? '2026/10/15–2026/10/29' : '2026/9/17; estimate',
      banner_image: i ? '/headhunting-banner-images/' + name.replaceAll('#', '') + '.webp' : '/override.webp',
      six_stars: i ? ['A', 'unlisted', 'A'] : [], rate_up_six_stars: [], five_stars: [], four_stars: [],
      pull_type: 'standard', linked_event: i ? null : 'Event', ...(i === 0 && { aliases: ['old'], globalLineupPending: true }),
    };
  });
  const calendar = (region: string) => Object.fromEntries(banners.map(({ name }, i) => [name, time(`TEST_${region}_${i}`)]));
  const jp = calendar('JP');
  const kr = Object.fromEntries(Object.entries(calendar('KR')).reverse());
  delete jp[banners[0].name];
  kr[banners[2].name].endAt = '2026-10-29T19:15:00.000Z';
  kr[banners[3].name].art = { url: 'https://example.org/ko', sha1: 'local', path: 'regional.webp' };
  kr[banners[4].name].poolId = 'corrected';
  kr['지역'] = time('local');
  const props = {
    __contentRelease: release, banners, now: 123,
    pools: { five: [], six: [{ name: 'A', icon: '/six-star-icons/A - Base.webp' }, { name: 'B', icon: '/alternate.webp' }], four: [], three: [] },
    kernelLookup: { A: '2026/01/09', B: 'N/A' }, releaseLookup: { A: '2026-01-10', Legacy: '2026/02/11' },
    howToObtainLookup: { B: {}, ['__proto__']: { Limited: 'Yes' }, A: { 'Standard Headhunting': 'Yes' } },
    operatorSeriesMap: { B: 'festival' }, kernelExclusiveNames: ['Legacy', 'A'],
    __contentTables: { 'sponsor-campaigns': sponsor, 'regional-schedules': { version: 1 as const, servers: {
      kr: { sources: {}, banners: kr }, en: { sources: {}, banners: calendar('EN') }, jp: { sources: {}, banners: jp },
    } } },
  };
  const sent = replay(props, packSimulatorPage, restoreSimulatorPage);
  assert.equal(sent.__simulator, 1);
  assert.deepEqual(sent.pools.six, ['A', props.pools.six[1]]);
  assert.ok(JSON.stringify(sent).length < JSON.stringify(props).length / 2);
  replay(props, page => packPageProps(packRegionalPage(page), ['banners']), restoreSimulatorPage);
  const legacy = { ...props, banners: [{ ...banners[0], four_stars: undefined }, ...banners.slice(1)] };
  assert.ok(!('__simulator' in replay(legacy, packSimulatorPage, restoreSimulatorPage)));
  const invalid = { ...props, kernelExclusiveNames: [0] } as unknown as typeof props;
  assert.ok(!('__simulator' in replay(invalid, packSimulatorPage, restoreSimulatorPage)));
});

test('numeric stage runs preserve padding, irregular challenge pairs, text and very large suffixes', () => {
  const stages = ['only#f#', 's_09', 's_09#f#', 's_10', 's_10#f#', 's_11', 's_13', 's_13', 's_14',
    '10000000000000000007', 'legacy', 'legacy#f#', '0099', '0100', '__proto__'];
  const sent = packSeries(stages, '#f#');
  assert.deepEqual(sent[1], ['s_09', -2]);
  assert.deepEqual(restoreSeries(sent, '#f#'), stages);
});

test('tracker keeps missing costs distinct from zero, stage exclusions, paradox portraits and historical reward windows', async () => {
  const freeRewards = list(i => ({
    id: 'free:signin84:' + (i + 1), name: 'December · Day ' + (i + 1), group: 'Login', forecast: !!i,
    startAt: 1, endAt: 2, rewards: [{ id: 'a', name: 'A', count: i + 1 }],
    ...(i < 2 && { beginner: { id: 'old', startTs: 0, endTs: 1, current: false } }),
  }));
  const backlogSources: TrackerBacklog = {
    stageSanity: { ['__proto__']: 7, extra: 8, main_01: 0, main_02: 10, res: 1 },
    chapters: [{ id: 'chapter', label: 'Episode', name: 'One', op: 4,
      stages: ['main_01', 'main_01#f#', 'main_02', 'main_02#f#'], stageCodes: ['0-1', '0-1 CM', '0-2', '0-2 CM'],
      stageKinds: [[], ['challenge'], [], ['challenge']] }],
    playable: [{ id: 'event', name: 'Legacy', op: 1 }], resources: [{ id: 'resource:res', name: 'First', amount: 1 }],
    annihilation: [], originiteByStageType: {}, annihilationOrundum: 0, sharedForecast: true,
    paradox: [{ id: 'paradox:mem_abc_1', operatorId: 'char_01_abc', name: 'A · One', amount: 200 },
      { id: 'legacy', operatorId: '!legacy', name: 'B · Two', amount: 100 },
      { id: 'other', operatorId: 'char_!test', name: 'Malformed\ud800', amount: 0 }],
  };
  const jp = { sources: {}, releases: { b: 100, a: -1 }, rewardWindows: Object.fromEntries(
    freeRewards.map(row => [row.id, time('same')])) };
  const props = {
    __contentRelease: release, backlogSources, freeRewards, now: 2,
    rewardIcons: { a: '/material-icons/a.webp', b: '/profile-avatars/Legacy.webp', c: '/custom', other: '/material-icons/test.webp?v=2' },
    paradoxIcons: { char_01_abc: '/six-star-icons/A%20-%20Base.webp', '!legacy': '/custom', 'char_!test': '/three-star-icons/custom.webp' },
    __contentTables: { 'regional-schedules': { version: 1 as const, servers: {
      jp, kr: structuredClone(jp), en: { sources: {}, releases: { a: 1, b: 2 }, rewardWindows: {} },
    } }, 'sponsor-campaigns': sponsor },
  };
  const wire = replay(props, packRewardPage, restoreRewardPage);
  assert.equal(wire.__tracker, 1);
  assert.equal(wire.__contentTables['regional-schedules'].servers.kr, 'jp');
  await import('./css-modules');
  const { default: tracker } = await import('@/pages/reward-tracker');
  const restored = restorePageProps<typeof props>(tracker, wire);
  assert.equal(JSON.stringify(restored), JSON.stringify(props));
  const stages = restored.backlogSources;
  assert.deepEqual(excludeStageKinds(stages, new Set(['challenge']), null).backlog.chapters[0].stages, ['main_01', 'main_02']);
  assert.equal(stages.stageSanity!.main_01, 0);
  assert.equal(Object.hasOwn(stages.stageSanity!, 'main_01#f#'), false);
  const servers = restored.__contentTables['regional-schedules'].servers;
  assert.ok(regionalFreeRewards(restored.freeRewards, servers.jp, 'jp')[0].endAt > props.now);
  assert.notEqual(servers.jp, servers.kr);
  const partial = { ...props, backlogSources: { ...backlogSources, stageSanity: { z: 10, a: 0 } }, paradoxIcons: { legacy: '/only' } };
  replay(partial, packRewardPage, restoreRewardPage);
  // Older pages packed chapters and regional calendars independently. Exercise
  // the actual route hook as well as the import used by browser fixtures.
  const older = { ...props, backlogSources: {
    ...backlogSources, chapters: list(i => ({ ...backlogSources.chapters[0], id: 'chapter-' + i })),
  } };
  const old = replay(older, page => packPageProps(packBacklogPage(packRegionalPage(page)), ['freeRewards']), restoreRewardPage);
  assert.deepEqual(old.backlogSources.__rowFields, ['chapters']);
  assert.equal(JSON.stringify(restorePageProps(tracker, old)), JSON.stringify(older));
  const noIcons = { ...props, paradoxIcons: undefined };
  const legacy = JSON.parse(JSON.stringify(noIcons));
  assert.ok(!('__tracker' in replay(legacy, packRewardPage, restoreRewardPage)));
});

test('story links, legends, comic chapters and section indices survive legacy and compact pages', () => {
  const bounds = { x: 1, y: 2, width: 3, height: 4 };
  const props: StoryPageProps = {
    library: [
      ...list(i => ({ id: 'story_a' + i + '_set_1', title: 'Op ' + i + ' [1]', category: 'record' as const,
        image: '/six-star-icons/Op%20' + i + '%20-%20Base.webp', imageKind: 'portrait' as const })),
      { id: 'uniequip_002_test', category: 'module', title: 'Test, ABC X', image: '/override.webp' },
      { id: 'unusual', category: 'record', title: 'Legacy\ud800', url: '/custom', image: '/art' },
    ],
    chapters: {
      story_a0_set_1: [[0, 'A-1', 'Name', 'before'], [1, 'A-1', 'Name', 'after'], [2, '', '', 'intro']],
      orphan: [[4, 'A|2', 'Legacy', 'before'], [5, 'A|2', 'Legacy', 'after'], [7, '', 'Name | tag', ''], [8, '', 'Next', '']],
      ['__proto__']: [[0, '', 'lone', '']], unusual: [],
    },
    map: {
      source: 'Source', title: 'Map', bounds, reader: 'Reader',
      elements: list(i => ({ ...bounds, type: 'picture', id: String(i), image: i ? 'story-map/' + i + '.webp' : '/override',
        link: { story: 'story_a' + i + '_set_1', title: i ? 'Op ' + i + ' [1]' : 'Override',
          url: i ? 'https://arknights.timo.beer/story.html#record&story_a' + i + '_set_1&0' : '/outside' } })),
      manga: [{ id: 'story', title: "A's", image: 'story-map/story.webp', section: null, chapters: 9,
        url: 'https://www.arknights.global/comic?name=A%27s&chapter=1', latestUrl: '/outside' }],
    },
  };
  const wire = replay(props, encodeStoryProps, restoreStoryProps);
  assert.equal(wire.__story, 1);
  assert.deepEqual(wire.chapters[0], ['pA-1|Name', 'i']);
  assert.equal(wire.map.manga[0].url, 0);
  const legacy = { library: props.library, map: props.map };
  replay(legacy, encodeStoryProps, restoreStoryProps);
  const oldWire = { library: props.library, map: props.map, __chapterIds: [0], chapters: [[[0, 'A-1', 'Name', 'before'], 0]] };
  const old = restoreStoryProps(JSON.parse(JSON.stringify(oldWire)));
  assert.deepEqual(old.chapters!.story_a0_set_1, props.chapters!.story_a0_set_1.slice(0, 2));
});
