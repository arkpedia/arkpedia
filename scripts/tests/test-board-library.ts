import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { collectCloudData, restoreCloudData, validateCloudData } from '../../lib/cloud-account/data';
import { compressStoredJson, decompressStoredJson } from '../../lib/cloud-account/payloadCodec';
import { BOARD_LIBRARY_KEY, BOARD_SAVE_EVENT, TIER_LIST_KEY } from '../../lib/tier-list/boardKeys';
import { placeInCell, placePoint, setChartKind, toggleBingoMark } from '../../lib/tier-list/chart';
import { newChart } from '../../lib/tier-list/chartStore';
import { deleteBoard, saveBoard } from '../../lib/tier-list/library';
import { BOARD_BYTES, BOARD_LIMIT, boardBytes, packBoard, parseBoardLibrary, type SavedBoard } from '../../lib/tier-list/savedBoards';
import { newTierList, tierListStores } from '../../lib/tier-list/store';

function browser(t: TestContext) {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const target = Object.assign(new EventTarget(), { localStorage, syncs: 0 });
  target.addEventListener(BOARD_SAVE_EVENT, () => { target.syncs++; });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: target });
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  return target;
}

test('a named board edits in place, with no request or new version for an unchanged save', t => {
  const app = browser(t);
  const tier = newTierList('arknights');
  const input = { ...tier, attachment: 'data:image/png;base64,hidden', catalogue: ['hidden'] };
  assert.equal(tierListStores.arknights.write(tier), true);
  assert.equal(app.syncs, 0, 'passive draft edits do not request immediate sync');
  const first = saveBoard('arknights', 'tier', '  Favourites  ', input);
  assert.ok(first.ok);
  const original = app.localStorage.getItem(BOARD_LIBRARY_KEY)!;
  assert.doesNotMatch(original, /hidden/);
  assert.deepEqual(saveBoard('arknights', 'tier', 'Favourites', tier, first.id), first);
  assert.equal(app.localStorage.getItem(BOARD_LIBRARY_KEY), original);
  assert.equal(app.syncs, 1);
  assert.deepEqual(saveBoard('arknights', 'tier', 'favourites', tier), { ok: false, error: 'duplicate' });
  assert.deepEqual(saveBoard('arknights', 'tier', ' ', tier), { ok: false, error: 'name' });
  assert.deepEqual(saveBoard('endfield', 'tier', 'Mine', tier, first.id), { ok: false, error: 'missing' });
  assert.deepEqual(deleteBoard('endfield', first.id), { ok: false, error: 'missing' });
  assert.ok(saveBoard('endfield', 'tier', 'Favourites', newTierList('endfield')).ok);
  assert.ok(saveBoard('arknights', 'chart', 'Favourites', newChart('arknights')).ok);
  tier.rows[0].items.push('op:char_002_amiya');
  assert.deepEqual(saveBoard('arknights', 'tier', 'My picks', tier, first.id), first);
  const boards = parseBoardLibrary(JSON.parse(app.localStorage.getItem(BOARD_LIBRARY_KEY)!))!;
  assert.equal(boards.length, 3);
  assert.deepEqual(boards[0].state, tier);
  assert.equal(boards[0].name, 'My picks');
  for (const board of boards) assert.ok(deleteBoard(board.edition, board.id).ok);
  assert.equal(app.syncs, 7);
  assert.equal(app.localStorage.getItem(BOARD_LIBRARY_KEY), null);
  assert.deepEqual(saveBoard('arknights', 'tier', 'Old', tier, first.id), { ok: false, error: 'missing' });
});

test('compact copies keep the full grid, axis positions, bingo and editor settings through account compression', () => {
  const grid = placeInCell(newChart('endfield'), ['ef:op:chr_0002_endminm'], 0);
  grid.cells[0].color = '#00ff45';
  grid.columnLabels[0] = 'First';
  grid.showGridHeaders = true;
  grid.axes.left = 'Left';
  grid.lines.horizontal = false;
  const axes = placePoint(setChartKind(grid, 'axes'), 'ef:op:one', 1 / 3, 0.61938712938);
  const chart = toggleBingoMark(setChartKind(axes, 'bingo'), 4);
  const board: SavedBoard = { id: 'mine', edition: 'endfield', name: 'A chart', kind: 'chart', updatedAt: 1, state: chart };
  const packed = [packBoard(board)];
  const snapshot = validateCloudData({ [BOARD_LIBRARY_KEY]: packed }, false);
  const raw = JSON.stringify(snapshot);
  assert.ok(boardBytes(packed) < boardBytes([board]));
  const stored = compressStoredJson(raw);
  assert.ok(stored.length < raw.length);
  const decoded = JSON.parse(decompressStoredJson(stored));
  assert.deepEqual(parseBoardLibrary(decoded[BOARD_LIBRARY_KEY]), [board]);
  for (const broken of [[...packed, ...packed], [[...packed[0], 'unknown']], [packed[0].slice(0, 12)], [[null]]]) {
    assert.equal(parseBoardLibrary(broken), null);
    assert.throws(() => validateCloudData({ [BOARD_LIBRARY_KEY]: broken }, false), /invalid/);
  }
});

