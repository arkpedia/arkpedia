import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { sceneFrames, sceneImage, parseNativeStory, nativeReaderUrl, nativeScriptUrl, type StoryPeople, type StoryStats, type StoryLine } from '../../lib/story/nativeStory';
import { estimateMinutes, measureEpisode } from '../../lib/story/nativeStoryStats';
import { storyRowPosition } from '../../lib/story/storyRowAddress';
import { nativeChapterRows, type StoryChapters } from '../../lib/story/storyChapters';
import { shippedReaderCatalogue } from '../../lib/story/storyMapData';
import { mergeReaderCatalogue } from '../build/story-reader-catalogue';
import type { StoryLibraryEntry } from '../../lib/story/storyLibrary';
import { namedStoryStats } from '../../lib/story/namedSpeakers';

test('alternating turns stay inside one scene and one branch, ignoring anonymous lines', () => {
  const lines = parseNativeStory([
    '[name="A"] Hello', '[multiline(name="A")] Hello again', '[name="B"] Hi',
    '[Scene]', '[name="A"] New scene', '[name="???"] Secret', '[name="B"] Yes?',
    '[Decision(options="Left;Right", values="1;2")]', '[Predicate(references="1")]',
    '[name="A"] Left', '[Predicate(references="2")]', '[name="B"] Right',
    '[Predicate(references="*")]', '[name="A"] We agree.', '[name="B"] Indeed.',
  ].join('\n'));
  const { cast, pairs } = measureEpisode(lines, name => ({ id:name, name }));
  assert.deepEqual(cast.map(person => [person.name, person.lines]), [['A',5], ['B',4]]);
  assert.deepEqual(pairs, [{ a:'A', b:'B', firstLine:1, count:2 }]);
  assert.equal(lines.filter(line => line.kind === 'choice').length, 3);
  assert.equal(estimateMinutes(1), 1);
  assert.equal(estimateMinutes(441), 3);
  assert.equal(nativeReaderUrl('main_0', 0), '/story/read?chapter=main_0&part=0');
});

test('imported cues span skipped rows without moving scenes, choices, people or the final stop', () => {
  const text = ['[Scene]', '[name="A"]First', '[Decision(options="Yes;No", values="1;2")]',
    '[Predicate(references="*")]', '[Subtitle]', '[name="B"]', '[name="B"]Last', '[Scene]'].join('\n');
  const frames = { 1:{ m:'one.png' }, 4:{ m:'two.png' } };
  const plain = parseNativeStory(text, frames);
  const lines = parseNativeStory(text, frames, {
    0:[{ kind:'music', key:'opening_loop' }], 2:[{ kind:'sound', key:'confirm' }],
    3:[{ kind:'shake', x:4 }], 4:[{ kind:'stopSound', channel:'bgs' }], 6:[{ kind:'pan', zoom:1.1 }],
    7:[{ kind:'fade', opacity:1 }], 8:[{ kind:'stopMusic', fade:1 }],
  });
  assert.deepEqual(lines.map(({ cues: _cues, endCues: _endCues, ...rest }) => rest), plain);
  assert.deepEqual(lines.map(line => line.cues?.map(cue => cue.kind)), [['music'], ['sound'], ['shake', 'stopSound', 'pan']]);
  assert.deepEqual(lines[2].endCues, [{ kind:'fade', opacity:1 }, { kind:'stopMusic', fade:1 }]);
  assert.deepEqual(measureEpisode(lines, name => ({ id:name, name })), measureEpisode(plain, name => ({ id:name, name })));
});

const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const generated = existsSync('public/story-reader/people.json');

test('anonymous roles interrupt exchanges without joining the adjacent named speakers', () => {
  const lines = parseNativeStory('[name="Amiya"]First\n[name="Guard"]Roger!\n[name="Ace"]Last');
  const ids = new Map([['Amiya', 'char_002_amiya'], ['Guard', 'npc_Guard'], ['Ace', 'npc_Ace']]);
  const { cast, pairs } = measureEpisode(lines, name => ({ name, id: ids.get(name)! }));
  const stats = namedStoryStats({ title: 'Chapter', url: '', minutes: 1, revision: '', cast, pairs,
    sections: [{ index: 0, code: '', tag: '', title: '', path: '', minutes: 1, cast, pairs }] });
  for (const group of [stats, stats.sections[0]]) {
    assert.deepEqual(group.cast.map(s => s.name), ['Amiya', 'Ace']);
    assert.deepEqual(group.pairs, []);
  }
});

