import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { sceneFrames, sceneImage, parseNativeStory, nativeReaderUrl, nativeScriptUrl, type StoryPeople, type StoryStats, type StoryLine } from '../../lib/story/nativeStory';
import { estimateMinutes, measureEpisode } from '../../lib/story/nativeStoryStats';
import { nativeChapterRows, type StoryChapters } from '../../lib/story/storyChapters';
import { shippedStoryChapters } from '../../lib/story/storyMapData';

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

test('every native episode shares the chapter dialog index, title, and before/after tag', { skip:!generated }, async () => {
  const { chapters: catalog } = await shippedStoryChapters();
  const base: StoryChapters = read('data/story-chapters').chapters;
  for (const [id, sections] of Object.entries(base)) assert.deepEqual(catalog[id], sections, id);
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
      for (const member of part.cast) assert.equal(lines[member.firstLine].person, member.id);
      for (const pair of part.pairs) assert.ok([pair.a, pair.b].includes(lines[pair.firstLine!].person!));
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