test('the count and UTF-8 budgets apply to each edition and never evict a board', t => {
  const app = browser(t);
  const tier = newTierList('arknights');
  for (let i = 0; i < BOARD_LIMIT; i++) assert.ok(saveBoard('arknights', 'tier', String(i), tier).ok);
  assert.deepEqual(saveBoard('arknights', 'chart', 'Grid', newChart('arknights')), { ok: false, error: 'full' });
  const saved = saveBoard('endfield', 'tier', 'First', tier);
  assert.ok(saved.ok);
  const raw = app.localStorage.getItem(BOARD_LIBRARY_KEY);
  tier.rows[0].items = Array.from({ length: 200 }, (_, i) => 'op:' + '花'.repeat(180) + i);
  assert.ok(JSON.stringify(tier).length < BOARD_BYTES && boardBytes(tier) > BOARD_BYTES);
  assert.deepEqual(saveBoard('endfield', 'tier', 'First', tier, saved.id), { ok: false, error: 'full' });
  assert.equal(app.localStorage.getItem(BOARD_LIBRARY_KEY), raw);
  assert.equal(app.syncs, BOARD_LIMIT + 1);
});

test('quota failures and malformed libraries leave saved copies and open drafts intact', t => {
  const app = browser(t);
  const tier = newTierList('arknights');
  app.localStorage.setItem(BOARD_LIBRARY_KEY, 'broken');
  assert.deepEqual(saveBoard('arknights', 'tier', 'First', tier), { ok: false, error: 'invalid' });
  assert.equal(app.localStorage.getItem(BOARD_LIBRARY_KEY), 'broken');
  assert.throws(() => collectCloudData(app.localStorage, false), /could not be read/);
  app.localStorage.removeItem(BOARD_LIBRARY_KEY);
  // The tolerant draft parser repairs repeated row IDs with suffixes. A
  // repaired ID beyond the length limit cannot make a stable library entry.
  const malformed = newTierList('arknights');
  malformed.rows[0].id = malformed.rows[1].id = 'x'.repeat(200);
  assert.deepEqual(saveBoard('arknights', 'tier', 'Invalid', malformed), { ok: false, error: 'invalid' });
  assert.equal(app.localStorage.getItem(BOARD_LIBRARY_KEY), null);
  assert.ok(tierListStores.arknights.write(tier));
  assert.ok(saveBoard('arknights', 'tier', 'First', tier).ok);
  const before = collectCloudData(app.localStorage, false);
  app.localStorage.setItem = () => { throw new Error('quota'); };
  assert.equal(tierListStores.arknights.write({ ...tier, title: 'Changed' }), false);
  assert.deepEqual(saveBoard('arknights', 'tier', 'Second', tier), { ok: false, error: 'storage' });
  assert.deepEqual(collectCloudData(app.localStorage, false), before);
  assert.equal(app.syncs, 1);
});

test('a failed account restore rolls back all earlier writes, including a deleted draft', () => {
  const previous = newTierList('arknights');
  const board: SavedBoard = { id: 'first', edition: 'arknights', name: 'First', kind: 'tier', updatedAt: 1, state: previous };
  const values = new Map([[TIER_LIST_KEY, JSON.stringify(previous)], [BOARD_LIBRARY_KEY, JSON.stringify([packBoard(board)])]]);
  const before = new Map(values);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      if (key === BOARD_LIBRARY_KEY && value.includes('New name')) throw new Error('quota');
      values.set(key, value);
    },
    removeItem: (key: string) => { values.delete(key); },
  } as Storage;
  const next = { [BOARD_LIBRARY_KEY]: [packBoard({ ...board, name: 'New name' })] };
  assert.throws(() => restoreCloudData(next, false, storage), /quota/);
  assert.deepEqual(values, before);
});
