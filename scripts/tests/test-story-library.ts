import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
// @ts-expect-error Importers are plain JavaScript.
import { timoLibrary } from '../lib/timo-library.mjs';
import { STORY_CATEGORIES, storySeason, storyPageEntries, storyReaderEntries, type StoryLibraryEntry } from '../../lib/story/storyLibrary';
import { packPageProps, unpackPageProps } from '../../lib/content/pageRows';
import { storyChaptersForRelease, type StoryChapters } from '../../lib/story/storyChapters';
import { bundledStoryLibrary, bundledStoryMap } from '../../lib/story/storyMapData';
import { encodeStoryProps, restoreStoryProps } from '../../lib/story/storyPageData';
import { storyLibraryArt } from '../../lib/story/storyLibraryArt';

test('Global release days survive the library and manga projections and compact Story transport', () => {
  const map = bundledStoryMap();
  const entries = bundledStoryLibrary();
  const unknown = { ...entries[0], id: 'without-date', releaseDate: undefined };
  const supplied = { ...entries[0], releaseDate: '2000-01-01' };
  const [unmatched, retained] = storyLibraryArt([unknown, supplied], map);
  assert.equal(unmatched.releaseDate, undefined);
  assert.equal(retained.releaseDate, supplied.releaseDate);
  const page = { map, chapters: {}, library: storyPageEntries(entries) };
  const restored = restoreStoryProps(JSON.parse(JSON.stringify(encodeStoryProps(page))));
  const dates = new Map(restored.library!.map(entry => [entry.id, entry.releaseDate]));
  assert.equal(dates.get('main_0'), '2020-01-16');
  assert.equal(dates.get('main_17'), '2026-10-14');
  assert.equal(dates.get('1stact'), '2020-02-05');
  assert.equal(dates.get('rogue_1_month_team_2'), '2022-08-01');
  assert.equal(dates.get('story_bpipe_set_1'), '2022-03-17');
  assert.equal(dates.get('uniequip_002_ling'), '2022-07-29');
  const comic = restored.map.manga!.find(item => item.id === 'manga-elite-operator-departure')!;
  assert.equal(comic.releaseDate, '2026-03-19');
  assert.notEqual(comic.releaseDate, comic.updated);
});

test('story page columns preserve reader links, overrides and legacy filtering across JSON', () => {
  const standard = bundledStoryLibrary().filter(entry => !entry.id.startsWith('native_'));
  const override = { ...standard[0], id: 'override', url: 'https://arknights.timo.beer/story.html#main&main_3&5' };
  const external = { ...standard[0], id: 'outside', url: 'https://example.org/story' };
  const retired = { ...standard[0], id: 'native_main', url: '/story/read?chapter=main' };
  const entries = [...standard, override, external, retired];
  const page = { library: storyPageEntries(storyReaderEntries(entries)) };
  const wire = JSON.stringify(packPageProps(page, ['library']));
  const { library } = unpackPageProps<typeof page>(JSON.parse(wire));
  assert.ok(library.some(entry => !('url' in entry)));
  assert.ok(!library.some(entry => entry.id === retired.id));
  assert.ok(entries.every(entry => entry.url));
  assert.deepEqual(storyReaderEntries(library), [...standard, override, external]);
  assert.deepEqual(storyReaderEntries([override, retired]), [override]);
});

test('the library uses reader/game categories, including groups absent from a canvas and missing sections', () => {
  const section = { storyTxt: 'obt/main/test', storyName: 'First part' };
  const catalog = {
    ops: { char_001_test: ['Test operator', 'Test'] },
    review: { main_10: { name: 'Ten', infoUnlockDatas: [section] }, main_2: { name: 'Two', infoUnlockDatas: [section] }, event: { name: 'An event', entryType: 'ACTIVITY', infoUnlockDatas: [section] }, vignette: { name: 'A vignette', entryType: 'MINI_ACTIVITY', infoUnlockDatas: [] }, story_test_set_1: { name: 'Record', infoUnlockDatas: [section] } },
    equip: { charEquip: { char_001_test: ['original', 'module_test'] }, equipDict: { module_test: { charId: 'char_001_test', uniEquipName: 'Module title', typeName1: 'SUM', typeName2: 'Y' } } },
    rogue: { topics: { rogue_1: { name: 'An IS theme' } }, details: { rogue_1: { endings: { ending_1: { name: 'An ending' } } } } },
    sandbox: { basicInfo: { sandbox_1: { topicName: 'RA season' } } },
    storyKeys: ['Obt/SandboxPerm/sandbox_1/sandbox_1_entry', 'Obt/SandboxPerm/sandbox_1/sandbox_1_ending_1'],
    extras: { extra: { name: 'An extra event', scripts: [{ txt: 'extra/entry', kind: 'intro' }] }, act1sandbox: { name: 'RA pilot', shelf: 'sandbox', scripts: [{ txt: 'ra/entry', kind: 'intro' }] } },
  };
  const { entries, chapters } = timoLibrary(catalog);
  assert.deepEqual(entries.filter((e: StoryLibraryEntry) => e.category === 'main').map((e: StoryLibraryEntry) => e.id), ['main_2', 'main_10']);
  for (const [category] of STORY_CATEGORIES.filter(([id]) => id !== 'manga')) assert.ok(entries.some((e: StoryLibraryEntry) => e.category === category), category);
  assert.equal(entries.find((e: StoryLibraryEntry) => e.id === 'module_test').title, 'Test operator, SUM Y');
  assert.equal(entries.find((e: StoryLibraryEntry) => e.id === 'vignette').url, 'https://arknights.timo.beer/story.html#mini&vignette&0');
  assert.equal(chapters.vignette, undefined, 'an empty group remains listed with a direct reader link');
  assert.deepEqual(chapters.module_test, [[0, '', 'Module title', '']]);
  assert.deepEqual(chapters.sandbox_1.map((s: unknown[]) => s[2]), ['Prologue', 'Ending 1']);
  assert.equal(entries.find((e: StoryLibraryEntry) => e.id === 'act1sandbox').category, 'sandbox');
  assert.throws(() => timoLibrary({}), /no stories/);
});

