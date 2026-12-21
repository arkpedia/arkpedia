import assert from 'node:assert/strict';
import test from 'node:test';
import type { StageBook } from '../../lib/is-planner/stageTypes';
import type { RunData } from '../../lib/is-planner/runTypes';
import { rememberRun, restoreRun, preferredSeason, rememberSeason, stageDestination, linkKey, plannerLink, readPlannerLink, lateFloor } from '../../lib/is-planner/session';
import { FALLBACK_THEMES as themes, parseThemes, themeSeason } from '../../lib/is-planner/themes';

const book: StageBook = {
  season: 4, floors: ['1', '5', 'Dust of Eternity'],
  difficulties: [0, 12].map(level => ({ level, name: String(level), effects: [], atkPerFloor: 0, hpPerFloor: 0 })),
  stages: [{
    id: 'ro3_b_4_b', kind: 'Dreadful Foe', name: 'Ice-Cold Image', floors: ['5'],
    variants: [
      { slug: 'a', label: 'First', enemies: [] },
      { slug: 'b', label: 'Second', enemies: [], emergency: 'Extra foes' },
    ],
  }],
};
const item = { id: 'a', name: 'Example', description: '' };
const run: RunData = {
  season: 4, artifacts: [item], squads: [{ ...item, minDifficulty: 12 }],
  mechanics: [{ ...item, options: [item] }], endings: [],
};
const cleared = { progress: {}, difficulty: 0, floor: '1', depth: 1, selected: '', operation: { index: 0, emergency: false, opening: false },
  state: { squad: '', artifacts: [], choices: { a: [] }, ingots: undefined }, members: [] };
const example = {
  progress: {},
  difficulty: 12, floor: '5', depth: 5, selected: 'ro3_b_4_b',
  operation: { index: 1, emergency: true, opening: false },
  state: { squad: 'a', ingots: 25, artifacts: ['a'], choices: { a: ['a'] } },
  members: [{ name: 'Amiya' }],
};

test('stage links select a layout without resetting an existing operation or accepting unknown variants', () => {
  for (const invalid of [undefined, ['a'], 'retired', '__proto__']) {
    assert.equal(stageDestination(book, invalid, example), undefined);
  }
  assert.deepEqual(stageDestination(book, 'b', example), example);
  assert.deepEqual(stageDestination(book, 'b', cleared), {
    selected: example.selected, difficulty: 12, floor: '5', depth: 5,
    operation: { index: 1, emergency: false, opening: false },
  });
  const hard = stageDestination(book, 'a', { ...example, difficulty: 15 });
  assert.equal(hard?.difficulty, 15);
  assert.deepEqual(hard?.operation, cleared.operation);
});

test('tab sessions isolate runs, recover by variant slug and drop stale choices and gated stages', t => {
  const data = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (key: string, value: string) => data.set(key, value), getItem: (key: string) => data.get(key),
    removeItem: (key: string) => data.delete(key),
  } });
  const load = () => restoreRun(book, run, ['Amiya']);
  rememberRun(book, example);
  assert.deepEqual(load(), example);
  const key = [...data.keys()][0];
  const saved = JSON.parse(data.get(key)!);
  rememberSeason(4);
  assert.equal(preferredSeason(undefined, themes), 4);
  assert.equal(preferredSeason('3', themes), 3);
  assert.deepEqual(restoreRun({ ...book, season: 5 }, run, []), cleared);
  const reordered = { ...book, stages: [{ ...book.stages[0], variants: [...book.stages[0].variants].reverse() }] };
  assert.deepEqual(restoreRun(reordered, run, []).operation, { index: 0, emergency: true, opening: false });

  data.set(key, JSON.stringify({ ...saved, difficulty: 0, depth: 999, members: [null, ...example.members, ...example.members, { name: 'missing' }],
    state: { ...saved.state, ingots: -999, choices: { a: 42 }, artifacts: ['a', 'a', 'missing'] } }));
  assert.deepEqual(load(), { ...cleared, floor: '5', depth: 5, members: example.members, state: { ...cleared.state, artifacts: ['a'] } });
  data.set(key, JSON.stringify({ ...saved, floor: 'Dust of Eternity', depth: 2 }));
  assert.equal(load().depth, 6);
  for (const invalid of ['{', 'null', '"text"', '['.repeat(70000)]) {
    data.set(key, invalid);
    assert.deepEqual(load(), cleared);
  }
  rememberRun(book, cleared);
  assert.equal(data.has(key), false);
  assert.equal(preferredSeason(undefined, themes), 4);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Blocked'); } });
  assert.deepEqual(load(), cleared);
  rememberRun(book, example);
  rememberSeason(4);
  assert.equal(preferredSeason(undefined, themes), 6);
});

