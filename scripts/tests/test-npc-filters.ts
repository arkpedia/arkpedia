import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NPC_DEFAULTS, filterNpcs, npcStories, type NpcFilters } from '../../lib/story/npcFilters';
import type { NpcEntry } from '../../lib/story/npcArchive';

const side = { chapter: 's', title: 'First story', firstLine: 0, firstPart: 1, category: 'side', lines: 5 };
const record = { ...side, chapter: 'r', title: 'Operator', recordTitle: 'Record', category: 'record', lines: 2 };
const entries: NpcEntry[] = [
  { id: 'npc_c', name: 'Céleste', icon: '', art: ['one', 'two'], aliases: ['O’Neil'], journeys: [side, record], lines: 7 },
  { id: 'npc_a', name: 'Alpha', icon: '', art: [], journeys: [], lines: 0 },
  { id: 'npc_b', name: 'Beta', icon: '', art: ['one'], journeys: [record], lines: 2,
    profile: { source: 'event', sourceId: 'event-1', title: 'A', text: 'Text' } },
];
const matching = (filters: Partial<NpcFilters>) => filterNpcs(entries, { ...NPC_DEFAULTS, ...filters }).map(entry => entry.name);

test('NPC names and aliases ignore case, accents and curly apostrophes', () => {
  assert.deepEqual(matching({ q: 'CELESTE' }), ['Céleste']);
  assert.deepEqual(matching({ q: " O'neil " }), ['Céleste']);
  assert.deepEqual(matching({ q: 'absent' }), []);
});

test('filters select one confirmed appearance and intersect with art and official bios', () => {
  assert.deepEqual(npcStories(entries, 'record'), [{ value: 'r', label: 'Record · Operator' }]);
  assert.deepEqual(matching({ category: 'side', story: 'r' }), []);
  assert.deepEqual(matching({ story: 'r', art: 'multiple' }), ['Céleste']);
  assert.deepEqual(matching({ category: 'record', bio: '1' }), ['Beta']);
  assert.deepEqual(matching({ category: 'none', art: 'portrait' }), ['Alpha']);
  assert.deepEqual(matching({ art: 'single', bio: '1' }), ['Beta']);
});

test('the default puts most dialogue first without modifying the archive', () => {
  assert.deepEqual(matching({}), ['Céleste', 'Beta', 'Alpha']);
  assert.deepEqual(matching({ sort: 'name' }), ['Alpha', 'Beta', 'Céleste']);
  assert.deepEqual(matching({ sort: 'name', dir: 'desc' }), ['Céleste', 'Beta', 'Alpha']);
  assert.deepEqual(matching({ sort: 'stories' }), ['Céleste', 'Beta', 'Alpha']);
  assert.deepEqual(matching({ sort: 'art', dir: 'asc' }), ['Alpha', 'Beta', 'Céleste']);
  assert.deepEqual(entries.map(entry => entry.name), ['Céleste', 'Alpha', 'Beta']);
});
