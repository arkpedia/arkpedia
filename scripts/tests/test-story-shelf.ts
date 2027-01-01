import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storyShelf, SHELF_DEFAULTS, type ShelfEntry, type ShelfFilters } from '../../lib/story/storyShelf';

const stories: ShelfEntry[] = [
  { id: 'manga', title: 'Book', name: 'Book', url: '', category: 'manga', state: 'partial' },
  { id: 'main', title: 'Chapter 01: Dawn', name: 'Chapter 01: Dawn', prefix: 'Chapter 01: ', url: '', category: 'main', state: 'read', releaseDate: '2021-08-20' },
  { id: 'rogue_2', title: 'Dive', name: 'A dive', url: '', category: 'rogue', state: 'unread', releaseDate: '2023-08-20' },
  { id: 'side', title: 'Day', name: 'Day', url: '', category: 'side', state: 'partial', releaseDate: '2021-08-20' },
  { id: 'link', title: 'Reader', name: 'Reader', url: '', category: 'extra' },
];

const shelf = (filters: Partial<ShelfFilters>) => storyShelf(stories, { ...SHELF_DEFAULTS, ...filters }, 'en');
const ids = (filters: Partial<ShelfFilters>) => shelf(filters).matches.map(entry => entry.id);

test('release order spans categories, keeping ties in source order and undated entries last', () => {
  assert.deepEqual(ids({ sort: 'newest' }), ['rogue_2', 'main', 'side', 'manga', 'link']);
  assert.deepEqual(ids({ sort: 'oldest' }), ['main', 'side', 'rogue_2', 'manga', 'link']);
  assert.deepEqual(ids({ sort: 'title' }), ['rogue_2', 'manga', 'main', 'side', 'link']);
  assert.deepEqual(shelf({}).groups.flatMap(group => group.entries.map(entry => entry.id)), ['main', 'side', 'manga', 'rogue_2', 'link']);
  assert.deepEqual(shelf({ sort: 'bad', status: 'bad' }), shelf({}));
});

test('read filters intersect category and searchable names while leaving untracked links unclassified', () => {
  assert.deepEqual(ids({ status: 'hide-read' }), ['manga', 'rogue_2', 'side', 'link']);
  assert.deepEqual(ids({ status: 'partial' }), ['manga', 'side']);
  assert.deepEqual(ids({ status: 'unread' }), ['rogue_2']);
  assert.deepEqual(ids({ status: 'read' }), ['main']);
  assert.deepEqual(ids({ status: 'unread', category: 'rogue', q: 'Integrated Strategies #3', sort: 'oldest' }), ['rogue_2']);
  assert.deepEqual(ids({ status: 'partial', category: 'side', q: 'day' }), ['side']);
  assert.deepEqual(ids({ status: 'partial', category: 'manga', q: 'day' }), []);
});
