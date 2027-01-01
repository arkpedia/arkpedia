import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { StoryLine, StoryPeople, StoryStats } from '../../lib/story/nativeStory';
import { isNpcArchive, npcArtSource, npcArtUrl, npcById, npcBySpeaker, withNpcIllustrations, type NpcArchive } from '../../lib/story/npcArchive';
import { npcArtTable } from '../../lib/story/npcArtTable';
import { contentUrl } from '../../lib/content/urls';
import { measureEpisode } from '../../lib/story/nativeStoryStats';
import { storyRowPosition } from '../../lib/story/storyRowAddress';
import { exchanges, isChapterSpeaker, matchesName, profileId } from '../../lib/story/storyConnections';
import { mergeStorySpeakers } from '../build/build-story-people';
import { fillNpcPortraits, npcArchiveBuilder } from '../build/build-npc-archive';

const revision = 'a'.repeat(40);
const artRevision = 'b'.repeat(40);
const role = { id: 'npc_Jun', name: 'Jun', icon: '/npc-icons/Jun.webp', art: ['avg_npc_2126_1/avg_npc_2126_1#1$1.png'] };
const entry = { ...role, lines: 0, journeys: [] };
const archive = { revision, artRevision, entries: [entry] };

test('the NPC snapshot accepts only pinned game art and audited alternate sources', () => {
  assert.ok(isNpcArchive(archive));
  assert.equal(npcArtUrl(archive, entry), 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' +
    artRevision + '/assets/dyn/avg/characters/avg_npc_2126_1/avg_npc_2126_1%231%241.png');
  assert.equal(npcArtUrl(archive, entry, 1), undefined);
  const alt = { ...entry, art: ['https://arknights.wiki.gg/images/Biu.png?db3987'] };
  assert.equal(npcArtUrl(archive, alt), alt.art[0]);
  assert.equal(npcArtSource(alt), 'arknights.wiki.gg');
  for (const file of ['https://example.invalid/x.png', 'https://arknights.wiki.gg/images/../foo.png?ff0000', '/npc-icons/Jun.webp', '../x.png']) {
    assert.equal(npcArtUrl(archive, { ...entry, art: [file] }), undefined);
  }
  assert.equal(isNpcArchive(null), false);
  assert.equal(isNpcArchive({ ...archive, entries: [entry, entry] }), false);
  assert.equal(isNpcArchive({ ...archive, entries: [{ ...entry, icon: 'https://example.invalid/j.png' }] }), false);
  assert.equal(isNpcArchive({ ...archive, entries: [{ ...entry, journeys: [null] }] }), false);
});

