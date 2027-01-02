import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pin from '../../config/story-catalogue-supplement.json';
import { nativeScriptUrl, type StoryLine, type StoryStats } from '../../lib/story/nativeStory';
import { companionRows, companionSourceUrl, companionTextUrl } from '../../lib/story/companionText';
import { displayRegionalDoctorLines } from '../../lib/story/storyDoctor';
import { regionalLines } from '../../lib/story/readerLanguage';
import { extendStoryStats } from '../../lib/story/nativeStoryHooks';
import { withStoryCatalogueSupplement } from '../../lib/story/storyCatalogue';
import { storyModuleTitle } from '../../lib/story/storyModuleTitle';
import { relatedOperatorName } from '../../lib/story/relatedLinks';
import { storyChoicePath, inferStoryAnswers } from '../../lib/story/storyChoices';
import { catalogueReader, isCompanionEpisode, storyExtensionUrl, storyReaderUrl, storyReleaseUrl } from '../../lib/story/storyRelease';
import { SHELF_DEFAULTS, shelfPart, storyShelf, type ShelfEntry } from '../../lib/story/storyShelf';
import { loreRoutes } from '../../lib/story/storyLore';
import type { StoryChapters } from '../../lib/story/storyChapters';

const skip = !catalogueReader;
const companion = (file: string) => '/story-reader-supplement/' + pin.revision + '/' + file + '.json';
const load = <T>(file: string) => JSON.parse(readFileSync('public' + companion(file), 'utf8')) as T;

test('field dialogue exposes ten verified routes by title or ID without assigning episode numbers', { skip }, () => {
  for (const [chapter, expected] of [
    ['act1sandbox', [['main-1-click',0],['mantic-1-click',4],['trademan-1-click',4]]],
    ['sandbox_1', [['main1-1-op',1],['main2-1-op',3],['main3-1-op',5],['miner-1-op',7],
      ['xbele-1-ed',7],['clking-1-react',7],['cook-1-op',7]]],
  ] as const) {
    const routes = loreRoutes(chapter);
    assert.deepEqual(routes.map(row => [row.id,row.after]), expected);
    for (const route of routes) {
      for (const query of [route.title,route.id]) {
        assert.deepEqual(shelfPart(chapter, [[route.after,'','Intro','']], query), { route:route.id, label:route.title });
      }
      assert.equal(shelfPart(chapter, [], route.id), undefined);
    }
  }
  assert.deepEqual(loreRoutes('sandbox_2'), []);
  assert.deepEqual(loreRoutes('constructor'), []);
});

test('verified Guard and Medic module owners replace only the stale Caster prefix', { skip }, () => {
  const ids = ['uniequip_002_amiya2', 'uniequip_002_amiya3', 'uniequip_002_amiya'];
  const entries = ids.map(id => ({ id, category:'module' as const, title:load<StoryStats>(id).title, url:load<StoryStats>(id).url }));
  const result = withStoryCatalogueSupplement(entries, {}).entries;
  for (const [i, entry] of entries.entries()) {
    const expected = ['Amiya (Guard), AFT X','Amiya (Medic), INC X','Amiya (Caster), CCR Y'][i];
    assert.equal(result[i].title, relatedOperatorName(entry.id) ? expected : entry.title);
    assert.equal(result[i].title, storyModuleTitle(entry.id, entry.title));
    assert.equal(result[i].url, entry.url);
    assert.ok(entry.title.startsWith('Amiya (Caster), '));
  }
});

