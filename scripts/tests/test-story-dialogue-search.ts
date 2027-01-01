import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  dialogueRows, finishedSections, SEARCH_BATCH, searchDialogueBatch, type DialogueResult, type DialogueSection,
} from '../../lib/story/dialogueSearch';
import { dialogueSource } from '../../lib/story/dialogueSearchSource';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { DOCTOR_NAME_KEY } from '../../lib/story/storyDoctorStorage';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import type { ShelfEntry } from '../../lib/story/storyShelf';

const entry: ShelfEntry = { id: 'main_0', name: 'Opening', title: 'Opening', url: '', category: 'main' };
const section = (part: number, id = 'main_0'): DialogueSection => ({
  ...entry, key: id + '/' + part, id, part, section: [part, '', '', ''],
});
const revision = 'a'.repeat(40);
const lines = parseNativeStory([
  '[name="Młynar"]The year 1097.',
  '[Decision(options="East;West",values="1;2")]',
  '[Predicate(references="1")]',
  '[name="Guide"]Eastern route.',
  '[Predicate(references="2")]',
  '[name="Guide"]Western route.',
  '[Predicate]',
  'The paths converge.',
].join('\n'));

test('completed targets require both a canonical slot and a read mark, independent of resume or list status', () => {
  const entries: ShelfEntry[] = [entry, { ...entry, id: 'manga-rhine', category: 'manga' },
    { ...entry, id: 'bad/id' }, { ...entry, id: 'unknown', state: 'read' }];
  const plan = finishedSections(entries, {
    main_0: [[0, '', 'Opening', 'intro'], [4, '0-1', 'Stage', 'before'], [8, '0-1', 'Stage', 'after']],
    'bad/id': [[0, '', '', '']], 'manga-rhine': [[1, '', '', '']], removed: [[0, '', '', '']],
  }, { main_0: [8, 2, 4, 4], 'bad/id': [0], 'manga-rhine': [1], removed: [0], unknown: [0] });
  assert.deepEqual(plan.map(row => row.key), ['main_0/4', 'main_0/8']);
  assert.deepEqual(finishedSections([entry], { main_0: [[0, '', '', '']] }, {}), []);
});

test('search excludes unselected and unanswered alternatives while preserving the actual row address', () => {
  const source = structuredClone(lines);
  source[5].rowId = 231;
  const rows = dialogueRows(source, { 1: 1 });
  assert.deepEqual(rows.map(row => row.text), ['The year 1097.', 'West', 'Western route.', 'The paths converge.']);
  assert.deepEqual(rows.map(row => row.line), [0, 1, 231, 6]);
  assert.equal(rows[2].index, 5);
  assert.deepEqual(dialogueRows(source, {}).map(row => row.index), [0, 6]);
});

test('text and speaker matching supports accents, literal numbers, and punctuation without sending queries to the loader', async () => {
  for (const [query, expected] of [['mlynar', [0]], ['１０９７', [0]], ['east', []], ['west', [1, 5]], ['.', [0, 5, 6]]] as const) {
    const results: DialogueResult[] = [];
    await searchDialogueBatch([section(0)], query, new AbortController().signal, async (...args) => {
      assert.deepEqual(args, [section(0)]);
      return { revision, lines, path: 'sample', answers: { 1: 1 } };
    }, (_, result) => results.push(result));
    assert.ok(results[0].status === 'searched');
    assert.deepEqual(results[0].matches.map(row => row.line), expected);
  }
});

test('work is bounded, missing and failed scripts are distinct, and cancellation discards late responses', async () => {
  const targets = Array.from({ length: 100 }, (_, i) => section(i));
  const states: string[] = [];
  let active = 0, peak = 0, calls = 0;
  async function load({ part }: DialogueSection) {
    calls++;
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (part === 0) return null;
    if (part === 1) throw Error('offline');
    return { revision, lines, path: 'sample', answers: {} };
  }
  const report = (_: string, result: DialogueResult) => { states.push(result.status); };
  const controller = new AbortController();
  await searchDialogueBatch(targets, ' ', controller.signal, load, report);
  assert.equal(calls, 0);
  await searchDialogueBatch(targets, 'west', controller.signal, load, report);
  assert.equal(peak, 2);
  assert.equal(calls, SEARCH_BATCH);
  assert.equal(states.filter(status => status === 'unavailable').length, 1);
  assert.equal(states.filter(status => status === 'failed').length, 1);
  assert.equal(states.filter(status => status === 'searched').length, SEARCH_BATCH - 2);
  const running = searchDialogueBatch(targets, 'west', controller.signal, load, report);
  controller.abort();
  await running;
  assert.equal(calls, SEARCH_BATCH + 2);
  assert.equal(states.length, SEARCH_BATCH);
});

test('the pinned reader search restores dialogue, honors the Doctor name and ignores obsolete branch answers', {
  skip: !process.env.STORY_READER_FIXTURE_DIR,
}, async () => {
  const root = process.env.STORY_READER_FIXTURE_DIR!;
  const storage = new Map([[DOCTOR_NAME_KEY, 'Ren']]);
  const previous = ['window', 'localStorage', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const localStorage = { getItem: (key: string) => storage.get(key) ?? null };
  const files: string[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    const match = /\/story-reader\/([\w-]+(?:\/\d+)?\.json)$/.exec(url);
    assert.ok(match);
    assert.equal(init.referrerPolicy, 'no-referrer');
    files.push(match[1]);
    return new Response(readFileSync(join(root, match[1])));
  };
  try {
    for (const [key, value] of Object.entries({ window: { localStorage }, localStorage, fetch })) {
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
    const source = dialogueSource(new AbortController().signal);
    const opening = await source(section(0));
    assert.ok(opening);
    assert.ok(!dialogueRows(opening.lines, opening.answers).some(row => row.line === 74));
    for (const expected of [false, true]) {
      storage.set(STORY_REPLIES_KEY, JSON.stringify([{ id: entry.id, part: 0,
        revision: expected ? opening.revision : revision, answers: { 68: 1 } }]));
      const current = await source(section(0));
      assert.ok(current);
      const match = dialogueRows(current.lines, current.answers).find(row => row.line === 74);
      assert.equal(!!match, expected);
      if (match) assert.match(match.text, /Ren,/);
    }
    assert.equal(files.filter(file => file === 'main_0.json').length, 1);
    const restored = await source(section(0, 'story_weedy_set_1'));
    assert.ok(restored);
    const turn = dialogueRows(restored.lines, restored.answers).find(row => row.line === 231);
    assert.equal(turn?.speaker, 'Closure');
    assert.equal(turn?.index, 37);
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
