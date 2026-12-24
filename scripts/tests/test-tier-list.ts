import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveData } from '../../endfield/lib/pageData';
import { readRecord, snapshotRecords } from '../../endfield/lib/files';
import { publicFileExists } from '../../lib/assets/publicAssets';
import {
  archetypeItemId, ARKNIGHTS_OPERATOR_KINDS, artItemId, baseSkillItemId, catalogueItems, defaultKindsForGame,
  efBossItemId, efCharStoryItemId, efGamemodeItemId, efMapItemId, efMusicItemId, efOperatorItemId, efPatchItemId, efStoryItemId,
  enemyItemId, ensureGameRarities, eventItemId, factionItemId, gameFromKinds, gamemodeItemId, isWideKind, kindGame, makerEyebrow, mergeTierCatalogue, missingTierCatalogueKeys, npcItemId,
  operatorItemId, skillItemId, skinItemId, storyItemId, TIER_KINDS, tileAspect, WIDE_KINDS, type TierCatalogue, type TierItem, type TierKind,
} from '../../lib/tier-list/catalogue';
import { isModeMark, isSvgMark, isWideTile, tileWidthForHeight } from '../../components/community/tierTile';
import { layoutTileLines } from '../../components/community/shareCanvas';
import { addRow, clearRows, defaultTierList, deleteRow, labelInk, moveRow, parseTierList, placeItems, poolItems, returnToPool, setZoom, toggleKind, toggleRarity, updateRow, MAX_LABEL, ZOOM } from '../../lib/tier-list/state';
import { quizPool, scoreQuiz, solutionOf } from '../../lib/tier-list/quiz';
import { decodeTierList, encodeTierList, MAX_SHARE_CHARS, sharePayload } from '../../lib/tier-list/share';
import { TIER_LIST_STRINGS } from '../../lib/tier-list/strings';
import { makeMakerSamples } from '../../lib/tier-list/makerSamples';
import { decodeChart } from '../../lib/tier-list/chartShare';

const catalogue: TierCatalogue = { operators: [
  { id: 'char_b', name: 'Bravo', rarity: 5, icon: '/five-star-icons/Bravo.webp', art: [], skins: [], skills: [[1, 'Strike', '/skill-icons/b1.webp']], baseSkills: [] },
  { id: 'char_a', name: 'Alpha', rarity: 6, icon: '/six-star-icons/Alpha.webp', skins: [['char_a@x#1', 'Coat']], art: ['Base', 'Elite 2'], skills: [[1, 'One', '/skill-icons/a1.webp'], [2, 'Two']], baseSkills: [['buff[000]', 'Tidy']] },
  { id: 'char_c', name: 'Charlie', rarity: 4, icon: null, art: [], skins: [], skills: [], baseSkills: [] },
], enemies: [['slug', 'Slug'], ['slug_2', 'Slug', '/enemies-icons/Slug (B2).webp']], factions: ['Rhodes'], stories: [['main_0', 'Chapter 00'], ['act1side', 'Side', '/story-map/x.webp']] };
const items = catalogueItems(catalogue);
const A = operatorItemId('char_a'), B = operatorItemId('char_b'), COAT = skinItemId('char_a@x#1'), A2 = skillItemId('char_a', 2);
const ids = (list: { id: string }[]) => list.map((item) => item.id);

const E0 = artItemId('char_a', 'Base'), E2 = artItemId('char_a', 'Elite 2'), TIDY = baseSkillItemId('char_a', 'buff[000]');
const SLUG = enemyItemId('slug'), SLUG2 = enemyItemId('slug_2'), RHODES = factionItemId('Rhodes'), CH0 = storyItemId('main_0'), SIDE = storyItemId('act1side');
const ALL = { ...defaultTierList(), kinds: [...TIER_KINDS] };

test('maker samples show hair colours, class by rarity and base stats', async () => {
  const fs = await import('node:fs');
  if (!fs.existsSync('data/tier-list-catalogue.json')) return;
  const { getAllOperators } = await import('../../lib/operators/operators');
  const roster = new Map(getAllOperators().filter((op) => op.internalName).map((op) => [operatorItemId(op.internalName!), op]));
  const built = JSON.parse(fs.readFileSync('data/tier-list-catalogue.json', 'utf8')) as TierCatalogue;
  const [tierLink, gridLink, axesLink] = (await makeMakerSamples(built.operators)).map((sample) => sample.href.split('=')[1]);
  const tier = (await decodeTierList(tierLink))!.state;
  const grid = (await decodeChart(gridLink))!.state;
  const axes = (await decodeChart(axesLink))!.state;

  assert.deepEqual(tier.rows.map(({ label, items }) => [label, items.length]), [['Red', 5], ['Blue', 5], ['White', 5]]);
  assert.equal(grid.cells.flatMap((cell) => cell.items).length, 9);
  for (const [i, cell] of grid.cells.entries()) {
    const op = roster.get(cell.items[0]);
    assert.equal(op?.class, grid.columnLabels[i % grid.cols], op?.name);
    assert.equal(`${op?.rarity}★`, grid.rowLabels[Math.floor(i / grid.cols)], op?.name);
  }
  assert.equal(axes.points.length, 6);
  for (const { id, x, y } of axes.points) {
    const stats = roster.get(id)?.stats?.phases.find((phase) => phase.elite === 0)?.base;
    assert.equal(x * parseInt(axes.axes.right, 10), stats?.dp, id);
    assert.equal((1 - y) * parseInt(axes.axes.top, 10), stats?.block, id);
  }
  assert.deepEqual([tier.title, grid.title, axes.title], ['', '', '']);
});