test('all approved supplemental slots are independently readable with verified English source links', { skip }, () => {
  const groups = [
    ...pin.routes.modules.map(suffix => ['uniequip_' + suffix, [0]] as const),
    ...Object.entries(pin.routes.standalone), ...Object.entries(pin.routes.extensions),
  ];
  assert.equal(groups.length, 558);
  assert.equal(pin.routes.modules.length, 490);
  let parts = 0;
  let sentences = 0;
  for (const [id, indices] of groups) {
    const mixed = Object.hasOwn(pin.routes.extensions, id);
    assert.equal(storyExtensionUrl(id), mixed ? companion(id) : undefined);
    assert.equal(storyReaderUrl(id), mixed ? storyReleaseUrl('story-reader/' + id + '.json') : companion(id));
    const stats = load<StoryStats>(id);
    assert.deepEqual(stats.sections.map(section => section.index), indices);
    assert.equal(stats.minutes, stats.sections.reduce((sum, section) => sum + section.minutes, 0));
    for (const { index, title, path, minutes } of stats.sections) {
      const key = id + '/' + index;
      assert.ok(isCompanionEpisode(id, index) && title.trim() && minutes > 0, key);
      assert.equal(storyReaderUrl(key), companion(key));
      const lines = load<StoryLine[]>(key);
      assert.ok(lines.length && lines.every(line => line.text?.trim() && !line.person), key);
      const source = nativeScriptUrl(stats.revision, path);
      if (id.startsWith('uniequip_')) assert.ok(source.endsWith('/en/gamedata/excel/uniequip_table.json'));
      else if (id === 'act13mini') assert.ok(source.includes('akgcc/akgcc.github.io/' + pin.miniRevision + '/gamedata/en_US/'));
      else if (id === 'act1sandbox' || id === 'act17d1') assert.ok(source.includes('ArknightsGameData_YoStar/' + pin.archiveRevision + '/en_US/'));
      else assert.ok(source.endsWith('/' + pin.source + '/en/gamedata/story/' + path + '.txt'));
      parts++;
      sentences += lines.length;
    }
  }
  assert.deepEqual([parts, sentences], [946, 22649]);
  assert.equal(load<StoryStats>('act5d1').sections[0].path, 'obt/rune/ui_rune_overall_cc');
  assert.equal(load<StoryStats>('act5d1').sections[1].path, 'activities/act5d1/ui_act5d1_cc');
});

test('unknown IDs, reserved battle indices, video slots and ordinary story data stay on the immutable package', { skip }, () => {
  for (const file of ['sandbox_1/2', 'act1sandbox/1', 'act5d1/2', 'main_9/1', 'main_10/0', 'main_14/39', 'main_17', 'act21side/24',
    'act13mini/6', 'rogue_6', 'rogue_0/00', 'uniequip_002_ling/1', 'uniequip_001_missing', 'people', 'npcs', 'constructor']) {
    assert.equal(storyReaderUrl(file), storyReleaseUrl('story-reader/' + file + '.json'));
  }
  assert.throws(() => nativeScriptUrl(pin.archiveRevision, 'activities/act17d1/../other'));
  assert.throws(() => nativeScriptUrl(pin.miniRevision, 'activities/act13mini/level_act13mini_st07'));
  assert.throws(() => nativeScriptUrl(pin.source, 'uniequip_002_ling/0'));
});

test('chapter corrections retain prior People, valid continuations and persistent numeric bookmarks', { skip }, () => {
  const extension = load<StoryStats>('main_9');
  const original = { ...extension, minutes: 20, next: { chapter:'main_10', part:1 },
    cast: [{ id:'horn', name:'Horn', lines:3, firstLine:1 }], pairs:[{ a:'horn', b:'bagpipe', count:2 }],
    sections:[{ ...extension.sections[0], index:1, title:'Opening', minutes:20 }] };
  const merged = extendStoryStats(original, extension);
  assert.deepEqual(merged.sections.map(s => s.index), [0, 1]);
  assert.equal(merged.sections[1], original.sections[0]);
  assert.equal(merged.minutes, original.minutes + extension.minutes);
  for (const key of ['cast', 'pairs', 'next'] as const) assert.equal(merged[key], original[key]);
  assert.equal(extendStoryStats(original, null), original);
  assert.equal(extendStoryStats(merged, extension), merged);
  assert.equal(extendStoryStats(original, { ...extension, revision:'0'.repeat(40) }), original);
  assert.equal(extendStoryStats(original, { ...extension, url:'different' }), original);
});

test('restore only empty names, retain index gaps and add the previously unlisted Mechanist module once', () => {
  const input: StoryChapters = { main_10:[[29, '', '', ''], [31, '', 'Previously named', '']], act29side:[[24, '', '', '']] };
  const { entries, chapters } = withStoryCatalogueSupplement([], input);
  assert.deepEqual(chapters.main_10, [[29, '', 'Note 1', ''], [31, '', 'Previously named', '']]);
  assert.equal(input.main_10[0][2], '');
  assert.equal(chapters.act29side[0][2], 'Student Marlies');
  assert.deepEqual(entries.map(item => item.id), ['uniequip_002_mcnist']);
  assert.equal(chapters.uniequip_002_mcnist[0][2], "Mechanist's Special Operator Badge");
  assert.deepEqual(withStoryCatalogueSupplement(entries, chapters), { entries, chapters });
});

