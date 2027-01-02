import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { distinctStoryParts } from '../../lib/story/storyAliases';
import type { StoryChapters } from '../../lib/story/storyChapters';
import { readingDays, readingMinutes, readingWords, sectionWords } from '../../lib/story/storyReadingStats';
import type { ShelfEntry } from '../../lib/story/storyShelf';
import { estimateMinutes, storyWords } from '../../lib/story/storyWordCount.mjs';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const entries: ShelfEntry[] = read('data/story-reader-library.json').entries;
const { chapters }: { chapters: StoryChapters } = read('data/story-reader-chapters.json');

test('the compiler counts English text, punctuation and reply labels once', () => {
  assert.equal(storyWords([
    { text: "Amiya’s well-timed 14-22 reply. Don't rush!" },
    { kind: 'choice', text: 'Choice: Wait longer.' },
    { kind: 'choice', text: 'Wait longer.' },
    { text: '…' },
  ]), 8);
  assert.equal(estimateMinutes(0), 1);
  assert.equal(estimateMinutes(220), 1);
  assert.equal(estimateMinutes(221), 2);
});

test('the package and both supplements cover each distinct English section exactly once', () => {
  const stats = readingWords(entries, chapters, {});
  const visible = entries.flatMap(({ id }) => distinctStoryParts(id, chapters[id]).map(([part]) => sectionWords(id, part)));
  assert.equal(visible.filter(Boolean).length, 2922);
  assert.equal(visible.filter(value => value === undefined).length, 20);
  assert.deepEqual(stats.total, { words: 5156059, read: 0 });
  assert.deepEqual(stats.groups.map(([category, row]) => [category, row.words]), [
    ['main', 808752], ['side', 2331386], ['mini', 493982], ['rogue', 138935],
    ['sandbox', 7675], ['extra', 19893], ['record', 1119951], ['module', 235485],
  ]);
  assert.deepEqual(stats.longest.map(row => [row.entry.id, row.words]), [
    ['main_14', 101566], ['act29side', 100682], ['main_17', 90408], ['act21side', 83720], ['act25side', 83157],
  ]);
  // Extensions share the existing chapter. Both repaired episodes
  // include the turns missing from the old package.
  assert.equal(sectionWords('main_9', 0), 1466);
  assert.equal(sectionWords('main_9', 1), 1093);
  assert.equal(sectionWords('act15mini', 0), 3888);
  assert.equal(sectionWords('story_weedy_set_1', 0), 2527);
  assert.equal(sectionWords('sandbox_2', 0), 505);
});

test('a local reader cannot display totals from the published English package', () => {
  const check = "const stats = require('./lib/story/storyReadingStats');" +
    "require('node:assert/strict').equal(stats.sectionWords('main_0', 0), undefined);";
  execFileSync(process.execPath, ['--import', 'tsx', '-e', check], {
    env: { ...process.env, NEXT_PUBLIC_LOCAL_TERRA_ART: '1' },
  });
});

test('counts come only from completed visible sections, respecting sparse, duplicate and non-text addresses', () => {
  const marks = { main_0: [0, 9999], rogue_1: [0, 5], main_14: [39], limbus_pilgrimage: [0], orphan: [0] };
  const stats = readingWords(entries, chapters, marks);
  assert.equal(stats.total.read, 796 + 95);
  assert.equal(readingWords(entries, chapters, { rogue_1: [5] }).total.read, 95);
  assert.equal(readingWords(entries, { main_14: chapters.main_14.filter(([i]) => i === 41) }, marks).total.words, 6136);
  assert.equal(readingWords(entries, {}, marks).groups.length, 0);
  assert.equal(sectionWords('main_14', 39), undefined);
  assert.equal(sectionWords('limbus_pilgrimage', 0), undefined);
  assert.equal(sectionWords('constructor', 0), undefined);
  const all = Object.fromEntries(Object.entries(chapters).map(([id, rows]) => [id, rows.map(([part]) => part)]));
  assert.equal(readingWords(entries, chapters, all).total.read, stats.total.words);
});

test('time rounds once, handles completion and cannot display a non-finite estimate', () => {
  assert.equal(readingMinutes(5156059, 220), 23437);
  assert.equal(readingDays(readingMinutes(5156059, 220), 20), 1172);
  assert.equal(readingDays(readingMinutes(5155168, 300), 30), 573);
  assert.equal(readingDays(readingMinutes(0, 220), 20), 0);
  for (const value of [0, -1, 0.5, NaN, Infinity]) {
    assert.equal(readingMinutes(100, value), undefined);
    assert.equal(readingDays(100, value), undefined);
  }
  assert.equal(readingDays(1440, 1440), 1);
  assert.equal(readingDays(100, 1441), undefined);
});

const fixture = process.env.STORY_READER_FIXTURE_DIR;
if (fixture) test('the frozen English reader reproduces the generated package index including restored lines', () => {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/build/build-story-words.ts', fixture, '--check']);
});
