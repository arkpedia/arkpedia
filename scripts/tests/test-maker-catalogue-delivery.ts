import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { restorePageProps } from '@/lib/content/pageRows';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getBaseSkillIconPath, getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { catalogueItems, TIER_KINDS, TIER_RARITIES, type TierCatalogue, type TierCatalogueOperator } from '@/lib/tier-list/catalogue';
import { chartPlaced, chartPool, defaultChart, parseChart, placeInCell } from '@/lib/tier-list/chart';
import { decodeChart, encodeChart } from '@/lib/tier-list/chartShare';
import { encodeMakerProps, restoreMakerProps } from '@/lib/tier-list/makerPageData';
import { chartQuizPool, quizPool, scoreChartQuiz, scoreQuiz } from '@/lib/tier-list/quiz';
import { decodeTierList, encodeTierList, sharePayload } from '@/lib/tier-list/share';
import { defaultTierList, parseTierList, placeItems, poolItems } from '@/lib/tier-list/state';

function freeze<T>(input: T): T {
  if (input && typeof input === 'object') {
    for (const value of Object.values(input)) freeze(value);
    Object.freeze(input);
  }
  return input;
}

function roundTrip(catalogue: TierCatalogue) {
  const source = freeze({ catalogue, __contentRelease: { release: 'catalogue', assets: { icons: 'v1' } } });
  const text = JSON.stringify(source);
  const payload = JSON.stringify(encodeMakerProps(source));
  const wire = freeze(JSON.parse(payload));
  const read = () => restorePageProps({ restorePageProps: restoreMakerProps }, wire);
  const result = read();
  assert.ok(JSON.stringify(result) === text, 'retain every field, item and key in order');
  assert.ok(JSON.stringify(read()) === text, 'a second navigation reads the same cached catalogue');
  assert.ok(JSON.stringify(wire) === payload);
  return { wire, items: catalogueItems(result.catalogue), bytes: Buffer.byteLength(payload) };
}

function sample(): TierCatalogue {
  const operators = Array.from({ length: 54 }, (_, i): TierCatalogueOperator => {
    const id = 'char_' + i + '_test', rarity = i % 6 + 1, name = i === 5 ? 'Étoile' : 'Sample ' + i;
    return {
      id, name, rarity, icon: !i ? null : i === 1 ? '/custom.webp' : getOperatorIconPath({ name, rarity }),
      art: ['Base', 'Elite 2'],
      skins: Array.from({ length: Math.floor(i / 6) % 3 }, (_, j) => [id + '@skin#0' + j, 'Outfit ' + j]),
      skills: Array.from({ length: Math.floor(i / 18) }, (_, j) => [j + 1, 'Action ' + j]),
      baseSkills: [['buff[0001]', 'Basic'], ['buff[01]', 'Advanced', getBaseSkillIconPath(name, { name: 'AdvancedReplacesBasic' })!]],
    };
  });
  operators[4].baseSkills = [];
  operators[7].skins[0][2] = '/other.webp';
  operators[8].skins[0][0] = 'alternate';
  operators[18].skills[0][2] = '/%zz.webp';
  operators[19].skills[0][2] = getSkillIconPath(operators[19].name, 'Unedited')!;
  operators[20].skills[0][0] = 3;
  Object.assign(operators[30], { future: null });
  const poster = '/event-poster/[Side Story] Example 2.webp';
  return {
    operators,
    enemies: [['dragons_guard', "Dragon's Guard"], ['dragons_guard_enemy_01', "Dragon's Guard"],
      ['variant', "Elite Dragon's Guard"], ['other', '雪', '/other.webp']],
    factions: ['A | B', '^3', '==', '~0', 'Longer $&', 'Elite Longer $&', 'Duplicate', 'Duplicate'],
    stories: [['episode', 'Example #2', '/event-poster/' + encodeURIComponent(poster.slice('/event-poster/'.length))], ['solo', 'Solo']],
    archetypes: ['Guard'], npcs: ['雪'], gamemodes: [['mode', 'Mode', poster]],
    events: [['example-2', 'Example #2', poster], ['alternate', 'Example #2', '/different.webp']],
    efOperators: [['chr_1', 'Alpha', 6]], efPreviews: true, efBosses: [['boss', 'Boss']],
    efMusic: [['endfield-abcdefghijk', 'One', 'Snow', 'endfield-snow_cover.webp'],
      ['endfield-lmnopqrstuv', 'Two', 'Snow', 'endfield-snow_cover.webp'], ['endfield-0123456789_', 'Two', 'Snow', 'other.webp']],
    efPatches: [['1.0', '1.0', 'Day', '/endfield/patches/1.0-day.webp']],
    efStories: [['first', 'First', '/endfield/stories/first.webp']], efCharStories: [['story-alpha', 'Alpha', '/endfield/events/arrival.webp', 'Arrival']],
    efGamemodes: [['alphas-mode', "Alpha's Mode"], ['special', 'Mode', '/art.webp']], efMaps: [['map', 'Map']],
  };
}