test('the shipped library has all eight reading categories, unique deep links, and valid section indices', () => {
  const { entries } = JSON.parse(readFileSync('data/story-library.json', 'utf8')) as { entries: StoryLibraryEntry[] };
  const { chapters } = JSON.parse(readFileSync('data/story-chapters.json', 'utf8')) as { chapters: StoryChapters };
  const map = JSON.parse(readFileSync('data/story-map.json', 'utf8'));
  const onMap = new Set(map.elements.flatMap((e: { link?: { story?: string } }) => e.link?.story ? [e.link.story] : []));
  assert.ok(entries.length > 900);
  assert.ok(entries.filter(e => !onMap.has(e.id)).length > 800, 'canvas membership must never limit the catalogue');
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  for (const entry of entries) {
    const rows = chapters[entry.id] ?? [];
    const native = entry.category === 'rogue' && entry.from === 'tables';
    const nativeId = native ? entry.id : entry.id.startsWith('native_') ? entry.id.slice(7) : undefined;
    assert.equal(entry.url, nativeId ? `/story/read?chapter=${nativeId}` : `https://arknights.timo.beer/story.html#${entry.category}&${entry.id}&0`);
    if (native) {
      const { sections } = JSON.parse(readFileSync(`data/story-reader/${entry.id}.json`, 'utf8'));
      assert.ok(rows.length > 0);
      assert.deepEqual(rows, sections.map(({ code, title, tag }: { code:string; title:string; tag:string }, i:number) => [i, code, title, tag]));
    }
    assert.equal(new Set(rows.map(s => s[0])).size, rows.length, entry.id);
    assert.ok(rows.every(s => Number.isInteger(s[0]) && s[0] >= 0), entry.id);
  }
});

test('Integrated Strategies seasons and monthly records use the same one-based search name and cover', () => {
  assert.equal(storySeason('rogue_0'), 'IS1');
  assert.equal(storySeason('rogue_5_month_team_8'), 'IS6');
  assert.equal(storySeason('main_7'), '');
  const entries = ['rogue_6', 'rogue_6_month_team_1'].map(id => ({
    id, title: id, category: 'rogue' as const, from: 'tables' as const, url: '/story/read?chapter=' + id,
  }));
  assert.deepEqual(storyReaderEntries(storyPageEntries(entries)), entries);
  const map = JSON.parse(readFileSync('data/story-map.json', 'utf8'));
  for (const entry of storyLibraryArt(entries, map)) {
    assert.equal(storySeason(entry.id), 'IS7');
    assert.match(entry.image!, /rogue_6/);
  }
});