test('the catalogue expands to unique items, highest rarity first, and skips art that is missing', () => {
  assert.deepEqual(ids(items), [A, E0, E2, COAT, skillItemId('char_a', 1), A2, TIDY, B, skillItemId('char_b', 1), SLUG, SLUG2, RHODES, CH0, SIDE]);
  assert.equal(new Set(ids(items)).size, items.length);
  assert.equal(items.find((item) => item.id === COAT)?.name, 'Alpha - Coat');
  // A path the catalogue leaves out is the one the names give; one it carries is kept.
  const image = (id: string) => items.find((item) => item.id === id)?.image;
  assert.deepEqual([image(COAT), image(E2), image(A2), image(TIDY), image(skillItemId('char_a', 1))], ['/six-star-skins/Alpha - Coat.webp', '/six-star-skins/Alpha - Elite 2.webp', '/skill-icons/Alpha%20-%20Two.webp', '/base-skill-icons/Alpha%20-%20Tidy.webp', '/skill-icons/a1.webp']);
  assert.deepEqual([image(SLUG), image(SLUG2), image(RHODES), image(CH0), image(SIDE)], ['/enemies-icons/Slug.webp', '/enemies-icons/Slug (B2).webp', '/faction-icons/Rhodes.webp', '/content-art/main_0.webp', '/story-map/x.webp']);
  assert.deepEqual([E0, E2, TIDY, SLUG, RHODES, CH0], ['art:char_a:0', 'art:char_a:2', 'base:char_a:buff[000]', 'enemy:slug', 'faction:Rhodes', 'story:main_0'], 'ids are in shared links: they do not change');
  // The name plate: whose it is, and for a skill which one.
  const plate = (id: string) => { const item = items.find((entry) => entry.id === id)!; return [item.label, item.sub]; };
  assert.deepEqual([plate(A), plate(A2), plate(skillItemId('char_b', 1)), plate(E2), plate(COAT), plate(TIDY), plate(SLUG), plate(CH0)], [['Alpha', undefined], ['Alpha', 'Skill 2'], ['Bravo', 'Skill 1'], ['Alpha', 'E2'], ['Alpha', 'Coat'], ['Alpha', 'Tidy'], ['Slug', undefined], ['Chapter 00', undefined]]);
});

test('the default list offers 6★ and 5★ operator icons in five rows', () => {
  const state = defaultTierList();
  assert.deepEqual(state.rows.map((row) => row.label), ['S', 'A', 'B', 'C', 'D']);
  assert.deepEqual(ids(poolItems(items, state)), [A, B]);
});

test('the checkboxes choose the pool by rarity and by kind', () => {
  assert.equal(poolItems(items, ALL).length, 14);
  const OPS = { ...ALL, kinds: TIER_KINDS.filter((kind) => ARKNIGHTS_OPERATOR_KINDS.has(kind)) };
  let state = toggleRarity(OPS, 5, false);
  assert.deepEqual(ids(poolItems(items, state)), [A, E0, E2, COAT, skillItemId('char_a', 1), A2, TIDY]);
  // Enemies, factions and stories have no rarity: the rarity boxes leave them alone.
  assert.deepEqual(ids(poolItems(items, { ...defaultTierList(), rarities: [], kinds: ['icons', 'enemies', 'factions', 'stories'] })), [SLUG, SLUG2, RHODES, CH0, SIDE]);
  assert.deepEqual(ids(poolItems(items, { ...defaultTierList(), kinds: ['factions'] })), [RHODES]);
  // Elite 0 and Elite 2 art are separate choices.
  assert.deepEqual(ids(poolItems(items, { ...defaultTierList(), kinds: ['e0'] })), [E0]);
  assert.deepEqual(ids(poolItems(items, { ...defaultTierList(), kinds: ['e2'] })), [E2]);
  state = toggleKind(toggleKind(toggleKind(state, 'icons', false), 'e0', false), 'e2', false);
  assert.deepEqual(state.kinds, ['skins', 'skills', 'baseSkills']);
  assert.deepEqual(ids(poolItems(items, toggleKind(defaultTierList(), 'baseSkills', true))), [A, TIDY, B]);
  assert.equal(poolItems(items, toggleRarity(state, 6, false)).length, 0);
});

test('a placed item leaves the pool and stays in its row when its filter is unticked', () => {
  let state = placeItems(defaultTierList(), [B], 'r1');
  assert.deepEqual(ids(poolItems(items, state)), [A]);
  state = toggleRarity(state, 5, false);
  assert.deepEqual(state.rows[0].items, [B]);
  assert.deepEqual(ids(poolItems(items, returnToPool(state, [B]))), [A], 'back in the pool, which its rarity filter now hides');
});

