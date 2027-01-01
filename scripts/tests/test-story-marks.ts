import assert from 'node:assert/strict';
import test from 'node:test';
import { collectCloudData } from '../../lib/cloud-account/data';
import { parseStoryMarks, saveStoryMark, STORY_MARKS_KEY } from '../../lib/story/storyMarks';
import { exportStoryFile } from '../../lib/story/storyProgress';
import { readingStats, SHELF_DEFAULTS, storyShelf, type ShelfEntry } from '../../lib/story/storyShelf';

const entries: ShelfEntry[] = [
  { id: 'main_0', title: 'Dawn', name: 'Dawn', category: 'main', url: '', state: 'read', mark: { later: true, stars: 4 } },
  { id: 'main_1', title: 'Dusk', name: 'Dusk', category: 'main', url: '', state: 'partial', mark: { later: false, stars: 1 } },
  { id: 'side', title: 'Day', name: 'Day', category: 'side', url: '', state: 'unread', mark: { later: true, stars: 0 } },
  { id: 'book', title: 'Book', name: 'Book', category: 'manga', url: '', state: 'partial' },
  { id: 'link', title: 'Link', name: 'Link', category: 'extra', url: '' },
];

test('read later and ratings are independent of read state, search, category and release order', () => {
  const ids = (status: string, q = '', category = '') =>
    storyShelf(entries, { ...SHELF_DEFAULTS, status, q, category, sort: 'title' }, 'en').matches.map(entry => entry.id);
  assert.deepEqual(ids('later'), ['main_0', 'side']);
  assert.deepEqual(ids('later', 'day'), ['side']);
  assert.deepEqual(ids('later', '', 'main'), ['main_0']);
  assert.deepEqual(ids('rated'), ['main_0', 'main_1']);
  assert.deepEqual(ids('hide-unread'), ['book', 'main_0', 'main_1', 'link']);
  assert.deepEqual(ids('hide-read'), ['book', 'side', 'main_1', 'link']);
  assert.deepEqual(ids('unread'), ['side']);
  assert.deepEqual(ids('partial'), ['book', 'main_1']);
});

test('stats count each tracked title once, including manga and started titles, excluding untracked links', () => {
  assert.deepEqual(readingStats(entries), {
    groups: [
      ['main', { read: 1, partial: 1, unread: 0 }],
      ['side', { read: 0, partial: 0, unread: 1 }],
      ['manga', { read: 0, partial: 1, unread: 0 }],
    ],
    total: { read: 1, partial: 2, unread: 1 },
  });
  assert.deepEqual(readingStats([entries[4]]).groups, []);
});

test('invalid IDs, impossible ratings and unexpected payloads cannot enter the local list', () => {
  assert.deepEqual(parseStoryMarks(null), {});
  for (const raw of ['', '[]', 'null', '5', '{"id":null}', '{"id":{"later":1,"stars":1}}',
    '{"__proto__":{"later":true,"stars":2}}', '{"manga-title":{"later":true,"stars":1}}',
    '{"id":{"later":true,"stars":1,"text":"passage"}}', ' '.repeat(300000)]) {
    assert.equal(parseStoryMarks(raw), null);
  }
  for (const stars of [-1, 0.5, 6, '5', null]) {
    assert.equal(parseStoryMarks(JSON.stringify({ id: { later: true, stars } })), null);
  }
});

test('one choice merges with the latest local state, stays private and never overwrites unreadable data', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: Object.assign(new EventTarget(), { localStorage }) });
  const read = () => parseStoryMarks(localStorage.getItem(STORY_MARKS_KEY));
  try {
    assert.equal(saveStoryMark('private_chapter', { later: true }), true);
    assert.deepEqual(read(), { private_chapter: { later: true, stars: 0 } });
    localStorage.setItem(STORY_MARKS_KEY, JSON.stringify({ ...read(), side: { later: false, stars: 4 } }));
    assert.equal(saveStoryMark('private_chapter', { stars: 5 }), true);
    assert.deepEqual(read(), { private_chapter: { later: true, stars: 5 }, side: { later: false, stars: 4 } });
    assert.deepEqual([...values.keys()], [STORY_MARKS_KEY]);
    assert.ok(!exportStoryFile(localStorage).includes('private_chapter'));
    assert.ok(!JSON.stringify(collectCloudData(localStorage, true, true)).includes('private_chapter'));
    assert.equal(saveStoryMark('private_chapter', { later: false }), true);
    assert.equal(read()?.private_chapter.stars, 5);
    assert.equal(saveStoryMark('private_chapter', { stars: 0 }), true);
    assert.deepEqual(read(), { side: { later: false, stars: 4 } });
    assert.equal(saveStoryMark('side', { stars: 12 }), false);
    assert.equal(saveStoryMark('__proto__', { later: true }), false);
    values.set(STORY_MARKS_KEY, 'broken');
    assert.equal(saveStoryMark('side', { later: true }), false);
    assert.equal(values.get(STORY_MARKS_KEY), 'broken');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