test('both maker editions preserve wider indices, raw artwork, literal rows, titles and future fields', () => {
  const catalogue = sample();
  Object.assign(catalogue, { future: [null, { flag: false }] });
  const { wire, items } = roundTrip(catalogue);
  assert.equal(wire.__makerRows, 2);
  assert.ok(wire.catalogue.operators.shapes.length > 36);
  assert.deepEqual(items, catalogueItems(catalogue));
  const other = sample();
  other.efMusic!.push(['external', 'One', 'Snow', 'endfield-snow_cover.webp']);
  other.npcs = [];
  other.factions = [''];
  assert.equal(roundTrip(other).wire.__makerRows, 2);
  const older = sample();
  delete older.efMusic;
  assert.equal(roundTrip(older).wire.__makerRows, true);
  const future = sample();
  Object.assign(future.efPatches![0], { 4: 'additional value' });
  assert.equal(roundTrip(future).wire.__makerRows, true, 'incompatible tuples keep the older representation');
});

test('both makers keep searches, imports and links using all 21 categories', async () => {
  const source = sample();
  const { items } = roundTrip(source);
  const previous = catalogueItems(source);
  const selected = TIER_KINDS.map(kind => previous.find(item => item.kind === kind)!.id);
  const ids = new Set(items.map(item => item.id));
  const list = defaultTierList(), chart = defaultChart();
  for (const kind of TIER_KINDS) {
    const filter = { kinds: [kind], rarities: [...TIER_RARITIES] };
    const expected = previous.filter(item => item.kind === kind);
    assert.deepEqual(poolItems(items, { ...list, ...filter }), expected);
    assert.deepEqual(chartPool(items, { ...chart, ...filter }), expected);
  }
  assert.deepEqual(poolItems(items, list).filter(item => matchesSearch(item.name, 'etoile')).map(item => item.id), ['op:char_5_test']);
  const tier = placeItems(list, selected, list.rows[0].id);
  const grid = placeInCell(chart, selected, 2);
  assert.deepEqual(parseTierList(JSON.stringify(tier))?.rows[0].items, selected);
  assert.deepEqual(chartPlaced(parseChart(JSON.stringify(grid))!), selected);
  for (const mode of ['full', 'template', 'quiz'] as const) {
    const rows = await decodeTierList(sharePayload('#list=' + await encodeTierList(tier, mode))!);
    const cells = await decodeChart(sharePayload('#chart=' + await encodeChart(grid, mode), 'chart')!);
    assert.ok(rows && cells && rows.mode === mode && cells.mode === mode);
    assert.deepEqual(rows.state.rows.flatMap(row => row.items), mode === 'full' ? selected : []);
    assert.deepEqual(chartPlaced(cells.state), mode === 'full' ? selected : []);
    if (mode !== 'quiz') continue;
    assert.ok(rows.solution && cells.solution);
    const expected = previous.filter(item => selected.includes(item.id));
    assert.deepEqual(quizPool(items, rows.state, rows.solution), expected);
    assert.deepEqual(chartQuizPool(items, cells.state, cells.solution), expected);
    const known = (id: string) => ids.has(id);
    for (const score of [scoreQuiz(tier, rows.solution, known), scoreChartQuiz(grid, cells.solution, known)]) {
      assert.equal(score.total, TIER_KINDS.length);
      assert.equal(score.percent, 100);
    }
  }
});

test('new operators, enemies and tracks add only their own rows to the generated catalogue', t => {
  const file = 'data/tier-list-catalogue.json';
  if (!existsSync(file)) return t.skip('requires generate:public');
  const source = JSON.parse(readFileSync(file, 'utf8')) as TierCatalogue;
  const grown = structuredClone(source);
  const examples = source.operators.filter(op => op.skins.length && op.skills.length > 1 && op.baseSkills.length > 1);
  for (let i = 0; i < 16; i++) {
    const row = structuredClone(examples[i]);
    row.id = 'char_' + (8000 + i) + '_sample';
    row.name += ' ' + i;
    row.icon = '/custom.webp';
    for (const skin of row.skins) skin[0] = row.id + '@' + skin[0].split('@')[1];
    for (const item of [...row.skins, ...row.skills, ...row.baseSkills]) item[1] += ' ' + i;
    grown.operators.push(row);
  }
  for (let i = 0; i < 60; i++) {
    const name = source.enemies![i * 7][1] + ' ' + (i + 20);
    grown.enemies!.push([name.match(/[a-zA-Z0-9]+/g)!.join('_').toLowerCase(), name]);
  }
  for (let i = 0; i < 24; i++) {
    const [, title, album, cover] = source.efMusic![i * 3];
    grown.efMusic!.push(['endfield-X' + String(i).padStart(10, '0'), title + ' ' + i, album, cover]);
  }
  const original = roundTrip(source), expanded = roundTrip(grown);
  assert.equal(original.wire.__makerRows, 2);
  assert.equal(expanded.wire.__makerRows, 2);
  assert.ok(expanded.bytes - original.bytes < 8192, 'four rounds of additions fit within 8 KiB');
});