test('compiled episodes keep role dialogue and artwork without creating profiles', { skip: !generated }, () => {
  const people: StoryPeople = read('public/story-reader/people');
  const lines: StoryLine[] = read('public/story-reader/main_0/0');
  const guard = lines.find(line => line.speaker === 'Guard' && line.text === 'Roger!')!;
  assert.equal(guard.frame?.m, 'char_013_riop.png');
  assert.equal(guard.person, undefined);
  assert.ok(lines.some(line => line.speaker === 'Medic' && !line.person));
  assert.ok(lines.some(line => line.speaker === 'Amiya' && line.person === 'char_002_amiya'));
  for (const id of ['npc_Guard', 'npc_Butler', 'main_0_Medic', 'act11mini_Passerby A']) {
    assert.ok(!people.cast.some(s => s.id === id));
    assert.ok(!people.pairs.some(p => p.a === id || p.b === id));
    assert.equal(people.journeys[id], undefined);
    assert.equal(people.chapters[id], undefined);
  }
  assert.ok(people.chapters.npc_Doctor.includes('act33side'));
  assert.ok(!people.chapters.npc_Doctor.includes('story_breeze_set_2'));
  assert.ok(!people.chapters.char_198_blackd.includes('act33side'));
  assert.ok(!people.chapters.char_501_durin.includes('act20side'));
  assert.ok(people.chapters.char_198_blackd.includes('story_blackd_set_1'));
  assert.ok(people.chapters.char_501_durin.includes('story_durin_set_1'));
  const garcia = people.cast.find(member => member.id === 'act17side_Chief Mate')!;
  assert.equal(garcia.name, 'Garcia');
  assert.ok(garcia.aliases?.includes('Chief Mate'));
});

test('only absent catalogue groups use native order, including repeated names and paired tags', () => {
  const source = [
    { code: 'A-1', title: 'First', tag: 'before' }, { code: 'A-1', title: 'First', tag: 'after' },
    { code: '', title: 'Interlude', tag: '' }, { code: '', title: 'Interlude', tag: '' },
  ];
  const chapters: StoryChapters = { existing: [[5, '', 'Sparse', '']], empty: [] };
  assert.deepEqual(nativeChapterRows(chapters, 'new', source), [
    [0, 'A-1', 'First', 'before'], [1, 'A-1', 'First', 'after'], [2, '', 'Interlude', ''], [3, '', 'Interlude', ''],
  ]);
  assert.equal(nativeChapterRows(chapters, 'existing', source), chapters.existing);
  assert.deepEqual(nativeChapterRows(chapters, 'empty', source), []);
  assert.equal(chapters.new, undefined);
});

test('native titles and sparse bookmark slots survive later external changes without reviving old external entries', () => {
  const entry = (id: string, title = id): StoryLibraryEntry => ({ id, title, category: 'rogue', url: '/' + id });
  const external = { entries: [entry('new'), entry('current'), entry('end')],
    chapters: { new: [[3, '', 'New external', '']], current: [[0, '', 'Replacement', '']] } as StoryChapters };
  const reader = { entries: [entry('removed'), entry('current', 'Native'), entry('native'), entry('end')],
    chapters: { current: [[7, '', 'First', ''], [12, '', 'Second', '']], native: [[9, '', 'Month', '']] } as StoryChapters };
  const merged = mergeReaderCatalogue(external, reader, ['current', 'native']);
  assert.deepEqual(merged.entries.map(e => e.title), ['new', 'Native', 'native', 'end']);
  assert.deepEqual(merged.chapters, { new: external.chapters.new, ...reader.chapters });
  assert.equal(external.chapters.current[0][0], 0);
  assert.throws(() => mergeReaderCatalogue(external, reader, ['missing']), /missing from the reader/);
  assert.throws(() => mergeReaderCatalogue(external, reader, ['end']), /bookmark slots/);
});

test('compiled native groups retain every imported script and exclude the 14-22 opening video', {
  skip: !generated || !existsSync('data/story-reader-library.json'),
}, async () => {
  const { chapters, entries } = await shippedReaderCatalogue();
  const native: StoryChapters = read('data/story-reader-chapters').chapters;
  const original: StoryLibraryEntry[] = read('data/story-reader-library').entries;
  for (const id of read('data/story-reader/index').ids as string[]) {
    const item = original.find(entry => entry.id === id)!;
    assert.deepEqual(entries.find(entry => entry.id === id), item, id);
    assert.deepEqual(chapters[id], native[id], id);
    const compiled: StoryStats = read('public/story-reader/' + id);
    assert.equal(compiled.title, item.title);
    assert.equal(compiled.url, item.url);
    const source = read('data/story-reader/' + id).sections as { path: string }[];
    assert.deepEqual(compiled.sections.map(part => part.path).sort(), source.map(part => part.path).sort(), id);
  }
  const episode: StoryStats = read('public/story-reader/main_14');
  assert.deepEqual(episode.sections.filter(part => part.code === '14-22').map(part => [part.index, part.tag]), [[41, 'after']]);
});