test('placing moves between rows and inserts at the drawn index', () => {
  let state = placeItems(defaultTierList(), [A, B, COAT], 'r1');
  state = placeItems(state, [COAT], 'r1', 0);
  assert.deepEqual(state.rows[0].items, [COAT, A, B]);
  state = placeItems(state, [COAT], 'r1', 2);
  assert.deepEqual(state.rows[0].items, [A, COAT, B], 'index 2 counts the moved tile itself');
  state = placeItems(state, [A], 'r2');
  assert.deepEqual([state.rows[0].items, state.rows[1].items], [[COAT, B], [A]]);
  assert.equal(placeItems(state, [A], 'nope'), state);
  assert.equal(new Set(state.rows.flatMap((row) => row.items)).size, 3);
});

test('an item dragged out of the tier list is back in the pool', () => {
  let state = placeItems(placeItems(defaultTierList(), [A], 'r1'), [B], 'r2');
  assert.deepEqual(ids(poolItems(items, state)), []);
  state = returnToPool(state, [A]);
  assert.deepEqual([state.rows[0].items, state.rows[1].items, ids(poolItems(items, state))], [[], [B], [A]]);
  assert.equal(returnToPool(state, []), state);
});

test('zoom moves in steps between its limits', () => {
  let state = defaultTierList();
  assert.equal(state.zoom, 100);
  state = setZoom(state, state.zoom + ZOOM.step);
  assert.equal(state.zoom, 125);
  assert.equal(setZoom(state, 9999).zoom, ZOOM.max);
  assert.equal(setZoom(state, -5).zoom, ZOOM.min);
  assert.equal(setZoom(state, 110).zoom, 100, 'snapped to a step');
  assert.equal(setZoom(state, Number.NaN).zoom, 100);
});

test('rows can be added, renamed, recoloured, moved, emptied and deleted without limit of five', () => {
  let state = defaultTierList();
  for (let i = 0; i < 20; i += 1) state = addRow(state);
  assert.equal(state.rows.length, 25);
  assert.equal(new Set(state.rows.map((row) => row.id)).size, 25);
  state = addRow(defaultTierList(), 'r1');
  assert.deepEqual(state.rows.map((row) => row.id), ['r1', 'r6', 'r2', 'r3', 'r4', 'r5']);
  state = updateRow(state, 'r6', { label: 'x'.repeat(200), color: '#ABCDEF' });
  assert.equal(state.rows[1].label.length, MAX_LABEL);
  assert.equal(state.rows[1].color, '#abcdef');
  assert.equal(updateRow(state, 'r6', { color: 'red' }).rows[1].color, '#abcdef');
  assert.deepEqual(moveRow(state, 'r6', -1).rows.map((row) => row.id).slice(0, 2), ['r6', 'r1']);
  assert.equal(moveRow(state, 'r1', -1), state);
  state = placeItems(state, [A], 'r6');
  assert.deepEqual(ids(poolItems(items, deleteRow(state, 'r6'))), [A, B], 'a deleted row gives its items back');
  assert.deepEqual(ids(poolItems(items, clearRows(state))), [A, B]);
  assert.equal(clearRows(state).rows.length, 6);
});