test('a published theme list adds a season without an app release and rejects a malformed list whole', () => {
  const seven = { id: 7, name: 'The Black Flow of the Drowning Seekers', short: 'Black Flow', art: '/content-art/integrated-strategies/cg/pic_rogue_6_1.webp', focus: '50%' };
  const listed = parseThemes({ themes: [seven, ...themes] })!;
  assert.deepEqual(listed.map(theme => theme.id), [2, 3, 4, 5, 6, 7], 'sorted by number');
  assert.equal(themeSeason('7', listed), 7);
  assert.equal(themeSeason('7', themes), undefined, 'the build list does not offer IS7');
  assert.equal(preferredSeason(undefined, listed), 7, 'the newest theme opens first');
  const cn = parseThemes({ themes: [...themes, { ...seven, cnOnly: true }] })!;
  assert.equal(cn.at(-1)!.cnOnly, true);
  assert.equal(preferredSeason(undefined, cn), 6, 'a theme only CN has opens by link or choice, not by default');
  assert.equal(preferredSeason('7', cn), 7);
  assert.equal(parseThemes({ themes: [{ ...seven, cnOnly: 'yes' }] }), null);
  for (const bad of [null, {}, { themes: [] }, { themes: [{ ...seven, id: 1 }] }, { themes: [seven, seven] },
    { themes: [{ ...seven, art: 'https://example.com/a.webp' }] }, { themes: [{ ...seven, art: '/content-art/../x.webp' }] },
    { themes: [{ ...seven, focus: 'left' }] }, { themes: [{ ...seven, name: ' ' }] }, { themes: [...themes, { ...seven, short: undefined }] }]) {
    assert.equal(parseThemes(bad), null, JSON.stringify(bad));
  }
  for (const value of ['1', '07', '07x', '', 7, '100', '../6']) assert.equal(themeSeason(value, listed), undefined, String(value));
});

test('the address names the floor, the stage on the map and the open ending in the guide', () => {
  assert.deepEqual(plannerLink({ season: 6, floor: '3', stage: 'ro5-3', surface: 'planner' }), { season: '6', floor: '3', stage: 'ro5-3' });
  assert.deepEqual(plannerLink({ season: 6, floor: '3', stage: 'ro5-3', surface: 'guide', ending: 'e2' }), { season: '6', floor: '3', view: 'guide', ending: 'e2' });
  assert.deepEqual(plannerLink({ season: 6, floor: 'Encounter', stage: 'x', surface: 'archive', ending: 'e2' }), { season: '6', floor: 'Encounter', view: 'archive' });
  assert.equal(linkKey({ floor: '3', season: '6', other: 'kept out' }), linkKey({ season: '6', floor: '3' }), 'order and unrelated parameters do not matter');
  assert.notEqual(linkKey({ season: '6', floor: '3' }), linkKey({ season: '6', floor: '4' }));

  const book = { floors: ['1', '2', 'Encounter'] };
  const run = { endings: [{ id: 'e1', name: 'One', steps: [], source: '' }] };
  assert.deepEqual(readPlannerLink({ season: '6', floor: 'Encounter', stage: 'ro5-x' }, book, run), { stage: 'ro5-x', floor: 'Encounter', view: undefined, ending: undefined });
  assert.deepEqual(readPlannerLink({ floor: '9', view: 'map', ending: 'e1' }, book, run), { stage: undefined, floor: undefined, view: undefined, ending: undefined }, 'unknown values are dropped');
  assert.deepEqual(readPlannerLink({ view: 'guide', ending: 'e1' }, book, run), { stage: undefined, floor: undefined, view: 'guide', ending: 'e1' });
  assert.equal(readPlannerLink({ view: 'guide', ending: 'missing' }, book, run).ending, undefined);
  assert.equal(readPlannerLink({ floor: ['1', '2'] }, book, run).floor, undefined, 'a repeated parameter is not a floor');
});

test('a stage book can name its own late floors; older books keep the built-in list', () => {
  assert.equal(lateFloor('Laiqu Point', {}), true);
  assert.equal(lateFloor('Source Confluence', {}), false);
  assert.equal(lateFloor('Source Confluence', { lateFloors: ['Source Confluence'] }), true);
  assert.equal(lateFloor('Laiqu Point', { lateFloors: ['Source Confluence'] }), false);
});
