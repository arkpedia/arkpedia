import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { sceneImage, type StoryFrame, type StoryLine, type StoryPeople } from '../../lib/story/nativeStory';
import { storyRowPosition } from '../../lib/story/storyRowAddress';
import type { NpcArchive } from '../../lib/story/npcArchive';
import { appearanceLookup, sharedAppearances } from '../../lib/story/sharedAppearances';
import data from '../../lib/story/sharedAppearanceData.json';
import { visibleStoryIndices } from '../../lib/story/storyChoices';
import { profileId } from '../../lib/story/storyConnections';
import { STORY_REVISION } from '../../lib/story/storyRelease';
import { actor } from '../build/build-npc-archive';
import { buildSharedAppearances, sharedAppearanceIndex } from '../build/build-shared-appearances';

const first = 'avg_npc_001_1/avg_npc_001_1#1$1.png';
const smile = 'avg_npc_001_1/avg_npc_001_1#2$1.png';
const second = 'avg_npc_001_2/avg_npc_001_2#1$1.png';
const archive: NpcArchive = { revision: 'a'.repeat(40), artRevision: 'b'.repeat(40), entries: [] };
function sample(ids: string[]): StoryPeople {
  const cast = ids.map(id => ({ id, name: id, lines: 2, firstLine: 0 }));
  const chapters = Object.fromEntries(ids.map(id => [id, ['a', 'b']]));
  const journeys = Object.fromEntries(ids.map(id => [id, chapters[id].map(chapter =>
    ({ chapter, category: 'side', title: chapter.toUpperCase(), lines: 1, firstPart: 0, firstLine: 0 }))]));
  return { cast, chapters, journeys, pairs: [] };
}
function line(person: string, file = first, frame: StoryFrame = { m: file, focus: 'm' }): StoryLine {
  return { person, speaker: person, kind: 'dialogue', frame, text: 'Hi' };
}

test('combine expressions and existing redirects only, preserve different outfits and separate evidence', () => {
  const people = sample(['one', 'two', 'three']);
  people.redirects = { alias: 'two' };
  const saved = structuredClone(people);
  const index = sharedAppearanceIndex(people, archive);
  index.record('a', [[7, [line('one'), line('one'), line('alias'), line('two', smile)]]]);
  index.record('b', [[4, [line('two', second), line('two', second), line('three', second), line('three', second)]]]);
  const snapshot = index.finish();
  const lookup = appearanceLookup(people, snapshot);
  assert.deepEqual(people, saved);
  assert.deepEqual(lookup.get('one')!.flatMap(g => g.others.map(u => u.speaker.id)), ['two']);
  assert.deepEqual(lookup.get('two')!.map(({ self }) => [self.title, self.part, self.line]), [['A', 7, 3], ['B', 4, 0]]);
  assert.deepEqual(lookup.get('three')!.flatMap(g => g.others.map(u => u.speaker.id)), ['two']);
  assert.equal(lookup.has('alias'), false);
  people.cast.reverse();
  assert.equal(appearanceLookup(people, snapshot).size, 0);
});

test('exclude bystanders, inherited art, voices, empty sprites, spoilers, one-off and conflicting focus', () => {
  const people = sample(['a', 'b', 'c', 'd', 'e', 'f', 'Voice', '???', 'x', 'y', 'z', 'secret']);
  people.cast[0].icon = people.cast[2].icon = '/portrait';
  people.portraitArt = { '/portrait': first };
  const index = sharedAppearanceIndex(people, { ...archive, entries: [{
    id: 'npc_secret', name: 'secret', peopleId: 'secret', icon: '/portrait', art: [first], artSpoiler: true, journeys: [], lines: 0,
  }] });
  index.record('a', [[0, [
    line('a', first, { m: first }), line('b'), line('b', smile), { ...line('c'), frame: undefined },
    line('d', first, { l: first, r: second }), line('d', first, { l: first, r: second }),
    line('e'), line('f'), line('f'), line('f', second), line('f', second),
    line('Voice'), line('Voice'), line('???'), line('???'), line('secret'), line('secret'),
    line('x', 'char_empty.png'), line('x', 'char_empty.png'), line('y', 'char_empty.png'), line('y', 'char_empty.png'),
    line('z', first, { l: first, r: second, focus: 'r' }), line('z', first, { l: first, r: second, focus: 'r' }),
  ]]]);
  assert.deepEqual([...appearanceLookup(people, index.finish()).keys()], ['a', 'b']);
});

test('the compact index is pinned, each source is a valid sprite, each group contains unique profiles', () => {
  assert.equal(data.revision, STORY_REVISION);
  const profiles = new Set<number>();
  for (const [file, rows] of Object.entries(data.groups)) {
    assert.ok(sceneImage(data.artRevision, file, true));
    assert.ok(rows.length > 1);
    assert.equal(new Set(rows.map(row => row[0])).size, rows.length);
    for (const row of rows) {
      assert.equal(row.length, 4);
      assert.ok(row.every(n => Number.isSafeInteger(n) && n >= 0));
      profiles.add(row[0]);
    }
  }
  assert.equal(Object.keys(data.groups).length, 404);
  assert.equal(profiles.size, 2680);
});

// Set STORY_READER_DIR to the pinned image checkout's story-reader directory for a full replay.
const dir = process.env.STORY_READER_DIR;
test('reproduce the entire pinned index and verify every linked scene against its named actor', { skip: !dir }, () => {
  assert.ok(dir);
  assert.deepEqual(buildSharedAppearances(dir), data);
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));
  const people: StoryPeople = read('people');
  const beagle = sharedAppearances(people, 'char_122_beagle');
  assert.equal(beagle.length, 1);
  assert.match(beagle[0].art, /^avg_npc_2321_1\//);
  assert.deepEqual([beagle[0].self.chapter, beagle[0].self.part, beagle[0].self.line], ['act21mini', 5, 8]);
  assert.deepEqual(beagle[0].others.map(u => u.speaker.id).sort(),
    ['Alva', 'Barrero', 'Gillian', 'Sierra', 'Yana'].map(name => 'act21mini_' + name));
  assert.deepEqual(sharedAppearances(people, 'char_4013_kjera').map(g => g.others.map(u => u.speaker.id)),
    [['story_slchan_set_1_Passerby'], ['act46side_Passing Girl']]);
  assert.deepEqual(sharedAppearances(people, 'char_124_kroos'), []);
  for (const person of people.cast) {
    for (const { art, self } of sharedAppearances(people, person.id)) {
      const lines: StoryLine[] = read(self.chapter + '/' + self.part);
      const position = storyRowPosition(lines, self.line);
      const { frame, person: source } = lines[position];
      assert.ok(source && frame);
      assert.equal(profileId(source, people.redirects), person.id);
      assert.equal(actor(frame)?.split(/[/$#.]/)[0], art.split(/[/$#.]/)[0]);
      assert.ok(visibleStoryIndices(lines, {}).includes(position));
    }
  }
});