test('a saved list round-trips, and a damaged one is repaired or refused', () => {
  const state = setZoom(placeItems(updateRow(defaultTierList(), 'r1', { label: 'Best' }), [A, COAT], 'r1'), 150);
  assert.deepEqual(parseTierList(JSON.stringify(state)), state);
  for (const raw of [null, '', 'not json', '[]', '{"version":2,"rows":[]}', '{"version":1}']) assert.equal(parseTierList(raw), null);
  const repaired = parseTierList(JSON.stringify({ version: 1, title: 7, rows: [{ id: 'r1', label: 'S', color: 'javascript:1', items: [A, A, 5, 'gone:1'] }, null, { id: 'r1', items: [A, B] }], rarities: [6, 9, 'x'], kinds: ['skills', 'nope', 'art'], zoom: 'big', names: 'no', removed: [B, COAT] }))!;
  assert.deepEqual(repaired.rows.map((row) => row.id), ['r1', 'r1x']);
  assert.match(repaired.rows[0].color, /^#[0-9a-f]{6}$/);
  assert.deepEqual(repaired.rows[0].items, [A, 'gone:1'], 'an id the catalogue no longer has is kept, the page skips it');
  assert.deepEqual(repaired.rows[1].items, [B], 'an item is held once');
  assert.deepEqual([repaired.title, repaired.rarities, repaired.kinds, repaired.zoom, repaired.names], ['', [6], ['skills'], 100, true]);
  assert.equal(parseTierList(JSON.stringify({ ...defaultTierList(), names: false }))?.names, false);
  assert.ok(!('removed' in repaired), 'a list saved when items could be removed: they are simply back in the pool');
  assert.deepEqual(ids(poolItems(items, { ...repaired, kinds: ['icons', 'skins', 'skills'] })), [COAT, skillItemId('char_a', 1), A2]);
  assert.equal(parseTierList(JSON.stringify({ ...defaultTierList(), zoom: 200 }))?.zoom, 200);
  assert.equal(parseTierList(JSON.stringify({ ...defaultTierList(), zoom: undefined }))?.zoom, 100, 'a list saved before zoom');
});

test('label ink follows the colour', () => {
  assert.equal(labelInk('#ff7f7f'), 'dark');
  assert.equal(labelInk('#3b3b3b'), 'light');
  assert.equal(labelInk('#000000'), 'light');
  assert.equal(labelInk('#ffffff'), 'dark');
});

test('the built catalogue has stable ids and published art for every rarity', async () => {
  const fs = await import('node:fs');
  if (!fs.existsSync('data/tier-list-catalogue.json')) return; // written by generate:public
  const built = catalogueItems(JSON.parse(fs.readFileSync('data/tier-list-catalogue.json', 'utf8')) as TierCatalogue);
  assert.equal(new Set(ids(built)).size, built.length);
  const least: Partial<Record<string, number>> = {
    factions: 30, stories: 60, archetypes: 70, npcs: 300, gamemodes: 45, events: 150,
    efOperators: 30, efBosses: 10, efMusic: 200, efPatches: 7, efStories: 10, efGamemodes: 6, efMaps: 15,
  };
  // Only the verified events with a published cover belong in the maker. Older
  // releases have no story links, and a new cover can arrive after its event.
  const archive = await archiveData({ ...snapshotRecords, art: async () => publicFileExists }, undefined);
  const stories = archive!.sections.characterStories;
  const links = readRecord<{ operatorStories?: { eventId: string }[] }>('endfield-patches.json')?.operatorStories;
  if (links?.some(link => link.eventId === '1-1-the-red-knight') && publicFileExists('/endfield/events/the-red-knight.webp')) {
    assert.ok(stories.some(item => item.id === 'story-rossi' && item.name === 'The Red Knight'));
  }
  const tiles = built.filter(item => item.kind === 'efCharStories');
  assert.deepEqual(tiles.map(item => [item.id, item.operator, item.sub, item.image]),
    stories.map(item => [efCharStoryItemId(item.id), item.operator, item.name, item.image]));
  for (const kind of TIER_KINDS) {
    if (kind !== 'efCharStories') assert.ok(built.filter((item) => item.kind === kind).length >= (least[kind] ?? 300), kind);
  }
  // A path in the image repository, or a pinned asset URL at its repository commit.
  assert.ok(built.every((item) => (
    item.image.startsWith('/')
    || (item.kind === 'efCharStories' && item.image.startsWith('https://web-static.hg-cdn.com/'))
    || item.image.startsWith('https://raw.githubusercontent.com/arkpedia/arkpedia-skin-assets/')
    || item.image.startsWith('https://raw.githubusercontent.com/arkpedia/arkpedia-image-assets/')
  ) && item.name && item.rarity >= 0 && item.rarity <= 6));
});

test('a list holding everything the catalogue offers still fits in a link', async () => {
  const fs = await import('node:fs');
  if (!fs.existsSync('data/tier-list-catalogue.json')) return; // written by generate:public
  const built = catalogueItems(JSON.parse(fs.readFileSync('data/tier-list-catalogue.json', 'utf8')) as TierCatalogue);
  const state = placeItems(defaultTierList(), ids(built), 'r1');
  const text = await encodeTierList(state);
  assert.ok(text.length < MAX_SHARE_CHARS, `${built.length} items make a ${text.length}-character link`);
  assert.equal((await decodeTierList(text))?.state.rows[0].items.length, built.length);
  assert.ok(built.filter((item) => ARKNIGHTS_OPERATOR_KINDS.has(item.kind)).every((item) => /^(op|art|skin|skill|base):char_\d+_\w+/.test(item.id)), 'every Arknights operator item id is built on a game id');
  assert.ok(built.filter((item) => item.kind === 'efOperators').every((item) => /^ef:op:chr_\d+_\w+/.test(item.id)), 'every Endfield operator item id is built on a game id');
  assert.ok(built.every((item) => item.label && (item.kind !== 'skills' || /^Skill [1-3]$/.test(item.sub ?? ''))), 'every tile has a name, and a skill its number');
});

test('every string the page shows is in one table', () => {
  assert.ok(TIER_LIST_STRINGS.title && TIER_LIST_STRINGS.kinds.skins && TIER_LIST_STRINGS.rarity(6));
});

test('a full link carries the list and its filters', async () => {
  const state = toggleKind(toggleRarity(placeItems(placeItems(updateRow({ ...defaultTierList(), title: 'Mine ★', zoom: 175, names: false }, 'r1', { label: 'Best', color: '#123456' }), [A, COAT, TIDY], 'r1'), [E2, SLUG], 'r3'), 5, false), 'enemies', true);
  const text = await encodeTierList(state);
  assert.match(text, /^[01][A-Za-z0-9_-]+$/);
  const shared = (await decodeTierList(text))!;
  assert.equal(shared.mode, 'full');
  assert.equal(shared.solution, undefined);
  assert.deepEqual(shared.state.rows.map((row) => [row.label, row.color, row.items]), state.rows.map((row) => [row.label, row.color, row.items]));
  assert.deepEqual([shared.state.title, shared.state.zoom, shared.state.names, shared.state.rarities, shared.state.kinds], ['Mine ★', 175, false, [6], ['icons', 'enemies']]);
  assert.equal(sharePayload(`#list=${text}`), text);
  assert.equal(sharePayload('#view=results'), null);
  assert.equal(sharePayload(''), null);
  // The uncompressed form (a browser without CompressionStream) and a link made before
  // there were modes or filters in it both read back, as a full list on default filters.
  const plain = `0${Buffer.from(JSON.stringify({ v: 1, t: 'Plain', z: 100, r: [['S', '#ff7f7f', [A]]] })).toString('base64url')}`;
  const old = (await decodeTierList(plain))!;
  assert.deepEqual([old.mode, old.state.rows.map((row) => row.items), old.state.kinds, old.state.names], ['full', [[A]], defaultTierList().kinds, true]);
});

test('a template link carries the tiers and filters with nothing placed', async () => {
  const state = toggleKind(placeItems(updateRow(defaultTierList(), 'r2', { label: 'Fine' }), [A, B], 'r2'), 'stories', true);
  const shared = (await decodeTierList(await encodeTierList(state, 'template')))!;
  assert.equal(shared.mode, 'template');
  assert.deepEqual(shared.state.rows.map((row) => [row.label, row.color, row.items]), state.rows.map((row) => [row.label, row.color, []]));
  assert.deepEqual(shared.state.kinds, ['icons', 'stories']);
  assert.deepEqual(ids(poolItems(items, shared.state)), [A, B, CH0, SIDE], 'the pool is the template\'s, whole');
});

test('a quiz link empties the tiers, offers only what was placed, and is scored against the maker', async () => {
  const made = placeItems(placeItems(placeItems(defaultTierList(), [A, COAT], 'r1'), [B], 'r2'), [SLUG, RHODES], 'r4');
  const shared = (await decodeTierList(await encodeTierList(made, 'quiz')))!;
  assert.equal(shared.mode, 'quiz');
  assert.deepEqual(shared.state.rows.map((row) => row.items), [[], [], [], [], []]);
  assert.deepEqual(shared.solution, { [A]: 'r1', [COAT]: 'r1', [B]: 'r2', [SLUG]: 'r4', [RHODES]: 'r4' });
  assert.deepEqual(shared.solution, solutionOf(made));
  const solution = shared.solution!;
  const known = (id: string) => items.some((item) => item.id === id);
  // The pool is the five the maker placed, whatever the filters say, and shrinks as they are placed.
  assert.deepEqual(ids(quizPool(items, shared.state, solution)), [A, COAT, B, SLUG, RHODES]);
  let attempt = placeItems(placeItems(shared.state, [COAT, A], 'r1'), [B, SLUG], 'r3');
  assert.deepEqual(ids(quizPool(items, attempt, solution)), [RHODES]);
  let score = scoreQuiz(attempt, solution, known);
  assert.deepEqual([score.total, score.correct, score.percent, [...score.right].sort(), [...score.wrong].sort()], [5, 2, 40, [A, COAT].sort(), [B, SLUG].sort()], 'order inside a tier is not marked; an unplaced item is not right');
  attempt = placeItems(placeItems(placeItems(attempt, [B], 'r2'), [SLUG], 'r4'), [RHODES], 'r4');
  score = scoreQuiz(attempt, solution, known);
  assert.deepEqual([score.correct, score.percent, score.wrong.size], [5, 100, 0]);
  assert.deepEqual([scoreQuiz(shared.state, solution, known).percent, scoreQuiz(shared.state, solution, known).total], [0, 5]);
  // An item the catalogue has since lost is not asked about.
  assert.deepEqual([scoreQuiz(attempt, { ...solution, 'op:gone': 'r1' }, known).total, scoreQuiz(attempt, { ...solution, 'op:gone': 'r1' }, known).percent], [5, 100]);
  // A quiz with nothing placed asks nothing: it is not a link.
  assert.equal(await decodeTierList(await encodeTierList(defaultTierList(), 'quiz')), null);
});

test('a link that is not a tier list is refused, however it is wrong', async () => {
  const good = await encodeTierList(defaultTierList());
  const plain = (value: unknown) => `0${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
  for (const text of ['', '1', 'x' + good.slice(1), good.slice(0, 12), '1!!!!', plain(null), plain({ v: 2, r: [] }), plain({ v: 1 }), plain('text'), plain({ v: 1, m: 'z', r: [] }), `1${'A'.repeat(MAX_SHARE_CHARS)}`]) {
    assert.equal(await decodeTierList(text), null, text.slice(0, 20));
  }
  // What it holds is repaired like a saved list: a script for a colour, a number for an item.
  const odd = (await decodeTierList(plain({ v: 1, t: 5, z: 'huge', f: ['x', ['icons', 'nope']], r: [['<b>S</b>', 'javascript:1', [A, 7, A]], 'nope'] })))!.state;
  assert.deepEqual([odd.title, odd.zoom, odd.rows.length, odd.rows[0].items, odd.rows[0].label, odd.rarities, odd.kinds], ['', 100, 1, [A], '<b>S</b>', [], ['icons']]);
  assert.match(odd.rows[0].color, /^#[0-9a-f]{6}$/);
  // A payload that inflates past any real list is dropped while it is read.
  const bomb = `1${Buffer.from(await new Response(new Blob([new Uint8Array(2_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url')}`;
  assert.ok(bomb.length < MAX_SHARE_CHARS);
  assert.equal(await decodeTierList(bomb), null);
});

test('new Arknights and Endfield kinds expand cleanly, filter Endfield rarities, and round-trip in links', async () => {
  const expanded: TierCatalogue = {
    operators: [],
    archetypes: ['Agent'],
    npcs: ['Ace'],
    gamemodes: [['is1', "IS#1: Ceobe's Fungimist", '/content-art/rogue_0.webp']],
    events: [['code-of-brawl', 'Code of Brawl', '/event-poster/Code of Brawl.webp']],
    efOperators: [
      ['chr_0002_endminm', 'Endministrator (Male)', 6],
      ['chr_0004_pelica', 'Perlica', 5],
      ['chr_0019_karin', 'Akekuri', 4],
    ],
    efBosses: [['eny_0051_rodin', 'Rhodagn']],
    efMusic: [['endfield-abc', 'Nightmare Without Veil', "Thunder's Legacy", 'endfield-thunder-s-legacy_cover.webp']],
    efPatches: [['1.0', '1.0', 'Zeroth Directive', '/endfield/patches/1.0-zeroth-directive.webp']],
    efStories: [['1.0-valley-iv', '1.0 Valley IV', '/endfield/stories/1.0-valley-iv.webp']],
    efCharStories: [['story-laevatain', 'Laevatain', '/endfield/events/let-fire-consume-the-ashen-past.webp', 'Let Fire Consume the Ashen Past'], ['story-mimino', 'Mimino']],
    efGamemodes: [['aic-factory', 'AIC Factory']],
    efMaps: [['dijiang', 'Dijiang']],
  };
  const all = catalogueItems(expanded);
  assert.deepEqual(ids(all), [
    archetypeItemId('Agent'), npcItemId('Ace'), gamemodeItemId('is1'), eventItemId('code-of-brawl'),
    efOperatorItemId('chr_0002_endminm'), efOperatorItemId('chr_0004_pelica'), efOperatorItemId('chr_0019_karin'),
    efBossItemId('eny_0051_rodin'), efMusicItemId('endfield-abc'), efPatchItemId('1.0'),
    efStoryItemId('1.0-valley-iv'), efCharStoryItemId('story-laevatain'), efGamemodeItemId('aic-factory'), efMapItemId('dijiang'),
  ]);
  // Game switcher helpers map kinds cleanly.
  assert.equal(kindGame('archetypes'), 'arknights');
  assert.equal(kindGame('efOperators'), 'endfield');
  assert.deepEqual(defaultKindsForGame('arknights'), ['icons']);
  assert.deepEqual(defaultKindsForGame('endfield'), ['efOperators']);
  assert.equal(gameFromKinds(['efOperators', 'efMaps']), 'endfield');
  assert.equal(gameFromKinds(['icons', 'events']), 'arknights');

  // Endfield operators honour 6★/5★/4★ rarity filters, while other Endfield kinds do not.
  const efState = { ...defaultTierList(), rarities: [6, 4], kinds: ['efOperators', 'efBosses', 'efMusic'] as const };
  assert.deepEqual(ids(poolItems(all, { ...efState, kinds: [...efState.kinds] })), [
    efOperatorItemId('chr_0002_endminm'), efOperatorItemId('chr_0019_karin'),
    efBossItemId('eny_0051_rodin'), efMusicItemId('endfield-abc'),
  ]);
  // Endfield music carries both song and album name for search and name plates.
  const song = all.find((item) => item.id === efMusicItemId('endfield-abc'))!;
  assert.deepEqual([song.label, song.sub, song.name], ['Nightmare Without Veil', "Thunder's Legacy", "Nightmare Without Veil - Thunder's Legacy"]);

  // Share link round-trips Endfield + new Arknights items and filters.
  const mixed = placeItems({ ...defaultTierList(), rarities: [6, 5, 4], kinds: ['efOperators', 'efPatches'] }, [
    efOperatorItemId('chr_0002_endminm'), efPatchItemId('1.0'), archetypeItemId('Agent'), gamemodeItemId('is1'),
  ], 'r1');
  const decoded = (await decodeTierList(await encodeTierList(mixed)))!;
  assert.deepEqual(decoded.state.rows[0].items, mixed.rows[0].items);
  assert.deepEqual(decoded.state.kinds, ['efOperators', 'efPatches']);
  assert.deepEqual(decoded.state.rarities, [6, 5, 4]);
});

test('mergeTierCatalogue fills all 12 new keys from bundled while preserving live keys', () => {
  const liveOld4Key: TierCatalogue = {
    operators: [
      { id: 'char_live', name: 'LiveOp', rarity: 6, icon: '/six-star-icons/LiveOp.webp', art: [], skins: [], skills: [], baseSkills: [] },
    ],
    enemies: [['live_enemy', 'Live Enemy']],
    factions: ['Live Faction'],
    stories: [['live_story', 'Live Story']],
  };
  const bundledFull: TierCatalogue = {
    operators: [
      { id: 'char_bundled', name: 'BundledOp', rarity: 5, icon: '/five-star-icons/BundledOp.webp', art: [], skins: [], skills: [], baseSkills: [] },
    ],
    enemies: [['bundled_enemy', 'Bundled Enemy']],
    factions: ['Bundled Faction'],
    stories: [['bundled_story', 'Bundled Story']],
    archetypes: ['Agent'],
    npcs: ['Ace'],
    gamemodes: [['is1', "IS#1: Ceobe's Fungimist", '/content-art/rogue_0.webp']],
    events: [['code-of-brawl', 'Code of Brawl', '/event-poster/Code of Brawl.webp']],
    efOperators: [['chr_0002_endminm', 'Endministrator (Male)', 6]],
    efBosses: [['eny_0051_rodin', 'Rhodagn']],
    efMusic: [['endfield-abc', 'Nightmare Without Veil', "Thunder's Legacy", 'endfield-thunder-s-legacy_cover.webp']],
    efPatches: [['1.0', '1.0', 'Zeroth Directive', '/endfield/patches/1.0-zeroth-directive.webp']],
    efStories: [['1.0-valley-iv', '1.0 Valley IV', '/endfield/stories/1.0-valley-iv.webp']],
    efCharStories: [['story-rossi', 'Rossi', '/endfield/events/the-red-knight.webp', 'The Red Knight']],
    efGamemodes: [['aic-factory', 'AIC Factory']],
    efMaps: [['dijiang', 'Dijiang']],
  };

  assert.equal(missingTierCatalogueKeys(liveOld4Key).length, 12);
  const merged = mergeTierCatalogue(liveOld4Key, bundledFull);

  // Live keys are preserved untouched.
  assert.deepEqual(merged.operators, liveOld4Key.operators);
  assert.deepEqual(merged.enemies, liveOld4Key.enemies);
  assert.deepEqual(merged.factions, liveOld4Key.factions);
  assert.deepEqual(merged.stories, liveOld4Key.stories);

  // All 12 new keys are filled from bundled.
  assert.deepEqual(merged.archetypes, bundledFull.archetypes);
  assert.deepEqual(merged.npcs, bundledFull.npcs);
  assert.deepEqual(merged.gamemodes, bundledFull.gamemodes);
  assert.deepEqual(merged.events, bundledFull.events);
  assert.deepEqual(merged.efOperators, bundledFull.efOperators);
  assert.deepEqual(merged.efBosses, bundledFull.efBosses);
  assert.deepEqual(merged.efMusic, bundledFull.efMusic);
  assert.deepEqual(merged.efPatches, bundledFull.efPatches);
  assert.deepEqual(merged.efStories, bundledFull.efStories);
  assert.deepEqual(merged.efCharStories, bundledFull.efCharStories);
  assert.deepEqual(merged.efGamemodes, bundledFull.efGamemodes);
  assert.deepEqual(merged.efMaps, bundledFull.efMaps);
  assert.deepEqual(missingTierCatalogueKeys(merged), []);

  // An empty array in live is treated as missing and filled from bundled; a non-empty live key wins.
  const partialLive: TierCatalogue = { ...liveOld4Key, archetypes: [], npcs: ['LiveNPC'] };
  const mergedPartial = mergeTierCatalogue(partialLive, bundledFull);
  assert.deepEqual(mergedPartial.archetypes, bundledFull.archetypes);
  assert.deepEqual(mergedPartial.npcs, ['LiveNPC']);

  // The old compiler supplies a nonempty portrait category even with the updated source.
  const legacy: TierCatalogue = { ...merged, efCharStories: [
    ['story-rossi', 'Rossi'], ['story-mimino', 'Mimino', '/endfield/character-stories/Mimino.webp'],
  ] };
  assert.deepEqual(missingTierCatalogueKeys(legacy), ['efCharStories']);
  const upgraded = mergeTierCatalogue(legacy, bundledFull);
  assert.equal(upgraded.efCharStories, bundledFull.efCharStories);
  assert.equal(upgraded.operators, legacy.operators);
  const storyNames = (data: TierCatalogue) => catalogueItems(data).filter(item => item.kind === 'efCharStories').map(item => item.name);
  assert.deepEqual(storyNames(upgraded), ['Rossi - The Red Knight']);
  assert.deepEqual(storyNames(mergeTierCatalogue(legacy, legacy)), []);
  const newer: TierCatalogue = { ...merged, efCharStories: [
    ['story-kay', 'Kay', '/endfield/events/i-dream-of-honey-waffles.webp', 'I Dream of Honey Waffles'], ['story-mimino', 'Mimino'],
  ] };
  assert.equal(mergeTierCatalogue(newer, bundledFull), newer);
  assert.deepEqual(storyNames(newer), ['Kay - I Dream of Honey Waffles']);

  // A complete live catalogue is returned as-is without copying.
  assert.equal(mergeTierCatalogue(merged, bundledFull), merged);
});

test('isWideKind and tileAspect classify banner categories as wide and portrait/icon categories as square', () => {
  const expectedWide: TierKind[] = ['events', 'gamemodes', 'stories', 'efPatches', 'efStories', 'efMaps', 'efGamemodes', 'efCharStories'];
  const expectedSquare: TierKind[] = [
    'icons', 'e0', 'e2', 'skins', 'skills', 'baseSkills', 'enemies', 'factions', 'archetypes', 'npcs',
    'efOperators', 'efBosses', 'efMusic',
  ];
  assert.equal(expectedWide.length + expectedSquare.length, TIER_KINDS.length);
  assert.equal(WIDE_KINDS.size, expectedWide.length);
  for (const kind of expectedWide) {
    assert.equal(isWideKind(kind), true, kind);
    assert.equal(tileAspect(kind), 'wide', kind);
  }
  for (const kind of expectedSquare) {
    assert.equal(isWideKind(kind), false, kind);
    assert.equal(tileAspect(kind), 'square', kind);
  }
});

test('wide tile helpers detect mode-marks and wrap mixed square and 16:9 tiles cleanly for PNG export', () => {
  const squareOp: TierItem = { id: 'op:char_a', kind: 'icons', rarity: 6, operator: 'Alpha', name: 'Alpha', label: 'Alpha', image: '/six-star-icons/Alpha.webp' };
  const eventBanner: TierItem = { id: 'event:pyrite', kind: 'events', rarity: 0, operator: 'Pyrite', name: 'Operation Pyrite', label: 'Operation Pyrite', image: '/event-poster/Pyrite.webp' };
  const modeWebp: TierItem = { id: 'mode:ra', kind: 'gamemodes', rarity: 0, operator: 'RA', name: 'Reclamation Algorithm', label: 'Reclamation Algorithm', image: '/mode-marks/reclamation-algorithm.webp' };
  const modeSvg: TierItem = { id: 'mode:paradox', kind: 'gamemodes', rarity: 0, operator: 'Paradox', name: 'Paradox Simulation', label: 'Paradox Simulation', image: '/mode-marks/paradox-simulation.svg' };

  assert.equal(isWideTile(squareOp), false);
  assert.equal(isWideTile(eventBanner), true);
  assert.equal(isWideTile(modeWebp), true);
  assert.equal(isModeMark(eventBanner), false);
  assert.equal(isModeMark(modeWebp), true);
  assert.equal(isModeMark(modeSvg), true);
  assert.equal(isSvgMark(modeWebp), false);
  assert.equal(isSvgMark(modeSvg), true);

  // At 90px row height, square is 90x90 and 16:9 wide is 160x90.
  assert.equal(tileWidthForHeight(squareOp, 90), 90);
  assert.equal(tileWidthForHeight(eventBanner, 90), 160);

  // Wrapping in a 300px wide row with 6px gap:
  // Line 1: squareOp (90) + gap (6) + eventBanner (160) = 256px (fits); next modeWebp (160) wraps.
  // Line 2: modeWebp (160) + gap (6) + squareOp (90) = 256px (fits); next modeSvg (160) wraps.
  // Line 3: modeSvg (160).
  const lines = layoutTileLines([squareOp, eventBanner, modeWebp, squareOp, modeSvg], 90, 300, 6);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[0].items.map((e) => [e.x, e.width, e.height]), [[0, 90, 90], [96, 160, 90]]);
  assert.equal(lines[0].width, 256);
  assert.deepEqual(lines[1].items.map((e) => [e.x, e.width, e.height]), [[0, 160, 90], [166, 90, 90]]);
  assert.deepEqual(lines[2].items.map((e) => [e.x, e.width, e.height]), [[0, 160, 90]]);

  // Narrow cell clamps wide tile width and preserves 16:9 height proportionally.
  const narrow = layoutTileLines([eventBanner], 90, 128, 6);
  assert.equal(narrow.length, 1);
  assert.deepEqual([narrow[0].items[0].width, narrow[0].items[0].height], [128, 72]);
  assert.deepEqual(layoutTileLines([], 90, 300, 6), []);
});

test('ensureGameRarities prevents empty operator pools on game switch and makerEyebrow swaps organization prefix', () => {
  // Switching to Endfield preserves active 6/5/4 rarities, and restores [6, 5, 4] when none are active.
  assert.deepEqual(ensureGameRarities('endfield', [6, 5]), [6, 5]);
  assert.deepEqual(ensureGameRarities('endfield', []), [6, 5, 4]);
  assert.deepEqual(ensureGameRarities('endfield', [3, 2, 1]), [6, 5, 4]);
  // Switching to Arknights preserves active rarities, and restores [6, 5] when empty.
  assert.deepEqual(ensureGameRarities('arknights', [6, 4]), [6, 4]);
  assert.deepEqual(ensureGameRarities('arknights', []), [6, 5]);

  // Eyebrow swaps only the organization prefix while preserving localized section labels.
  assert.equal(makerEyebrow('Rhodes Island // Community', 'arknights'), 'Rhodes Island // Community');
  assert.equal(makerEyebrow('Rhodes Island // Community', 'endfield'), 'Endfield Industries // Community');
  assert.equal(makerEyebrow('ロドス・アイランド // コミュニティ', 'endfield'), 'Endfield Industries // コミュニティ');
});