test('episode lookup preserves sparse indices, exact stage boundaries and both original and localized titles', () => {
  const entries: ShelfEntry[] = ['Patriot', 'First', 'Last'].map((name, i) => ({ id:'main_' + i, category:'main', name, title:name, url:'' }));
  const chapters: StoryChapters = {
    main_0:[[0, '17-18', 'Other', '']],
    main_1:[[7, '7-18', 'Death of a Patriot', 'before'], [8, '7-18', 'Death of a Patriot', 'after']],
    main_2:[[1, '7-180', 'Victory', '']],
  };
  const find = (q: string) => storyShelf(entries, { ...SHELF_DEFAULTS, q }, 'ja', chapters,
    (_, code) => code === '7-18' ? '日本語の題名' : undefined).matches;
  for (const q of ['7‑18', '7-18', '7-18 death', 'Death of a Patriot', '日本語の題名']) {
    assert.deepEqual(find(q).map(row => row.matchedPart), [{ index:7, label:'7-18 · 日本語の題名' }]);
  }
  assert.deepEqual(find('Patriot').map(row => row.id), ['main_0', 'main_1']);
  assert.deepEqual(find('7-1'), []);
});

test('the companion reply selects one target and deep links infer that choice', { skip }, () => {
  const rows = load<StoryLine[]>('act21side/28');
  const question = rows.findIndex(row => row.decision);
  assert.equal(rows[question].decision?.length, 3);
  const starts = rows.flatMap((row, index) => row.branch ? [index + 1] : []);
  assert.equal(starts.length, 3);
  starts.forEach((target, i) => {
    const route = storyChoicePath(rows, { [question]:i });
    assert.deepEqual(starts.filter(index => route.indices.includes(index)), [target]);
    assert.deepEqual(inferStoryAnswers(rows, target), { [question]:i });
  });
});

test('every available regional episode projects onto the canonical source without changing its addresses or replies', { skip }, () => {
  const groups = [...pin.routes.modules.map(suffix => 'uniequip_' + suffix),
    ...Object.keys(pin.routes.standalone), ...Object.keys(pin.routes.extensions)];
  const reflowed = { jp:210, kr:53, cn:18, tw:20 };
  const buckets = new Map<string, string>();
  for (const language of ['jp', 'kr', 'cn', 'tw'] as const) {
    let count = 0, regrouped = 0, lines = 0, decisions = 0;
    for (const id of groups) {
      const chapter = load<StoryStats>(id);
      for (const { path, index } of chapter.sections) {
        const key = id + '/' + index;
        const url = companionTextUrl(id, index, language);
        const absent: string[] = pin.languages[language].missing;
        if (absent.includes(key)) {
          assert.equal(url, undefined, key);
          continue;
        }
        assert.ok(url?.startsWith('/story-reader-supplement/' + pin.revision + '/' + language + '/'), key);
        const archived = chapter.revision === pin.archiveRevision || chapter.revision === pin.miniRevision;
        const locale = archived ? { jp:'ja_JP', kr:'ko_KR', cn:'zh_CN', tw:'tw' }[language] : language;
        const stem = archived && language === 'cn' ? 'Kengxxiao/ArknightsGameData/' + pin.archiveChinaRevision + '/zh_CN/gamedata/'
          : language === 'tw' && chapter.revision === pin.miniRevision
            ? 'aelurum/ArknightsGameData/' + pin.archiveTaiwanRevision + '/zh_TW/gamedata/'
          : archived && language !== 'tw' ? chapter.revision === pin.miniRevision
            ? 'akgcc/akgcc.github.io/' + pin.miniRevision + '/gamedata/' + locale + '/'
            : 'PuppiizSunniiz/ArknightsGameData_YoStar/' + pin.archiveRevision + '/' + locale + '/gamedata/'
          : 'ArknightsAssets/ArknightsGamedata/' + pin.source + '/' + locale + '/gamedata/';
        assert.ok(companionSourceUrl(chapter.revision, path, language)?.includes('/' + stem), key);
        if (!buckets.has(url!)) buckets.set(url!, readFileSync('public' + url, 'utf8'));
        const rows = companionRows(buckets.get(url!)!, id, index, path, language);
        assert.ok(rows, key);
        const english = load<StoryLine[]>(key);
        const overlay = regionalLines(english, displayRegionalDoctorLines(rows, language, 'Reader'), language, path);
        assert.ok(overlay && !overlay.english.size && overlay.lines.length === english.length, key);
        for (const [i, row] of overlay.lines.entries()) {
          assert.equal(row.rowId, english[i].rowId);
          assert.equal(row.branch, english[i].branch);
          assert.equal(row.frame, english[i].frame);
          assert.equal(row.cues, english[i].cues);
          assert.ok(!row.text.includes('\uE000'));
          if (row.decision) {
            assert.deepEqual(row.decision.map(option => option.value), english[i].decision?.map(option => option.value));
            decisions++;
          }
        }
        if (rows.reflowed) {
          assert.ok(id.startsWith('uniequip_'));
          regrouped++;
        }
        lines += rows.length;
        count++;
      }
    }
    assert.deepEqual([count, lines, regrouped, decisions], [language === 'tw' ? 942 : 946,
      language === 'tw' ? 22590 : 22649, reflowed[language], 226]);
  }
  assert.equal(buckets.size, 256);
  for (const body of buckets.values()) assert.ok(Buffer.byteLength(body) <= 512 * 1024);
});

