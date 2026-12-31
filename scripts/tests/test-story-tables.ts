import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error Plain JavaScript pipeline module.
import { libraryFromTables, releasedOnGlobal, compareEntries } from '../lib/story-library-from-tables.mjs';
// @ts-expect-error Plain JavaScript pipeline module.
import { importStoryTables } from '../imports/import-story-tables.mjs';
// @ts-expect-error Plain JavaScript reader adapter.
import { timoLibrary } from '../lib/timo-library.mjs';

/*
 * The tables a game patch ships, small but complete enough for the stage's checks: 320 operators,
 * each with a record and a module, 40 side stories, 10 vignettes and 20 main chapters. What Timo
 * published is what its own rules (timoLibrary) make of the same tables, so a group the published
 * library lacks is one a patch added after Timo's catalogue was last read.
 */
const NOW = Date.parse('2026-12-07T00:00:00Z');
const PAST = Date.parse('2026-01-01T00:00:00Z') / 1000;
const rows = (id: string, n: number) => Array.from({ length: n }, (_, i) => ({ storyTxt: `activities/${id}/level_${id}_${i}`, storyCode: `${id}-${i}`, storyName: `Part ${i}`, avgTag: i % 2 ? 'After Operation' : 'Before Operation', storySort: i }));

function tables() {
  const characters: Record<string, any> = {}, review: Record<string, any> = {}, equipDict: Record<string, any> = {}, charEquip: Record<string, string[]> = {};
  for (let n = 0; n < 320; n++) {
    const id = `char_${100 + n}_op${n}`;
    characters[id] = { name: `Operator ${String(n).padStart(3, '0')}`, appellation: `Op${n}`, isNotObtainable: false };
    review[`story_op${n}_set_1`] = { name: `Record ${n}`, entryType: 'NONE', startTime: 0, infoUnlockDatas: [{ storyTxt: `obt/memory/story_op${n}_set_1`, storyCode: '', storyName: `Memory ${n}`, avgTag: '' }] };
    charEquip[id] = [`uniequip_001_op${n}`, `uniequip_002_op${n}`];
    equipDict[`uniequip_002_op${n}`] = { charId: id, typeName1: 'ABC', typeName2: 'X', uniEquipName: `Module ${n}` };
  }
  for (let n = 0; n < 40; n++) review[`act${n}side`] = { name: `Side ${n}`, entryType: 'ACTIVITY', startTime: PAST, infoUnlockDatas: rows(`act${n}side`, 4) };
  for (let n = 0; n < 10; n++) review[`act${n}mini`] = { name: `Vignette ${n}`, entryType: 'MINI_ACTIVITY', startTime: PAST, infoUnlockDatas: rows(`act${n}mini`, 2) };
  for (let n = 0; n < 20; n++) review[`main_${n}`] = { name: `Chapter ${n}`, entryType: 'MAINLINE', startTime: PAST, infoUnlockDatas: rows(`main_${n}`, 6) };
  return { review, characters, uniequip: { charEquip, equipDict } };
}
const operators = (t: ReturnType<typeof tables>) => new Map(Object.keys(t.characters).map(id => [id, { internalName: id, characterInfo: { 'Release Date': '2025/01/01' } }]));
function published(t: ReturnType<typeof tables>, without: string[] = []) {
  const ops = Object.fromEntries(Object.entries(t.characters).map(([id, c]) => [id, [c.name, c.appellation]]));
  const { entries, chapters } = timoLibrary({ review: t.review, ops, equip: t.uniequip });
  const gone = new Set(without);
  return { entries: entries.filter((e: any) => !gone.has(e.id)), chapters: Object.fromEntries(Object.entries(chapters).filter(([id]) => !gone.has(id))) };
}

test('a group Timo has not listed is added in its place; a story chapter links to its start, a record or module brings its section', () => {
  const t = tables();
  const full = published(t);
  const missing = ['act39side', 'main_19', 'story_op7_set_1', 'uniequip_002_op8'];
  const result = libraryFromTables(published(t, missing), t, operators(t), NOW);
  assert.deepEqual(result.added.map((e: any) => e.id).sort(), [...missing].sort());
  assert.equal(result.mismatched.length, 0);
  // The same order Timo's own library has.
  assert.deepEqual(result.entries.map((e: any) => e.id), full.entries.map((e: any) => e.id));
  for (const id of ['act39side', 'main_19']) {
    assert.equal(result.chapters[id], undefined, `${id}: the reader's section numbers are not the tables'`);
    assert.equal(result.entries.find((e: any) => e.id === id).url, `https://arknights.timo.beer/story.html#${id.startsWith('main') ? 'main' : 'side'}&${id}&0`);
  }
  for (const id of ['story_op7_set_1', 'uniequip_002_op8']) assert.deepEqual(result.chapters[id], full.chapters[id]);
  assert.ok(result.added.every((e: any) => e.from === 'tables'));
});

