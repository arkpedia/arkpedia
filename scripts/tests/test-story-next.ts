import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { finishedSections } from '../../lib/story/dialogueSearch';
import type { StoryChapters } from '../../lib/story/storyChapters';
import { changeGuideMark, nextBookmark, nextUnread, orderedStories, startGuide, storylines } from '../../lib/story/storyNext';
import { SHELF_DEFAULTS, type ShelfEntry } from '../../lib/story/storyShelf';

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const entries: ShelfEntry[] = read('data/story-reader-library.json').entries;
const { chapters }: { chapters: StoryChapters } = read('data/story-reader-chapters.json');
const plan = startGuide(SHELF_DEFAULTS);

test('all 17 Terminal storylines map to 84 verified reader chapters in the source order', () => {
  assert.equal(storylines.length, 17);
  assert.equal(new Set(storylines.flatMap(line => line.chapters)).size, 84);
  const original = read('data/story-groups.json');
  const content = read('data/stages-content.json');
  for (const [i, line] of storylines.entries()) {
    assert.equal(line.id, original[i].id);
    assert.equal(line.label, original[i].label);
    const selected = orderedStories(entries, [], { ...plan, scope: 'storyline', line: line.id });
    assert.deepEqual(selected.map(entry => entry.id), line.chapters);
    assert.deepEqual(selected.map(entry => entry.title.replace(/^Chapter \d+: /, '').toLowerCase()),
      original[i].contentIds.map((id: string) => content[id].name.replace(/ - Retrospection$/, '').toLowerCase()));
  }
  assert.deepEqual(storylines.find(line => line.id === 'act_3')?.chapters, ['main_15', 'main_16', 'main_17']);
  assert.deepEqual(storylines.find(line => line.id === 'ssLine_5')?.chapters, ['act13d5', 'act9mini', 'act13side', 'act12mini']);
  assert.deepEqual(storylines.find(line => line.id === 'ssLine_8')?.chapters, ['1stact', 'act18d3', 'act17side', 'act34side', 'act39side']);
});

test('all release ties stay stable, with undated entries last and no implicit expansion of a filter', () => {
  const rows = [undefined, '2021-01-01', '2025-02-05', '2021-01-01', undefined]
    .map((releaseDate, i) => ({ ...entries[i], releaseDate }));
  const ids = (order: 'oldest' | 'newest') => orderedStories(rows, rows, { ...plan, order }).map(row => row.id);
  assert.deepEqual(ids('newest'), ['main_2', 'main_1', 'main_3', 'main_0', 'main_4']);
  assert.deepEqual(ids('oldest'), ['main_1', 'main_3', 'main_2', 'main_0', 'main_4']);
  const filtered = startGuide({ ...SHELF_DEFAULTS, q: '0-1', sort: 'newest' });
  assert.equal(filtered.scope, 'matches');
  assert.deepEqual(orderedStories(rows, [], filtered), []);
  assert.deepEqual(orderedStories(rows, [rows[3], rows[1]], filtered), [rows[1], rows[3]]);
  assert.deepEqual(orderedStories(rows, rows, { ...plan, scope: 'side' }), []);
});

test('the guide visits each available script, opening, collaboration and film exactly once', () => {
  const counts = { text: 0, opening: 0, collaboration: 0, film: 0 };
  for (const entry of entries) {
    const read: number[] = [];
    const seen = new Set<string>();
    for (;;) {
      const next = nextUnread([entry], chapters, { [entry.id]: read }, []);
      if (!next) break;
      assert(!seen.has(next.key));
      seen.add(next.key);
      assert(chapters[entry.id].some(([part]) => part === next.part));
      if (next.external) {
        assert.equal(new URL(next.external).origin, 'https://arknights.timo.beer');
        assert(!next.external.includes('story.html'));
        if (entry.id === 'limbus_pilgrimage') {
          assert.match(next.external, /\/side\/pilgrimage-of-compassion\/8-5-/);
          counts.collaboration++;
        } else {
          assert(next.teaser);
          assert.equal(next.tag, 'intro');
          counts.opening++;
        }
      } else if (next.film) {
        assert.equal(next.key, 'main_14/39');
        counts.film++;
      } else counts.text++;
      read.push(next.part);
    }
  }
  assert.deepEqual(counts, { text: 2922, opening: 20, collaboration: 19, film: 1 });
});

test('skip never changes progress, legacy IDs are equivalent, and prose never becomes a stage code', () => {
  const group = entries.filter(entry => entry.id === 'rogue_1');
  const progress = { rogue_1: [5] };
  const next = nextUnread(group, chapters, progress, [])!;
  assert.equal(next.part, 1);
  assert.deepEqual(nextBookmark(next, [['rogue_1', 5, 4], ['rogue_1', 6, 2]]), ['rogue_1', 6, 2]);
  assert.equal(nextUnread(group, chapters, progress, [next.key])?.part, 2);
  assert.equal(nextUnread(group, chapters, { rogue_1: [5, 6, 7, 8, 9] }, []), undefined);
  assert.deepEqual(finishedSections(group, chapters, { rogue_1: [0, 5] }).map(row => row.part), [0]);
  assert.deepEqual(progress, { rogue_1: [5] });
  const secret: StoryChapters = { rogue_1: [[41, 'Revelation', 'The hidden ending', '']] };
  assert.equal(nextUnread(group, secret, {}, [])?.code, undefined);
  assert.equal(nextUnread(group, secret, {}, [])?.number, 1);
  assert.equal(nextUnread(group, secret, {}, [])?.part, 41);
  const manga = { ...group[0], category: 'manga' as const, id: 'manga-rhine', mangaChapters: 3 };
  assert.equal(nextUnread([manga], {}, { 'manga-rhine': [1] }, ['manga-rhine/2'])?.part, 3);
});

test('only an explicit mark changes progress and undo refuses an intervening change to that chapter', () => {
  const original = { main_0: [0], rogue_1: [5] };
  assert.equal(changeGuideMark(original, { id: 'rogue_1', part: 0 }), undefined);
  const result = changeGuideMark(original, { id: 'main_0', part: 2 })!;
  assert.deepEqual(result.progress.main_0, [0, 2]);
  assert.deepEqual(original.main_0, [0]);
  assert.equal(changeGuideMark({ ...result.progress, main_0: [0, 1, 2] }, result.undo!), undefined);
  const other = { ...result.progress, main_3: [7] };
  assert.deepEqual(changeGuideMark(other, result.undo!)?.progress, { ...original, main_3: [7] });
});