test('Relaunch Anchor keeps its seven Timo slots and maps each native slot to its own sandbox script', {
  skip: !generated || !existsSync('data/story-reader/index.json'),
}, async () => {
  const { entries, chapters } = await shippedReaderCatalogue();
  const anchor = entries.filter(entry => entry.id === 'sandbox_2');
  assert.equal(anchor.length, 1);
  assert.equal(anchor[0].title, 'Relaunch Anchor');
  assert.equal(anchor[0].category, 'sandbox');
  assert.equal(anchor[0].url, 'https://arknights.timo.beer/story.html#sandbox&sandbox_2&0');
  const titles = ['Prologue', 'Ending 1', 'Ending 2', 'Ending 3', 'Ending 4', 'Part 1', 'Part 2'];
  assert.deepEqual(chapters.sandbox_2, titles.map((title, i) => [i, '', title, '']));
  assert.equal(entries.find(entry => entry.id === 'main_16')?.title, 'Chapter 16: Abnormal Spectrum');
  assert.notEqual(read('public/story-reader/main_16').next?.chapter, 'sandbox_2');
  const native = read('data/story-reader/index').ids.includes('sandbox_2');
  assert.equal(existsSync('public/story-reader/sandbox_2.json'), native);
  if (!native) return;
  const chapter: StoryStats = read('public/story-reader/sandbox_2');
  const scripts = ['entry', 'ending_1', 'ending_2', 'ending_3', 'ending_4', 'xb2smy', 'xb2amy'];
  assert.deepEqual(chapter.sections.map(part => [part.index, part.title, part.path]),
    scripts.map((script, i) => [i, titles[i], 'obt/sandboxperm/sandbox_2/sandbox_2_' + script]));
  for (const { index } of chapter.sections) assert.ok(read('public/story-reader/sandbox_2/' + index).length > 0);
  assert.deepEqual(read('public/story-reader/main_17').next, { chapter: 'sandbox_2', part: 0 });
});

test('every native episode shares the chapter dialog index, title, and before/after tag', { skip:!generated }, async () => {
  const { chapters: catalog } = await shippedReaderCatalogue();
  const base: StoryChapters = read('data/story-chapters').chapters;
  const owned = new Set<string>(existsSync('data/story-reader-library.json') ? read('data/story-reader/index').ids : []);
  for (const [id, sections] of Object.entries(base)) if (!owned.has(id)) assert.deepEqual(catalog[id], sections, id);
  const people: StoryPeople = read('public/story-reader/people');
  const ids = new Set(Object.values(people.chapters).flat());
  for (const key of ['main_0','act30side','act11d0']) assert.ok(ids.has(key), key);
  for (const key of ids) {
    const chapter: StoryStats = read('public/story-reader/' + key);
    const rows = catalog[key];
    const indices = new Set();
    for (const part of chapter.sections) {
      assert.deepEqual(rows.find(row => row[0] === part.index), [part.index, part.code, part.title, part.tag], key);
      assert.ok(!indices.has(part.index));
      indices.add(part.index);
      assert.ok(nativeScriptUrl(chapter.revision, part.path));
      const lines: StoryLine[] = read('public/story-reader/' + key + '/' + part.index);
      assert.ok(lines.length > 0 && part.minutes > 0);
      const members = new Set(part.cast.map(member => member.id));
      for (const line of lines) if (line.person) assert.ok(members.has(line.person), line.person);
      for (const pair of part.pairs) assert.ok(members.has(pair.a) && members.has(pair.b));
      for (const member of part.cast) assert.equal(lines[storyRowPosition(lines, member.firstLine)].person, member.id);
      for (const pair of part.pairs) assert.ok([pair.a, pair.b].includes(lines[storyRowPosition(lines, pair.firstLine!)].person!));
    }
    if (['main_0','act30side','act11d0'].includes(key)) assert.equal(indices.size, rows.length);
  }
  const mudrock = people.journeys.char_311_mudrok;
  assert.equal(mudrock.find(item => item.chapter === 'act11d0')?.lines, 224);
  assert.equal(mudrock.find(item => item.chapter === 'story_mudrok_set_1')?.recordTitle, 'In Kazdel');
});

test('still image changes leave script positions intact and resolve in either direction', () => {
  const script = '[Scene]\nFirst\n[Subtitle]\n[name="A"]Second\nThird';
  const plain = parseNativeStory(script);
  const illustrated = parseNativeStory(script, { 0:{ bg:'images/title.png' }, 2:{ m:'hero/hero#1$2.png' } });
  assert.deepEqual(illustrated.map(({ frame: _frame, ...text }) => text), plain);
  const frames = sceneFrames(illustrated);
  assert.equal(frames[2].m, 'hero/hero#1$2.png');
  assert.equal(frames[1], frames[2]);
  assert.equal(frames[0].bg, 'images/title.png');
  const revision = 'a'.repeat(40);
  assert.ok(sceneImage(revision, frames[1].m, true)?.endsWith('characters/hero/hero%231%242.png'));
  assert.equal(sceneImage('main', 'images/title.png'), undefined);
  assert.equal(sceneImage(revision, '../other.png', true), undefined);
  assert.equal(sceneImage(revision, 'https://example.com/image.png'), undefined);
});