test('story categories follow the requested order and representative groups use their own art', () => {
  assert.deepEqual(STORY_CATEGORIES.map(([id]) => id), ['main', 'side', 'mini', 'manga', 'rogue', 'sandbox', 'extra', 'record', 'module']);
  const entries = bundledStoryLibrary();
  for (const id of ['main_0', '1stact', 'act10d5', 'story_ling_set_1', 'uniequip_002_ling']) {
    const entry = entries.find(entry => entry.id === id)!;
    assert.ok(entry.image, id);
    if (['record', 'module'].includes(entry.category)) {
      assert.equal(entry.imageKind, 'portrait', id);
      assert.match(entry.image!, /-star-icons\//, id);
    }
  }
  assert.match(entries.find(entry => entry.id === 'main_15')!.image!, /act2mainss_zone1/);
  assert.match(entries.find(entry => entry.id === 'rogue_1_month_team_1')!.image!, /rogue_1/);
  assert.match(entries.find(entry => entry.id === 'story_ling_set_1')!.image!, /Ling/);
});

test('main-story chapters absent from the canvas use reader covers before event banners', () => {
  const entries = bundledStoryLibrary();
  const art = JSON.parse(readFileSync('data/story-library-art.json', 'utf8'));
  const map = JSON.parse(readFileSync('data/story-map.json', 'utf8'));
  const offCanvasMap = {
    ...map,
    elements: map.elements.filter(
      (element: { type?: string; link?: { story?: string } }) =>
        element.type !== 'picture' || !['main_16', 'main_17'].includes(element.link?.story ?? ''),
    ),
  };
  const rawLibrary = JSON.parse(readFileSync('data/story-library.json', 'utf8')).entries as StoryLibraryEntry[];
  const offCanvasProjected = storyLibraryArt(rawLibrary.filter(entry => ['main_16', 'main_17'].includes(entry.id)), offCanvasMap);
  for (const id of ['main_16', 'main_17']) {
    const entry = offCanvasProjected.find(entry => entry.id === id)!;
    assert.equal(entry.image, art.images[id]);
    assert.match(entry.image!, new RegExp(`^/story-map/timo-${id}-[a-f0-9]+\\.webp$`));
    assert.equal(entry.imageKind, 'art');
    const shipped = entries.find(item => item.id === id)!;
    assert.match(shipped.image!, /^\/(?:story-map|content-art|event-poster)\//, id);
    assert.equal(shipped.imageKind, 'art', id);
  }
  assert.ok(Object.values(art.images).every(image => typeof image === 'string' && image.startsWith('/story-map/')), 'reader images are delivered by our assets repository');
  const legacy = { ...entries.find(entry => entry.id === 'main_17')!, image: 'https://arknights.timo.beer/covers/main_17.jpg' };
  assert.equal(storyLibraryArt([legacy], offCanvasMap)[0].image, art.images.main_17, 'legacy hotlinks are projected onto mirrored artwork');
  assert.match(storyLibraryArt([legacy], map)[0].image!, /^\/(?:story-map|content-art|event-poster)\//, 'legacy hotlinks on the live map never remain external');
});

test('new side stories and vignettes use reader covers even when a release already projected a banner', () => {
  const map = JSON.parse(readFileSync('data/story-map.json', 'utf8'));
  const entries = JSON.parse(readFileSync('data/story-library.json', 'utf8')).entries as StoryLibraryEntry[];
  for (const id of ['act50side', 'act21mini']) {
    const entry = entries.find(row => row.id === id)!;
    const offCanvas = { ...map, elements: [] };
    const [initial] = storyLibraryArt([entry], offCanvas);
    assert.match(initial.image!, new RegExp(`^/story-map/timo-${id}-[a-f0-9]+\\.webp$`));
    const banner = { ...entry, image: '/event-poster/announcement.webp', imageKind: 'art' as const };
    assert.deepEqual(storyLibraryArt([banner], offCanvas), [initial]);
    assert.deepEqual(storyLibraryArt([initial], offCanvas), [initial]);
  }
});

test('a future story without art stays navigable and released image projections are preserved', () => {
  const map = JSON.parse(readFileSync('data/story-map.json', 'utf8'));
  const future: StoryLibraryEntry = { id: 'unknown-future-story', category: 'side', title: 'Unknown future story', url: 'https://arknights.timo.beer/story.html#side&unknown-future-story&0' };
  assert.deepEqual(storyLibraryArt([future], map), [future]);
  const published = { ...future, image: '/content-art/published.webp', imageKind: 'art' as const };
  assert.deepEqual(storyLibraryArt([published], map), [published]);
});

test('canvas-only chapter releases retain off-canvas dialogs; complete catalogues retain their own omissions', () => {
  const bundled: StoryChapters = { main_0: [[0, '', 'Old title', '']], story_ling_set_1: [[0, '', 'Record', '']], uniequip_002_ling: [[0, '', 'Module', '']] };
  const legacy: StoryChapters = { main_0: [[9, '', 'Published title', '']] };
  const chapters = storyChaptersForRelease(legacy, bundled, false);
  assert.equal(chapters.main_0[0][0], 9, 'published section indices retain authority');
  assert.equal(chapters.story_ling_set_1[0][2], 'Record');
  assert.equal(chapters.uniequip_002_ling[0][2], 'Module');
  assert.equal(legacy.story_ling_set_1, undefined, 'the input release is unchanged');
  assert.equal(storyChaptersForRelease(legacy, bundled, true).story_ling_set_1, undefined, 'complete new catalogues can intentionally omit a group');
  assert.deepEqual(storyChaptersForRelease({ story_ling_set_1: [] }, bundled, false).story_ling_set_1, [], 'an explicit empty group is respected');
});