test('nothing missing changes nothing, and last run\'s additions are recomputed rather than kept as Timo\'s', () => {
  const t = tables();
  const full = published(t);
  const quiet = libraryFromTables(full, t, operators(t), NOW);
  assert.deepEqual(quiet.added, []);
  assert.equal(JSON.stringify(quiet.entries), JSON.stringify(full.entries));
  assert.equal(JSON.stringify(quiet.chapters), JSON.stringify(full.chapters));
  // Yesterday added story_op7_set_1; tonight the operator is withdrawn from the tables' release (a
  // record not yet on Global): it goes, because it was never Timo's.
  const yesterday = libraryFromTables(published(t, ['story_op7_set_1']), t, operators(t), NOW);
  const ops = operators(t);
  ops.set('char_107_op7', { internalName: 'char_107_op7', releaseEstimate: '2027/01/01' } as any);
  const tonight = libraryFromTables({ entries: yesterday.entries, chapters: yesterday.chapters }, t, ops, NOW);
  assert.ok(!tonight.entries.some((e: any) => e.id === 'story_op7_set_1'));
  assert.equal(tonight.chapters.story_op7_set_1, undefined);
});

test('not yet released, not obtainable, or not a story the reader shows: not added', () => {
  const t = tables();
  t.review.act40side = { name: 'Next event', entryType: 'ACTIVITY', startTime: NOW / 1000 + 86_400, infoUnlockDatas: rows('act40side', 2) };
  t.review.act41side = { name: 'Odd group', entryType: 'NONE', startTime: PAST, infoUnlockDatas: rows('act41side', 2) };
  t.characters.char_900_temp = { name: 'Reserve', appellation: '', isNotObtainable: true };
  t.review.story_temp_set_1 = { name: 'Temp', entryType: 'NONE', startTime: 0, infoUnlockDatas: [{ storyTxt: 'obt/memory/story_temp_set_1', storyName: 'Temp', storyCode: '', avgTag: '' }] };
  t.uniequip.charEquip.char_900_temp = ['uniequip_001_temp', 'uniequip_002_temp'];
  t.uniequip.equipDict.uniequip_002_temp = { charId: 'char_900_temp', typeName1: 'TMP', typeName2: 'X', uniEquipName: 'Temp' };
  t.characters.char_901_soon = { name: 'Soon', appellation: '', isNotObtainable: false };
  t.uniequip.charEquip.char_901_soon = ['uniequip_001_soon', 'uniequip_002_soon'];
  t.uniequip.equipDict.uniequip_002_soon = { charId: 'char_901_soon', typeName1: 'SON', typeName2: 'X', uniEquipName: 'Soon' };
  const ops = operators(t);
  ops.set('char_901_soon', { internalName: 'char_901_soon', characterInfo: { 'Release Date': '2026/12/06' } } as any);
  const result = libraryFromTables(published(tables()), t, ops, NOW);
  assert.deepEqual(result.added.map((e: any) => e.id), []);
  assert.ok(libraryFromTables(published(tables()), t, ops, NOW + 2 * 86_400_000).added.some((e: any) => e.id === 'uniequip_002_soon'), 'two days after its release date');
});