test('English and unavailable addresses do not request a translation, and malformed shards fail closed', { skip }, () => {
  const id = 'uniequip_002_ling';
  assert.equal(companionTextUrl(id, 0, 'en'), undefined);
  assert.equal(companionTextUrl(id, 1, 'cn'), undefined);
  assert.ok(companionTextUrl('act13mini', 0, 'tw'));
  assert.ok(companionTextUrl('act1sandbox', 0, 'cn'));
  assert.ok(companionTextUrl('act17d1', 0, 'tw'));
  assert.equal(companionTextUrl('act1sandbox', 1, 'jp'), undefined);
  const mini = 'activities/act13mini/level_act13mini_st01';
  assert.equal(companionSourceUrl(pin.miniRevision, mini, 'tw'),
    'https://raw.githubusercontent.com/aelurum/ArknightsGameData/' + pin.archiveTaiwanRevision + '/zh_TW/gamedata/story/' + mini + '.txt');
  assert.equal(companionSourceUrl(pin.miniRevision, 'activities/act13mini/level_act13mini_st07', 'tw'), undefined);
  assert.equal(companionSourceUrl(pin.miniRevision, 'activities/act13mini/level_act13mini_st07', 'cn'), undefined);
  assert.equal(companionSourceUrl(pin.archiveRevision, 'activities/act17d1/../other', 'tw'), undefined);
  assert.equal(companionSourceUrl(pin.archiveRevision, 'activities/act1sandbox/not_a_source', 'kr'), undefined);
  assert.equal(companionTextUrl('uniequip_002_mcnist', 0, 'tw'), undefined);
  const read = (body:string) => companionRows(body, id, 0, id, 'jp');
  const episode = { path:id, rows:[{ kind:'narration', text:'Prose' }] };
  const data = { language:'jp', version:1, revision:pin.source, package:pin.package, episodes:{ [id + '/0']:episode } };
  assert.equal(read(JSON.stringify(data))?.length, 1);
  assert.equal(read('invalid'), undefined);
  assert.equal(read(JSON.stringify({ ...data, language:'kr' })), undefined);
  assert.equal(read(JSON.stringify({ ...data, package:'0'.repeat(40) })), undefined);
  const archived = { path:'activities/act17d1/level_act17d1_entry', rows:episode.rows };
  const open = (revision?:string) => companionRows(JSON.stringify({ ...data,
    episodes:{ 'act17d1/0':{ ...archived, archiveRevision:revision } } }), 'act17d1', 0, archived.path, 'jp');
  assert.equal(open(), undefined);
  assert.equal(open(pin.miniRevision), undefined);
  assert.deepEqual(open(pin.archiveRevision), archived.rows);
  const restored = (archiveRevision?:string) => companionRows(JSON.stringify({ ...data, language:'tw',
    episodes:{ 'act13mini/0':{ path:mini, archiveRevision, rows:episode.rows } } }), 'act13mini', 0, mini, 'tw');
  for (const revision of [undefined, pin.source, pin.miniRevision, pin.archiveChinaRevision]) assert.equal(restored(revision), undefined);
  assert.deepEqual(restored(pin.archiveTaiwanRevision), episode.rows);
  assert.equal(read(JSON.stringify({ ...data, episodes:{ [id + '/0']:{ ...episode, path:'other' } } })), undefined);
  assert.equal(read(JSON.stringify({ ...data, episodes:{ [id + '/0']:{ ...episode,
    rows:[{ ...episode.rows[0], cues:[] }] } } })), undefined);
});
