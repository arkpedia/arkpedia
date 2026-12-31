import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryLine, StoryPeople } from '../../lib/story/nativeStory';
import { storyNameIndex } from '../build/build-story-names';

const line = (person: string, speaker: string): StoryLine => ({ person, speaker, text: 'Hi', kind: 'dialogue' });

test('printed names retain first reader order and separate labels within one chapter after a merge', () => {
  const index = storyNameIndex();
  index.record('chapter', 6, [
    { text: 'Meanwhile', kind: 'narration' }, line('alias', 'Enya'), line('operator', 'Pramanix'), line('operator', 'Enya'),
  ]);
  index.record('chapter', 1, [line('operator', 'Enya'), line('local', 'Enya')]);
  index.record('record', 0, [line('alias', 'Enya')]);
  const chapter = { chapter: 'chapter', lines: 4, firstPart: 6, firstLine: 1, title: 'Chapter', category: 'side' };
  const people: StoryPeople = {
    redirects: { alias: 'operator' },
    cast: [
      { id: 'operator', name: 'Pramanix', lines: 5, aliases: ['Enya', 'Enya SilverAsh'], firstLine: 1 },
      { id: 'local', name: 'Enya', lines: 1, firstLine: 1 },
    ],
    journeys: {
      operator: [chapter, { ...chapter, chapter: 'record', category: 'record', lines: 1, firstPart: 0, firstLine: 0 }],
      local: [{ ...chapter, lines: 1, firstPart: 1 }],
    },
    chapters: { operator: ['chapter', 'record'], local: ['chapter'] }, pairs: [],
  };
  index.finish(people);
  assert.deepEqual(people.cast[0].names, [
    { name: 'Enya', uses: [[0, 3, 6, 1], [1, 1, 0, 0]] },
    { name: 'Pramanix', uses: [[0, 1, 6, 2]] },
  ]);
  assert.equal(people.cast[1].names, undefined);
  assert.deepEqual(people.cast[0].aliases, ['Enya', 'Enya SilverAsh']);
  chapter.lines++;
  assert.throws(() => index.finish(people), /Dialogue mismatch/);
});

test('catalogue-only names warrant a tab but never receive a dialogue appearance', () => {
  const index = storyNameIndex();
  index.record('chapter', 0, [line('npc', 'Gertrude'), line('operator', 'Specter')]);
  const chapter = { chapter: 'chapter', lines: 1, firstPart: 0, firstLine: 0, title: 'Chapter', category: 'side' };
  const people: StoryPeople = {
    cast: [
      { id: 'npc', name: 'Gertrude Strollo', lines: 1, firstLine: 0 },
      { id: 'operator', name: 'Specter', aliases: ['Laurentina'], lines: 1, firstLine: 1 },
    ],
    journeys: { npc: [chapter], operator: [{ ...chapter, firstLine: 1 }] },
    chapters: { npc: ['chapter'], operator: ['chapter'] }, pairs: [],
  };
  index.finish(people);
  assert.deepEqual(people.cast[0].names, [{ name: 'Gertrude', uses: [[0, 1, 0, 0]] }]);
  assert.deepEqual(people.cast[1].names, [{ name: 'Specter', uses: [[0, 1, 0, 1]] }]);
});