test("tables that no longer reproduce Timo's library, or are cut short, change nothing", () => {
  const t = tables();
  const renamed = published(t);
  renamed.entries = renamed.entries.map((e: any) => e.category === 'record' ? { ...e, title: `${e.title}!` } : e);
  assert.throws(() => libraryFromTables(renamed, t, operators(t), NOW), /reproduce Timo's library for only/);
  const short = tables();
  short.review = Object.fromEntries(Object.entries(short.review).filter(([id]) => !id.startsWith('main_')));
  assert.throws(() => libraryFromTables(published(t), short, operators(t), NOW), /story_review_table is incomplete/);
  assert.throws(() => libraryFromTables({ entries: [], chapters: {} }, t, operators(t), NOW), /No complete story library/);
});

test('release dates: exact instants, two days past a date, never an estimate or a future flag', () => {
  assert.equal(releasedOnGlobal({ releaseAt: '2026-12-06T10:00:00Z' }, NOW), true);
  assert.equal(releasedOnGlobal({ releaseAt: '2026-12-08T10:00:00Z' }, NOW), false);
  assert.equal(releasedOnGlobal({ characterInfo: { 'Release Date': '2026/12/04' } }, NOW), true);
  assert.equal(releasedOnGlobal({ characterInfo: { 'Release Date': '2026/12/06' } }, NOW), false);
  assert.equal(releasedOnGlobal({ releaseEstimate: '2025/01/01' }, NOW), false);
  assert.equal(releasedOnGlobal({ isFuture: true, characterInfo: { 'Release Date': '2025/01/01' } }, NOW), false);
  assert.equal(releasedOnGlobal(undefined, NOW), false);
  assert.ok(compareEntries({ id: 'main_2', category: 'main', title: '' }, { id: 'main_10', category: 'main', title: '' }) < 0);
});

test('the stage writes the library only when it changes, and reports a chapter linked at its start', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-tables-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tb = tables();
  const excel = path.join(root, 'en/en/gamedata/excel');
  fs.mkdirSync(excel, { recursive: true });
  fs.writeFileSync(path.join(excel, 'story_review_table.json'), JSON.stringify(tb.review));
  fs.writeFileSync(path.join(excel, 'character_table.json'), JSON.stringify(tb.characters));
  fs.writeFileSync(path.join(excel, 'uniequip_table.json'), JSON.stringify(tb.uniequip));
  fs.mkdirSync(path.join(root, 'data/operators-6star'), { recursive: true });
  for (const [id] of operators(tb)) fs.writeFileSync(path.join(root, 'data/operators-6star', `${id}.json`), JSON.stringify({ internalName: id, characterInfo: { 'Release Date': '2025/01/01' } }));
  const lib = published(tb, ['act39side']);
  const libraryText = `${JSON.stringify({ source: 'https://arknights.timo.beer/json/catalog.en.json', entries: lib.entries })}\n`;
  const chaptersText = `${JSON.stringify({ about: 'x', source: 'y', completeLibrary: true, chapters: lib.chapters })}\n`;
  fs.writeFileSync(path.join(root, 'data/story-library.json'), libraryText);
  fs.writeFileSync(path.join(root, 'data/story-chapters.json'), chaptersText);
  importStoryTables({ root, en: path.join(root, 'en'), now: NOW });
  const after = JSON.parse(fs.readFileSync(path.join(root, 'data/story-library.json'), 'utf8'));
  assert.equal(after.source, 'https://arknights.timo.beer/json/catalog.en.json');
  assert.ok(after.entries.some((e: any) => e.id === 'act39side' && e.from === 'tables'));
  assert.equal(fs.readFileSync(path.join(root, 'data/story-chapters.json'), 'utf8'), chaptersText, 'a side story brings no sections');
  const holds = JSON.parse(fs.readFileSync(path.join(root, 'data/quarantine.json'), 'utf8')).entries;
  assert.deepEqual(holds.map((h: any) => [h.stage, h.key, h.action]), [['story-tables', 'story-table:act39side', 'published-partial']]);
  // A second night: the same bytes.
  const text = fs.readFileSync(path.join(root, 'data/story-library.json'), 'utf8');
  importStoryTables({ root, en: path.join(root, 'en'), now: NOW });
  assert.equal(fs.readFileSync(path.join(root, 'data/story-library.json'), 'utf8'), text);
});


test('external refreshes and game table merges preserve native IS scripts and links, even on ID collisions', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-rogue-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tb = tables();
  const ops = Object.fromEntries(Object.entries(tb.characters).map(([id, c]) => [id, [c.name, c.appellation]]));
  const catalog = {
    review: tb.review, ops, equip: tb.uniequip,
    rogue: { topics: { rogue_6: { name: 'Partial story' } }, details: { rogue_6: { endings: { ending_1: { name: 'Ending' } } } } },
    extras: { extra: { name: 'An extra', scripts: [{ txt: 'extra/entry', kind: 'intro' }] } },
    sandbox: { basicInfo: { sandbox_1: { topicName: 'A season' } } }, storyKeys: ['Obt/SandboxPerm/sandbox_1/sandbox_1_entry'],
  };
  const entries = ['rogue_6', 'rogue_6_month_team_1'].map(id => ({ id, title: id, category:'rogue', from:'tables', url: '/story/read?chapter=' + id }));
  const chapters = { rogue_6:[[0, '', 'Prologue', ''], [1, '', 'Ending', '']], rogue_6_month_team_1:[[0, '', 'Floor 1', '']] };
  fs.mkdirSync(path.join(root, 'data'));
  const write = (name: string, value: unknown) => fs.writeFileSync(path.join(root, name), JSON.stringify(value));
  write('data/story-library.json', { entries });
  write('data/story-chapters.json', { chapters });
  write('catalog.json', catalog);
  execFileSync(process.execPath, [path.resolve('scripts/imports/refresh-story-chapters.mjs')], {
    cwd:root, env:{ ...process.env, ARKPEDIA_STORY_CATALOG:path.join(root, 'catalog.json') },
  });
  const read = (name: string) => JSON.parse(fs.readFileSync(path.join(root, 'data', name), 'utf8'));
  const current = { entries:read('story-library.json').entries, chapters:read('story-chapters.json').chapters };
  for (const library of [current, libraryFromTables(current, tb, operators(tb), NOW)]) {
    assert.deepEqual(library.entries.filter((e: { id:string }) => e.id.startsWith('rogue_6')), entries);
    assert.deepEqual(library.chapters.rogue_6, chapters.rogue_6);
    assert.deepEqual(library.chapters.rogue_6_month_team_1, chapters.rogue_6_month_team_1);
  }
});
