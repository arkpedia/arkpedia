import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { castPortraits, profileId } from '../../lib/story/storyConnections';
import type { StoryLine, StoryPeople, StoryStats } from '../../lib/story/nativeStory';
import { storyPortraitIndex } from '../build/build-story-portraits';

test('the compact cast groups verified identities before ranking and leaves spoken labels intact', () => {
  const cast = ['Soldier', 'Officer', 'Commander', 'Scout', 'Doctor', 'Medic', 'Young officer'].map((name, i) => ({
    id: name, name, icon: '/' + name, lines: 12 - i, firstLine: i,
  }));
  const original = structuredClone(cast);
  const strip = castPortraits(cast, { 'Young officer': 'Officer' });
  assert.deepEqual(strip.map(s => s.name), ['Officer', 'Soldier', 'Commander', 'Scout', 'Doctor']);
  assert.equal(strip[0].lines, 17);
  assert.deepEqual(cast, original);
  // Same artwork is not proof of identity. Keep the leading role and its
  // own count, then fill the fifth slot with the next distinct picture.
  cast[0].icon = cast[1].icon;
  const shared = castPortraits(cast);
  assert.equal(shared[0].lines, 12);
  assert.equal(shared[4].name, 'Medic');
});

test('direct, repeated NPC artwork yields a scoped thumbnail and full art without linking homonyms', () => {
  const picture = 'avg_npc_21_1/avg_npc_21_1#1$1.png';
  const source = { artRevision: 'r', files: { avg_npc_21_1: picture } };
  const index = storyPortraitIndex(source, 'r');
  assert.throws(() => storyPortraitIndex(source, 'stale'));
  const labels = ['local', 'single', 'mixed', 'inherited', 'other', 'char_7', 'known'];
  const cast = labels.map(id => ({ id, name: 'Officer', lines: 3, firstLine: 0, icon: id === 'known' ? '/existing' : undefined }));
  const journeys = Object.fromEntries(labels.map(id => [id, [
    { title: 'Journey', chapter: 'ch', category: 'side', firstPart: 0, firstLine: 0, lines: 3 },
  ]]));
  const people: StoryPeople = { cast, pairs: [], journeys, chapters: {} };
  const line = (person: string, m = picture): StoryLine => ({
    person, speaker: 'Officer', text: 'Hi', kind: 'dialogue', frame: { m, focus: 'm' },
  });
  index.record([
    line('local'), line('local'), line('local'), line('single'),
    line('mixed'), line('mixed'), line('mixed'), line('mixed', 'avg_npc_22.png'),
    ...Array.from({ length: 3 }, () => ({ ...line('inherited'), frame: undefined })),
    ...Array.from({ length: 3 }, () => line('other', picture.replace('#1', '#2'))),
    ...Array.from({ length: 3 }, () => line('char_7')),
    ...Array.from({ length: 3 }, () => line('known')),
  ]);
  index.finish(people, []);
  assert.equal(cast[0].icon, '/local-story-portraits-v25/avg_npc_21_1.webp');
  assert.equal(people.portraitArt?.[cast[0].icon!], picture);
  assert.deepEqual(cast.slice(1).filter(s => s.icon).map(s => s.icon), ['/existing']);
  assert.equal(people.redirects, undefined);
});

const root = 'public/story-reader/';
test('every episode has unique portrait links, scoped redirects, and a direct full-art source for new icons',
  { skip: !fs.existsSync(root + 'people.json') }, () => {
    const people: StoryPeople = JSON.parse(fs.readFileSync(root + 'people.json', 'utf8'));
    const art = people.portraitArt ?? {};
    const matched = new Set<string>();
    for (const id of new Set(Object.values(people.chapters).flat())) {
      const chapter: StoryStats = JSON.parse(fs.readFileSync(root + id + '.json', 'utf8'));
      for (const { index, cast } of chapter.sections) {
        const strip = castPortraits(cast, chapter.redirects);
        assert.equal(strip.length, new Set(strip.map(s => profileId(s.id, people.redirects))).size);
        assert.equal(strip.length, new Set(strip.map(s => s.icon)).size);
        if (!cast.some(s => s.icon && art[s.icon])) continue;
        const lines: StoryLine[] = JSON.parse(fs.readFileSync(root + id + '/' + index + '.json', 'utf8'));
        for (const { frame, person } of lines) {
          if (!frame || !person) continue;
          const visible = [frame.l, frame.m, frame.r].filter(Boolean);
          const picture = frame.focus ? frame[frame.focus] : visible.length === 1 ? visible[0] : undefined;
          const icon = cast.find(s => s.id === person)?.icon;
          if (picture && icon && art[icon] === picture) matched.add(person);
        }
      }
    }
    for (const { id, icon } of people.cast) if (icon && art[icon]) {
      assert.ok(matched.has(id), id);
      assert.ok(fs.existsSync('public' + icon), icon);
    }
  });
