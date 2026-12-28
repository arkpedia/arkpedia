import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { StoryPeople } from '../../lib/story/nativeStory';
import { bundledStoryLibrary, bundledStoryMap } from '../../lib/story/storyMapData';
import { chapterProgress } from '../../lib/story/storyProgress';
import { TERRA_ANCHORS, TERRA_LIBRARY_PLACES, TERRA_SITES } from '../../lib/story/terraAtlas';
import { buildTerraGraph } from '../../lib/story/terraGraph';
import { terraAppearances, terraCountryMarks, terraLayerMarks, createTerraPeopleSearch, type LayerMark } from '../../lib/story/terraLayers';

const map = bundledStoryMap();
const { nodes, arcs } = buildTerraGraph(map);
const library = new Map(bundledStoryLibrary().map(entry => [entry.id, entry]));
const extras = Object.keys(TERRA_LIBRARY_PLACES).map(id => library.get(id)!);
const manga = new Map(map.manga?.map(comic => [
  comic.onBoard ?? comic.id, { comic, state: 'unread', bookmark: null },
]));
const input = { nodes, extras, library, chapters: { manga, bookmarks: new Map<string, unknown>() },
  savedStories: new Set<string>(), savedPlaces: new Set<string>(), appearances: new Set<string>() };

test('all mapped stories retain reader categories and the event archive distinguishes Intermezzi', () => {
  const { stories, sites } = terraLayerMarks(input);
  assert.equal(stories.size, nodes.length + extras.length);
  assert.deepEqual([...sites.keys()].sort(), TERRA_SITES.map(site => site.key).sort());
  assert.equal(sites.get('lungmen')?.type, 'main');
  assert.equal(sites.get('azure-dream')?.type, 'side');
  assert.equal(sites.get('blackflow-plantation')?.type, 'vignette');
  assert.equal(sites.get('caerula-arbor')?.type, 'other');
  const events: { name: string }[] = readdirSync('data/events').filter(file => /^events_\d+\.json$/.test(file))
    .flatMap(file => JSON.parse(readFileSync('data/events/' + file, 'utf8')));
  const names = new Set(events.filter(event => event.name.startsWith('[Intermezzo')).map(e => e.name.replace(/^\[.*?\] /, '')));
  assert.ok(names.has('Stultifera Navis'));
  for (const [id, mark] of stories) {
    const entry = library.get(id);
    if (entry?.category === 'side') assert.equal(mark.type, names.has(entry.title) ? 'intermezzi' : 'side', entry.title);
  }
});

test('unfinished positions, completed parts and manual story and place saves stay distinct', () => {
  const progress = (id: string) => chapterProgress({ main_0: [0, 1], main_1: [0], main_2: [500] }, id,
    [[0, '', '', 'before'], [1, '', '', 'after']]).status;
  const bookmarks = new Map([['main_0', ['main_0', 0, 15]], ['main_5', ['main_5', 0, 4]]]);
  const { stories, sites } = terraLayerMarks({ ...input, chapters: { manga, bookmarks, progress },
    savedStories: new Set(['act50side']), savedPlaces: new Set(['district-five', 'unknown']),
    appearances: new Set(['main_5', 'off-map']) });
  assert.deepEqual(stories.get('main_0'), { type: 'main', progress: 'read' });
  assert.deepEqual(stories.get('main_1'), { type: 'main', progress: 'partial' });
  assert.deepEqual(stories.get('main_2'), { type: 'main' });
  assert.deepEqual(sites.get('district-five'), { type: 'main', bookmark: true });
  assert.deepEqual(sites.get('lungmen'), { type: 'main', progress: 'partial', position: true, character: true });
  assert.deepEqual(sites.get('azure-dream'), { type: 'side', bookmark: true });
  assert.ok(!sites.has('unknown') && !stories.has('off-map'));
});

test('only explicit saves contribute bookmark markers, even on stories with a reading position', () => {
  const chapters = { manga, bookmarks: new Map([['main_5', ['main_5', 0, 4]]]) };
  for (const saved of [false, true]) {
    const { sites, stories } = terraLayerMarks({ ...input, chapters, savedStories: new Set(saved ? ['main_5'] : []) });
    for (const mark of [stories.get('main_5'), sites.get('lungmen'), terraCountryMarks(sites, nodes).get('lungmen')]) {
      assert.equal(mark?.position, true);
      assert.equal(mark?.progress, 'partial');
      assert.equal(mark?.bookmark, saved || undefined);
    }
  }
});