test('release illustrations match their own NPC and only replace the pinned artwork', () => {
  const root = '/content-art/story-npcs/';
  const erikson = { ...entry, id: 'npc_E._E._Erikson', art: [root + 'npc_E._E._Erikson.webp'] };
  const paganini = { ...entry, id: 'npc_Paganini', art: ['A', 'B'].map(v => root + 'npc_Paganini_' + v + '.webp') };
  const source = { ...archive, entries: [entry, { ...erikson, art: [] }, { ...paganini, art: [] }] };
  const updated = withNpcIllustrations(source, { [erikson.id]: erikson.art, [paganini.id]: paganini.art });
  assert.ok(isNpcArchive(updated));
  assert.deepEqual(updated, { ...archive, entries: [entry, erikson, paganini] });
  assert.deepEqual(source.entries[1].art, []);
  assert.deepEqual(withNpcIllustrations(source, {}), source);
  assert.equal(npcArtSource(erikson), 'Arkpedia');
  for (const npc of [erikson, paganini]) for (const [i, file] of npc.art.entries()) {
    assert.equal(npcArtUrl(updated, npc, i), file);
    const url = new URL(contentUrl(file));
    assert.equal(url.origin, 'https://assets.arkpedia.net');
    assert.match(url.pathname, /^\/arkpedia\/arkpedia-image-assets\/[a-f0-9]{40}\//);
    assert.ok(url.pathname.endsWith(file));
  }
  for (const file of ['npc_Jun.webp', 'npc_Paganini_C.webp', 'npc_Paganini_A.png', 'npc_Paganini_A.webp?x',
    '../npc_Paganini_A.webp', 'npc_Paganini%2FA.webp', 'npc_Paganini_A.webp#x']) {
    const art = [root + file];
    assert.equal(isNpcArchive({ ...archive, entries: [{ ...paganini, art }] }), false);
    assert.deepEqual(withNpcIllustrations(source, { [paganini.id]: art }), source);
  }
});

test('a scoped name with two actors links only the reviewed focused dialogue and leaves People alone', () => {
  const npc = { ...role, roles: { Jun: ['chapter'] }, focus: { Jun: 'avg_npc_2126_1' } };
  const source = { revision, artRevision, entries: [npc] };
  const builder = npcArchiveBuilder(source, revision, artRevision);
  const chapter = { chapter: 'chapter', title: 'A', category: 'side' };
  const line: StoryLine = { kind: 'dialogue', speaker: 'Jun', person: 'mixed', text: 'A' };
  const frame = { l: role.art[0], r: 'other.png' };
  assert.equal(builder.canonical('chapter', 'Jun', 'Jun', frame), undefined);
  assert.equal(builder.canonical('other', 'Jun', 'Jun', { ...frame, focus: 'l' }), undefined);
  assert.equal(builder.canonical('chapter', 'Jun', 'Jun', { ...frame, focus: 'l' })?.id, role.id);
  const lines: StoryLine[] = [
    { ...line, frame }, { ...line, frame: { ...frame, focus: 'r' } },
    { ...line, frame: { ...frame, focus: 'l' } }, line, { ...line, frame: {} },
  ];
  const before = JSON.stringify(lines);
  builder.record({ ...chapter, chapter: 'other' }, 1, lines);
  builder.record(chapter, 3, lines);
  const data = builder.finish({ cast: [{ id: 'mixed', name: 'Jun', lines: 10, firstLine: 0 }], pairs: [], chapters: {}, journeys: {} });
  assert.equal(JSON.stringify(lines), before);
  assert.deepEqual(data.entries[0].journeys, [{ ...chapter, firstPart: 3, firstLine: 2, lines: 2 }]);
  assert.equal(npcBySpeaker(data, 'mixed'), undefined);
  assert.equal(npcById(data, 'npc_Jun')?.lines, 2);
  assert.throws(() => npcArchiveBuilder(source, artRevision, revision));
  assert.throws(() => npcArchiveBuilder({ ...source, entries: [npc, npc] }, revision, artRevision));
});

test('only complete, chapter-scoped NPC matches gain portraits in People and the two reader casts', () => {
  const npc = { ...role, roles: { Guest: ['a', 'b', 'operator'] }, peopleId: 'other_Guest' };
  const builder = npcArchiveBuilder({ revision, artRevision, entries: [npc] }, revision, artRevision);
  const names = ['a_Guest', 'b_Guest', 'other_Guest', 'char_123'];
  const cast = () => names.map(id => ({ id, name: 'Guest', lines: 1, firstLine: 0 }));
  const people: StoryPeople = { cast: cast(), pairs: [], journeys: {}, chapters: {} };
  const chapter: StoryStats = { cast: cast(), title: 'A', url: '', minutes: 1, pairs: [], revision,
    sections: [{ cast: cast(), index: 1, code: '', path: '', title: 'B', tag: '', minutes: 1, pairs: [] }] };
  for (const [i, id] of names.entries()) {
    builder.record({ chapter: ['a', 'b', 'other', 'operator'][i], title: 'A', category: 'side' }, 1,
      [{ kind: 'dialogue', speaker: 'Guest', person: id, text: 'Hello' }]);
  }
  const result = builder.finish(people);
  assert.equal(result.entries[0].peopleId, 'a_Guest');
  assert.deepEqual(result.entries[0].speakerIds, names.slice(0, 2));
  fillNpcPortraits(result, people, [chapter]);
  const expected = cast().map((s, index) => index < 2 ? { ...s, icon: role.icon } : s);
  for (const group of [people, chapter, chapter.sections[0]]) assert.deepEqual(group.cast, expected);
  const own = '/npc-icons/Original.webp';
  people.cast[0].icon = own;
  fillNpcPortraits({ ...archive, entries: [{ ...entry, peopleId: names[0] }] }, people, []);
  assert.equal(people.cast[0].icon, own);
});

test('reviewed NPC namesakes keep their own dialogue, even within the same episode', () => {
  const npc = (id: string, name: string) => ({ ...role, id, name });
  const builder = npcArchiveBuilder({ revision, artRevision, entries: [
    npc('npc_Midnight_(Houei)', 'Midnight (Houei)'), npc('npc_Frost_(Alive_Until_Sunset)', 'Frost (Alive Until Sunset)'),
    npc('npc_Tragodia', 'Tragodia'), npc('npc_Rat_King', 'Rat King'),
  ] }, revision, artRevision);
  const line: StoryLine = { kind: 'dialogue', text: '…', speaker: 'Midnight' };
  const lines: StoryLine[] = [
    { ...line, frame: { m: 'char_283_midn_1/m.png' } }, { ...line },
    { ...line, frame: { m: 'avg_npc_2101_1/h.png', focus: 'm' } }, { ...line },
  ];
  const stats = measureEpisode(lines, (name, frame) => builder.identify('act50side', 17, name, frame)
    ?? { id: 'char_283_midn', name });
  assert.deepEqual(stats.cast.map(s => [s.id, s.lines]), [['char_283_midn', 2], ['npc_Midnight_(Houei)', 2]]);
  assert.deepEqual(lines.map(l => l.speaker), Array(4).fill('Midnight'));
  assert.equal(stats.pairs[0].firstLine, 1);
  assert.equal(builder.identify('act43side', 17, 'Tragodia')?.id, 'npc_Tragodia');
  assert.equal(builder.identify('act43side', 17, 'Lucian'), undefined);
  assert.equal(builder.identify('act17side', 1, 'Frost')?.id, 'npc_Frost_(Alive_Until_Sunset)');
  assert.equal(builder.identify('act17d0', 1, 'Frost'), undefined);
  assert.equal(builder.identify('act23side', 1, 'Lin')?.id, 'npc_Rat_King');
  assert.equal(builder.identify('act23side', 1, 'Lin Yühsia'), undefined);
});

test('verified identities collapse both ends of pairs and keep the earliest real exchange', () => {
  const cast = ['npc_Jun', 'a_Jun', 'a_Old', 'a_Young', 'b_Young'].map((id, i) => ({
    id, name: ['Jun', 'Guest', 'Old man', 'Young man', 'Young man'][i], lines: 2, firstLine: 5 - i,
  }));
  const pairs = [
    { a: 'a_Jun', b: 'a_Young', count: 3, firstLine: 4 },
    { a: 'a_Old', b: 'a_Jun', count: 1, firstLine: 3 },
    { a: 'a_Old', b: 'a_Young', count: 2, firstLine: 6 },
    { a: 'a_Jun', b: 'npc_Jun', count: 2, firstLine: 9 },
  ];
  const journey = { chapter: 'a', title: 'Story', category: 'side', firstPart: 7, firstLine: 1, lines: 2 };
  const people: StoryPeople = { cast, pairs,
    journeys: Object.fromEntries(cast.map(p => [p.id, [{ ...journey, firstLine: p.firstLine }]])),
    chapters: Object.fromEntries(cast.map(p => [p.id, ['a']])),
  };
  const stats: StoryStats = { cast, pairs, title: 'Story', url: '', minutes: 1, revision, sections: [
    { index: 7, code: '', title: 'First', path: '', tag: '', minutes: 1, cast, pairs },
  ] };
  const records = [
    { ...entry, peopleId: 'a_Jun', speakerIds: ['a_Jun', 'a_Old'], journeys: [journey] },
    { ...entry, id: 'npc_Al', name: 'Al', peopleId: 'a_Young', speakerIds: ['a_Young', 'b_Young'], journeys: [journey] },
  ];
  mergeStorySpeakers({ ...archive, entries: records }, people, new Map([['a', stats]]));
  assert.deepEqual(people.redirects, { a_Old: 'a_Jun', b_Young: 'a_Young' });
  assert.equal(profileId('constructor', people.redirects), 'constructor');
  assert.equal(people.cast.length, 3);
  assert.ok(isChapterSpeaker(people.cast.find(s => s.id === 'npc_Jun')!));
  const merged = people.cast.find(s => s.id === 'a_Jun')!;
  assert.equal(merged.lines, 4);
  assert.ok(!isChapterSpeaker(merged) && matchesName(merged, 'old man', true));
  assert.deepEqual(people.journeys.a_Jun, [{ ...journey, lines: 4, firstLine: 3 }]);
  assert.deepEqual(people.chapters.a_Jun, ['a']);
  assert.deepEqual(people.pairs.map(({ a, b, count }) => [a, b, count]),
    [['a_Jun', 'a_Young', 5], ['a_Jun', 'npc_Jun', 2]]);
  for (const [a, b] of [['a_Jun', 'a_Young'], ['a_Young', 'a_Jun']]) {
    assert.deepEqual(exchanges(stats, a, b, people.redirects), [{ section: stats.sections[0], line: 4, count: 5 }]);
  }
});

const read = (name: string) => JSON.parse(fs.readFileSync('public/story-reader/' + name + '.json', 'utf8'));
test('compiled archive keeps icon-only records and separates namesakes, non-speakers and playable aliases',
  { skip: !fs.existsSync('public/story-reader/npcs.json') }, async () => {
    const data: NpcArchive = read('npcs');
    assert.ok(isNpcArchive(data));
    const illustrations = await npcArtTable();
    assert.deepEqual(withNpcIllustrations(data, illustrations), data);
    for (const npc of data.entries) {
      assert.deepEqual(illustrations[npc.id], npc.art[0]?.startsWith('/') ? npc.art : undefined);
    }
    const people: StoryPeople = read('people');
    const byId = new Map(people.cast.map(p => [p.id, p]));
    const get = (id: string) => npcById(data, 'npc_' + id)!;
    assert.equal(npcBySpeaker(data, 'npc_Jun'), get('Jun'));
    assert.equal(npcBySpeaker(data, 'npc_Dario'), undefined);
    assert.equal(npcBySpeaker(data, 'npc_Mio'), get('Mio'));
    assert.equal(npcBySpeaker(data, 'npc_Mio_(Ato)'), get('Mio_(Ato)'));
    assert.equal(npcBySpeaker(data, 'npc_Guard'), undefined);
    assert.equal(npcBySpeaker(data, 'npc_Butler'), undefined);
    assert.equal(get('Guard').peopleId, undefined);
    assert.equal(get('Butler').peopleId, undefined);
    assert.deepEqual(get('Guard').journeys.map(j => [j.chapter, j.firstPart, j.firstLine, j.lines]), [
      ['main_1', 15, 29, 19], ['main_9', 20, 154, 16], ['main_13', 1, 20, 221], ['act10mini', 5, 5, 69],
    ]);
    assert.deepEqual(get('Butler').journeys.map(j => j.chapter), ['act5d0', 'act27side', 'story_bison_set_1']);
    assert.equal(npcBySpeaker(data, 'char_458_rfrost'), undefined);
    assert.equal(get('Jun').profile, undefined);
    assert.equal(get('Jun').journeys[0].chapter, 'act49side');
    assert.ok(get('Jun').art.length >= 2);
    assert.ok(get('Mio').journeys.every(j => j.chapter !== 'act44side'));
    assert.deepEqual(get('Mio_(Ato)').journeys.map(j => j.chapter), ['act44side']);
    assert.equal(get('Tulip').profile?.source, 'handbook');
    assert.equal(get('Jesselton_Williams').profile?.source, 'enemy');
    assert.deepEqual(get('Biu').journeys, []);
    const labels = new Set<string>();
    for (const npc of data.entries) {
      for (const id of npc.speakerIds ?? (npc.peopleId ? [npc.peopleId] : [])) {
        assert.ok(!labels.has(id) && !id.startsWith('char_') && byId.has(profileId(id, people.redirects)), id);
        labels.add(id);
        assert.equal(npcBySpeaker(data, id), npc);
      }
      for (const j of npc.journeys) {
        const lines: StoryLine[] = read(j.chapter + '/' + j.firstPart);
        const first = lines[storyRowPosition(lines, j.firstLine)];
        assert.ok(first?.speaker && [npc.name, ...(npc.aliases ?? [])].includes(first.speaker), npc.id + ' ' + j.chapter);
      }
    }
  });
