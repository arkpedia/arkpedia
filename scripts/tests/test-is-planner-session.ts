import assert from 'node:assert/strict';
import test from 'node:test';
import type { StageBook } from '../../lib/is-planner/stageTypes';
import type { RunData } from '../../lib/is-planner/runTypes';
import { rememberRun, restoreRun, preferredSeason, stageDestination, linkKey, plannerLink, readPlannerLink, lateFloor } from '../../lib/is-planner/session';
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
  const translated = { ...run, endings: [{ id: 'e', name: 'Ending', steps: ['New wording'], stepKeys: ['Original'], source: '' }] };
  data.set(key, JSON.stringify({ ...saved, progress: { e: { open: true, checked: ['Original', 'Removed'] } } }));
  assert.deepEqual(restoreRun(book, translated, []).progress.e.checked, ['Original']);
  data.set(key, JSON.stringify(saved));
  data.set('arkpedia:is-planner:v1:active', '4');
  assert.equal(preferredSeason(undefined, themes), 7);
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
  assert.equal(preferredSeason(undefined, themes), 7);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Blocked'); } });
  assert.deepEqual(load(), cleared);
  rememberRun(book, example);
  assert.equal(preferredSeason(undefined, themes), 7);
});

test('historical IS1 opens by link only when supplied, leaving the latest Global theme first', () => {
  const archive = { id: 1, name: 'Fungimist', short: 'Ceobe', art: '/content-art/rogue_0.webp', focus: '72%',
    noticeUrl: 'https://www.arknights.global/news/431', sourceUrl: 'javascript:void(0)' };
  const listed = parseThemes({ themes: [...themes, archive] })!;
  assert.equal(listed[0].noticeUrl, archive.noticeUrl);
  assert.equal(listed[0].sourceUrl, undefined);
  assert.equal(themeSeason('1', themes), undefined);
  assert.equal(preferredSeason('1', listed), 1);
  assert.equal(preferredSeason(undefined, listed), 7);
});

test('a published theme list adds a season without an app release and rejects a malformed list whole', () => {
  const next = { id: 8, name: 'New theme', short: 'New', art: '/content-art/integrated-strategies/cg/example.webp', focus: '50%' };
  const listed = parseThemes({ themes: [next, ...themes] })!;
  assert.deepEqual(listed.map(theme => theme.id), [2, 3, 4, 5, 6, 7, 8], 'sorted by number');
  assert.equal(themeSeason('7', themes), 7);
  assert.ok(themes.every(theme => theme.art && !theme.art.includes('/cg/')));
  const legacy = parseThemes({ themes: [{ ...next, id: 3 }, next] })!;
  assert.equal(legacy[0].art, themes[1].art);
  assert.equal(legacy[0].rightArt, themes[1].rightArt);
  assert.equal(legacy[0].foreground, themes[1].foreground);
  assert.equal(legacy[1].art, '', 'future themes cannot accidentally show an ending');
  assert.equal(preferredSeason(undefined, listed), 8, 'the newest theme opens first');
  const cn = parseThemes({ themes: [...themes, { ...next, cnOnly: true }] })!;
  assert.equal(cn.at(-1)!.cnOnly, true);
  assert.equal(preferredSeason(undefined, cn), 7, 'a theme only CN has opens by link or choice, not by default');
  assert.equal(preferredSeason('8', cn), 8);
  assert.equal(parseThemes({ themes: [{ ...next, cnOnly: 'yes' }] }), null);
  for (const bad of [null, {}, { themes: [] }, { themes: [{ ...next, id: 0 }] }, { themes: [next, next] },
    { themes: [{ ...next, art: 'https://example.com/a.webp' }] }, { themes: [{ ...next, art: '/content-art/../x.webp' }] },
    { themes: [{ ...next, focus: 'left' }] }, { themes: [{ ...next, name: ' ' }] }, { themes: [...themes, { ...next, short: undefined }] }]) {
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
  assert.equal(lateFloor('Bestia Aristócrata', {}), false);
  assert.equal(lateFloor('Bestia Aristócrata', { lateFloors: ['Bestia Aristócrata'] }), true);
  assert.equal(lateFloor('Laiqu Point', { lateFloors: ['Bestia Aristócrata'] }), false);
});