test('the original Rhine Lab comic uses its shelf ID and never marks the Lone Trail landmark', () => {
  const comic = map.manga!.find(item => item.onBoard)!;
  const books = new Map([[comic.onBoard!, { comic, state: 'partial', bookmark: { chapter: 1, page: 5 } }]]);
  const { stories, sites } = terraLayerMarks({ ...input, chapters: { ...input.chapters, manga: books } });
  assert.deepEqual(stories.get(comic.id), { type: 'manga', progress: 'partial', position: true });
  assert.ok(!stories.has(comic.onBoard!));
  assert.deepEqual(sites.get('rhine-lab'), { type: 'intermezzi' });
});

test('every landmark contributes to exactly one reachable overview pin, including library-only locations', () => {
  const pins = new Set([...arcs.map(arc => arc.id), 'lungmen'].filter(id => TERRA_ANCHORS[id]));
  const { sites } = terraLayerMarks(input);
  for (const key of sites.keys()) {
    const countries = terraCountryMarks(new Map([[key, { bookmark: true }]]), nodes);
    assert.equal(countries.size, 1, key);
    assert.ok(pins.has([...countries.keys()][0]), key);
  }
  assert.deepEqual(new Set(terraCountryMarks(sites, nodes).keys()), pins);
});

test('overview combines progress and visible layers without hiding the only enabled category', () => {
  const sites = new Map<string, LayerMark>([
    ['iberia', {}], ['stultifera-navis', { progress: 'read', type: 'intermezzi', bookmark: true }],
    ['under-tides', { progress: 'read', type: 'intermezzi', character: true }], ['forgotten-lighthouse', {}],
  ]);
  const overview = () => terraCountryMarks(sites, nodes).get('iberia');
  assert.deepEqual(overview(), { progress: 'partial', type: 'intermezzi', bookmark: true, character: true });
  sites.set('iberia', { progress: 'read', type: 'side' });
  sites.set('forgotten-lighthouse', { progress: 'read' });
  assert.deepEqual(overview(), { progress: 'read', type: 'mixed', bookmark: true, character: true });
  assert.deepEqual(sites.get('iberia'), { progress: 'read', type: 'side' });
});

test('People aliases follow verified redirects and keep unrelated speakers with the same name separate', () => {
  const { stories } = terraLayerMarks(input);
  const journey = (chapter: string, lines = 1) => ({ chapter, lines, title: chapter, category: 'side', firstPart: 0, firstLine: 0 });
  const people: StoryPeople = {
    pairs: [], chapters: {}, redirects: { old: 'w' },
    cast: ['w', 'guard1', 'guard2', 'unmapped'].map(id => ({
      id, name: id === 'w' ? 'W' : 'Guard', aliases: id === 'w' ? ["Wiš'adel"] : [], firstLine: 0, lines: 1,
    })),
    journeys: { w: [journey('act33side'), journey('main_0', 0)], guard1: [journey('main_0')],
      guard2: [journey('main_1')], unmapped: [journey('operator_record')] },
  };
  const search = createTerraPeopleSearch(people, stories);
  const find = (query: string) => search(query).map(s => s.id);
  assert.deepEqual(find(''), ['w', 'guard1', 'guard2']);
  assert.deepEqual(find('gua'), ['guard1', 'guard2']);
  assert.deepEqual(find('wisadel'), ['w']);
  assert.deepEqual(find('Guard'), ['guard1', 'guard2']);
  assert.deepEqual([...terraAppearances(people, 'old')], ['act33side']);
  assert.deepEqual([...terraAppearances(people, 'guard2')], ['main_1']);
  assert.deepEqual(createTerraPeopleSearch(null, stories)(''), []);
  assert.deepEqual(createTerraPeopleSearch(people, new Map())(''), []);
  assert.equal(terraAppearances(undefined, 'guard2').size, 0);
  assert.equal(terraAppearances(people, 'missing').size, 0);
});

const index = 'public/story-reader/people.json';
test('generated dialogue index lights only mapped stories and follows merged NPC labels when present',
  { skip: !existsSync(index) }, () => {
    const people: StoryPeople = JSON.parse(readFileSync(index, 'utf8'));
    const { stories } = terraLayerMarks(input);
    const search = createTerraPeopleSearch(people, stories);
    assert.equal(search('').length, 12);
    assert.equal(search('am').length, 20);
    assert.deepEqual(search('zzzz_no_speaker'), []);
    const [amiya] = search('Amiya');
    const { sites } = terraLayerMarks({ ...input, appearances: terraAppearances(people, amiya.id) });
    assert.equal(sites.get('lungmen')?.character, true);
    assert.equal(sites.get('caerula-arbor')?.character, undefined);
    if (people.redirects) {
      const [gertrude] = search('Gertrude');
      assert.equal(gertrude.name, 'Gertrude Strollo');
      assert.deepEqual(terraAppearances(people, 'story_pianst_set_2_Gertrude'), terraAppearances(people, gertrude.id));
      assert.equal(search('Enciodes')[0].name, 'SilverAsh');
    }
  });
