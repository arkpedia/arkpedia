import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { guideDocument, guideLines, guideTextKey, guideTranslationLines, missingOperators, namedOperators, translationProblem, validGuideTextKey } from '../../lib/i18n/guideText';
import { guideDraftProblems, guideKeysInForce, guideRoster, guideTranslationStates, sourceOfficialName, type GuideDraftFile } from '../../lib/i18n/guideDrafts';
import { ENGLISH_CLIENT_LANGUAGES, KEPT_WHEN_MEANT, readGameTerms, termProblems } from '../../lib/i18n/gameTerms';
import { currentGuideTranslations, guideDrafts, guideSources, draftEditsFor, draftEditsForAll, editedExplanations } from '../../lib/i18n/guideDraftPacks';
import { contentTranslationCounts, contentTranslationsMissing, readContentTranslations, readGuideLineStates, saveContentTranslations } from '../../lib/i18n/guideTextStore';
import { readerGuideText } from '../../lib/i18n/guideReader';
import { addLanguage, removeLanguage, updateLanguage, readLanguage } from '../../lib/i18n/languageStore';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import type { OfficialNamesSource } from '../../lib/i18n/officialRecordNames';

/** The account database as the stores use it, on the real migrations, with D1's foreign keys. */
function database(migrations = ['0026_operator_guides', '0037_navigation_settings', '0043_site_languages', '0044_content_translations']) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const name of migrations) sqlite.exec(fs.readFileSync(`migrations/accounts/${name}.sql`, 'utf8'));
  const statement = (sql: string, values: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    run: () => sqlite.prepare(sql).all(...values),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(each => ({ results: each.run() }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  return { sqlite, db: db as unknown as D1Database };
}

const japanese = { code: 'ja', name: 'Japanese', nativeName: '日本語' };

test('a guide line is filed under its field and the very English it translates', () => {
  const lines = guideLines([
    { recommendation: [{ explanation: '  Core skill. ' }, { explanation: 'Core skill.' }, { explanation: null }] },
    { recommendation: null },
    { recommendation: [{ explanation: 'Core skill.' }] },
  ]);
  assert.deepEqual(lines.map(line => [line.field, line.english]), [['s1', 'Core skill.'], ['s3', 'Core skill.']], 'trimmed, one per field and English');
  assert.equal(lines[0].key, guideTextKey('s1', 'Core skill.'));
  assert.notEqual(lines[0].key, lines[1].key, 'the same words under another skill are another line');
  assert.notEqual(guideTextKey('s1', 'Core skill.'), guideTextKey('s1', 'Core skill!'), 'changed English, another key: the old translation is never shown for it');
  assert.ok(validGuideTextKey(lines[0].key));
  assert.ok(!validGuideTextKey('s1:../x') && !validGuideTextKey('video:abc'));
  // Admin's English in force: the fields' values, edits included, in skill order.
  const fields = [
    { key: 's2', title: 'Skill 2 · B', value: { kind: 'mastery', entries: [{ explanation: 'Edited.' }] } },
    { key: 'video:x', title: 'Guide', value: { kind: 'video' } },
    { key: 's1', title: 'Skill 1 · A', value: { kind: 'mastery', entries: [] } },
  ];
  const stored = { key: guideTextKey('s2', 'Edited.'), source: 'Edited.', value: '編集済み。', origin: 'manual' as const, reviewed: true };
  assert.deepEqual(guideTranslationLines(fields, [stored]).map(line => [line.field, line.title, line.english, line.translation?.value]), [['s2', 'Skill 2 · B', 'Edited.', '編集済み。']]);
});

test('a translation keeps every number its English states', () => {
  assert.equal(translationProblem('Use S3 at M3 for 40% more.', 'S3を特化3で使うと40%増える。'), null);
  assert.equal(translationProblem('Lasts 2.5 seconds.', '２．５秒続く。'), null, 'full-width digits are the same numbers');
  assert.match(translationProblem('Hits 2 targets, then 3.', '2体に当たる。') ?? '', /leaves out 3/);
  assert.match(translationProblem('Hits 2 targets twice: 2 and 2.', '2体に2回当たる。') ?? '', /leaves out 2/, 'each mention counts');
  assert.match(translationProblem('x', '  ') ?? '', /empty/);
  assert.match(translationProblem('x', 'y'.repeat(5001)) ?? '', /longer/);
});

test('the names check reads an alter as itself and accepts the client\'s name', () => {
  const official: Record<string, string> = { Lappland: 'ラップランド', 'Lappland the Decadenza': '荒蕪ラップランド', Silence: 'サイレンス', 'Silence the Paradigmatic': '淬羽サイレンス' };
  const roster = guideRoster(['Lappland', 'Lappland the Decadenza', 'Silence', 'Silence the Paradigmatic', 'May', 'Texas'], english => official[english]);
  assert.deepEqual(namedOperators('Pair Lappland the Decadenza with Texas.', roster).map(op => op.english), ['Lappland the Decadenza', 'Texas'], 'the alter, never also its base');
  assert.deepEqual(missingOperators('Pair Lappland the Decadenza with Texas.', '荒蕪ラップランドとTexasを組む。', roster), []);
  assert.deepEqual(missingOperators('Pair Lappland the Decadenza with Texas.', 'ラップランドと組む。', roster), ['Lappland the Decadenza', 'Texas'], 'the base\'s name is not the alter\'s');
  assert.deepEqual(missingOperators('Silence Skill 2 is stronger.', '淬羽サイレンスのスキル2は強い。', roster), [], 'the base\'s name in an alter\'s guide may mean the alter');
  assert.deepEqual(namedOperators('May be used early.', roster), [], '"May" here is a word');
  assert.deepEqual(namedOperators("Camouflages W'isadel.", guideRoster(['W', "Kal'tsit"], () => undefined)), [], 'an apostrophe is part of a name');
  assert.deepEqual(namedOperators("Pair Kal'tsit with W.", guideRoster(['W', "Kal'tsit"], () => undefined)).map(op => op.english), ["Kal'tsit", 'W']);
  assert.deepEqual(namedOperators("Horn's best skill, and W's.", guideRoster(['W', 'Horn'], () => undefined)).map(op => op.english), ['Horn', 'W'], 'a possessive names the operator');
  assert.deepEqual(guideRoster(['Ash'], () => undefined)[0].names, ['Ash'], 'no client name: the English one');
});

/* The AI drafts shipped with the app, held to the English they were made from. */
test('every shipped guide draft fits its English', () => {
  const dir = 'lib/i18n/guide-drafts';
  const sources = JSON.parse(fs.readFileSync(path.join(dir, 'sources.json'), 'utf8')) as GuideDraftFile;
  for (const [id, lines] of Object.entries(sources)) {
    assert.match(id, /^[a-z0-9_]+$/i);
    for (const [key, english] of Object.entries(lines)) assert.equal(guideTextKey(key.split(':')[0], english), key, `${id} ${key}: the key is its English's`);
  }
  // The client's names are in the data from the official-names stage on; without them an
  // official name cannot be told apart, so the names check waits for them.
  const names = fs.existsSync('data/official-names.json') ? JSON.parse(fs.readFileSync('data/official-names.json', 'utf8')) as OfficialNamesSource : null;
  const sites = getAllOperators().map(op => op.name);
  const drafted = STARTER_LANGUAGES.filter(lang => fs.existsSync(path.join(dir, `${lang}.json`)));
  assert.deepEqual(drafted, [...STARTER_LANGUAGES], 'every starter language ships drafts: guideDraftPacks.ts fails loudly when it cannot read them');
  for (const lang of drafted) {
    const drafts = JSON.parse(fs.readFileSync(path.join(dir, `${lang}.json`), 'utf8')) as GuideDraftFile;
    assert.deepEqual(guideDraftProblems(sources, drafts, names ? guideRoster(sites, sourceOfficialName(names, lang)) : null), [], `${lang}: run scripts/i18n/check-guide-drafts.ts ${lang}`);
  }
  for (const file of fs.readdirSync(dir)) assert.ok(file === 'sources.json' || file === 'operators.json' || STARTER_LANGUAGES.includes(file.replace(/\.json$/, '')), `${file}: drafts only for a starter language`);
  // Not a failure: the records' guides move with the data, and Admin shows a line with no draft as untranslated.
  const current = Object.fromEntries(getAllOperators().filter(op => op.internalName).map(op => [op.internalName!, guideLines(getSkillList(op))]));
  const behind = Object.entries(current).flatMap(([id, lines]) => lines.filter(line => !sources[id]?.[line.key]));
  if (behind.length) console.log(`${behind.length} guide lines in the records have no draft source: run scripts/i18n/export-guide-sources.ts and draft them`);
});

test('guide terminology follows the English client without treating game modes as Modules', async () => {
  const sources = await guideSources();
  const glossary = readGameTerms();
  for (const lang of ENGLISH_CLIENT_LANGUAGES) {
    const drafts = (await guideDrafts(lang))!;
    for (const [id, lines] of Object.entries(drafts)) {
      for (const [key, value] of Object.entries(lines)) {
        const english = sources[id][key];
        const context = lang + ' ' + id + ' ' + key;
        if (lang === 'de' && /\bmodule\b/i.test(english)) assert.match(value, /\bModule\b/, context);
        if (!glossary) continue;
        const issues = termProblems(english, value, lang, glossary, 'game', {}).filter(issue =>
          !KEPT_WHEN_MEANT.has(issue.id) || (issue.id === 'block' && /block count|\d+ block/i.test(english)));
        assert.deepEqual(issues, [], context);
      }
    }
  }
  const german = (await guideDrafts('de'))!;
  const angelina = german.char_291_aglina['s3:2eyh142qssh'];
  assert.match(angelina, /Spielmodi wie Integrated Strategies/);
  assert.doesNotMatch(angelina, /\bModi\b|Module/);
});

test('guides use player terms even where the English uses a verb or a different grammatical form', async () => {
  const spanish = (await guideDrafts('es'))!;
  assert.match(spanish.char_010_chen['s2:j7mrb1v2s'], /maestría/i);
  const german = (await guideDrafts('de'))!;
  assert.match(german.char_1031_slent2['s2:11bilqevpm'], /Mastery/);
  assert.match(german.char_4116_blkkgt['s3:1gjpisueoev'], /Erschrecken/);
  assert.doesNotMatch(german.char_4116_blkkgt['s3:1gjpisueoev'], /Furcht/);
  for (const [lang, unexpected] of [
    ['de', /\bMeisterschaft(?:en)?\b/i],
    ['pt-PT', /\bmaestrias?\b/i],
    ['pt-BR', /\bmestrias?\b/i],
    ['ru', /оперативник/i],
    ['vi', /cán sự/i],
  ] as const) {
    for (const [id, lines] of Object.entries((await guideDrafts(lang))!)) {
      for (const [key, line] of Object.entries(lines)) assert.doesNotMatch(line, unexpected, lang + ' ' + id + ' ' + key);
    }
  }
});

test('regional guides distinguish the Slow status from reduced movement speed and a deployable shield', async () => {
  for (const [lang, slow, shield] of [
    ['ja', '足止め', '機動防盾'], ['ko', '정지', '기동 방패'], ['zh-CN', '停顿', '机动盾牌'], ['zh-TW', '停頓', '機動盾牌'],
  ] as const) {
    const drafts = (await guideDrafts(lang))!;
    assert.ok(drafts.char_291_aglina['s2:y5qjab9525'].includes(slow), lang + ' Angelina applies Slow');
    assert.ok(!drafts.char_202_demkni['s3:1cwfvm9o0tu'].includes(slow), lang + ' Saria reduces movement speed');
    assert.ok(drafts.char_1034_jesca2['s3:2dh1bm515zv'].includes(shield), lang + ' Jessica uses her shield to aim');
  }
  assert.match((await guideDrafts('zh-TW'))!.char_180_amgoat['s2:clv8nddlh6'], /專精\s*1/);
});

test('regional guide refresh only follows an exact earlier unreviewed draft in both reader and editor', async () => {
  const { sqlite, db } = database();
  try {
    const lang = 'ja', id = 'char_291_aglina', key = 's2:y5qjab9525';
    const source = (await guideSources())[id][key];
    const drafts = (await guideDrafts(lang))!;
    const old = 'アンジェリーナのスキル2は、単体を長時間減速させる性能ではトップクラスですが、現在ではそれが本当に必要な場面はあまりありません。彼女を愛用したいなら特化しましょう。';
    const row = { document: guideDocument(id), key, source, value: old, reviewed: false, origin: 'ai' as const };
    const actor = 'editor@example.org';
    await addLanguage(db, japanese, actor, [], new Map());
    await updateLanguage(db, { ...(await readLanguage(db, lang))!, status: 'preview' }, actor);
    await saveContentTranslations(db, lang, [row], actor);
    const stored = await readContentTranslations(db, lang, row.document);
    assert.equal(currentGuideTranslations(lang, id, stored, drafts)[0].value, drafts[id][key]);
    assert.deepEqual(await readerGuideText(db, lang, id, true), { [key]: drafts[id][key] });
    assert.equal((await readContentTranslations(db, lang, row.document))[0].value, old);
    for (const keep of [{ ...row, source: 'Other English.' }, { ...row, value: old + '別案' }, { ...row, reviewed: true }, { ...row, origin: 'manual' as const }]) {
      assert.deepEqual(currentGuideTranslations(lang, id, [keep], drafts), [keep]);
    }
    assert.deepEqual(currentGuideTranslations(lang, id, [], drafts), []);
    assert.deepEqual(currentGuideTranslations('ko', id, [row], await guideDrafts('ko')), [row]);
  } finally { sqlite.close(); }
});

test('guide updates reach previously filled AI lines, preserving reviewed, edited and removed lines', async () => {
  const { sqlite, db } = database();
  try {
    const lang = 'de', id = 'char_291_aglina', key = 's3:2eyh142qssh';
    const source = (await guideSources())[id][key];
    const drafts = await guideDrafts(lang);
    const row = { document: guideDocument(id), key, source, value: 'Modi wie Integrated Strategies', reviewed: false, origin: 'ai' as const };
    const actor = 'editor@example.org';
    await addLanguage(db, { code: lang, name: 'German', nativeName: 'Deutsch' }, actor, [], new Map());
    await updateLanguage(db, { ...(await readLanguage(db, lang))!, status: 'preview' }, actor);
    await saveContentTranslations(db, lang, [row], actor);
    const read = () => readerGuideText(db, lang, id, true);
    assert.deepEqual(await read(), { [key]: drafts![id][key] });
    assert.equal((await readContentTranslations(db, lang, row.document))[0].value, row.value, 'reading never edits storage');
    assert.deepEqual(currentGuideTranslations(lang, id, [row], null), [row], 'unavailable pack');
    const stale = { ...row, source: 'Changed.' };
    assert.deepEqual(currentGuideTranslations(lang, id, [stale], drafts), [stale]);
    for (const pinned of [{ ...row, reviewed: true }, { ...row, origin: 'manual' as const }]) {
      await saveContentTranslations(db, lang, [pinned], actor);
      assert.deepEqual(await read(), { [key]: row.value });
    }
    await saveContentTranslations(db, lang, [{ ...row, value: null }], actor);
    assert.deepEqual(await read(), {});
  } finally { sqlite.close(); }
});

test('the store files lines per language and document, and Fill keeps what stands', async () => {
  const { sqlite, db } = database();
  try {
    const doc = guideDocument('char_002_amiya');
    const line = (english: string, value: string | null, extra = {}) => ({ document: doc, key: guideTextKey('s1', english), source: english, value, origin: 'manual' as const, reviewed: false, ...extra });
    assert.equal(await saveContentTranslations(db, 'ja', [line('A.', 'あ。')], 'editor@example.org'), null, 'no such language');
    await addLanguage(db, japanese, 'editor@example.org', [], new Map());
    assert.equal(await saveContentTranslations(db, 'ja', [line('A.', 'あ。'), line('B.', 'い。', { origin: 'ai' })], 'editor@example.org'), 2);
    assert.equal(await saveContentTranslations(db, 'ja', [line('A.', 'AI。', { origin: 'ai' }), line('C.', 'う。', { origin: 'ai' })], 'robot', { onlyNew: true }), 1, 'Fill lays only where nothing is stored');
    let rows = await readContentTranslations(db, 'ja', doc);
    assert.deepEqual(rows.map(row => [row.source, row.value, row.origin, row.reviewed]), [
      ['A.', 'あ。', 'manual', false], ['B.', 'い。', 'ai', false], ['C.', 'う。', 'ai', false],
    ].sort((a, b) => guideTextKey('s1', a[0] as string).localeCompare(guideTextKey('s1', b[0] as string))));
    await saveContentTranslations(db, 'ja', [line('A.', 'あ！', { reviewed: true }), line('B.', null)], 'editor@example.org');
    rows = await readContentTranslations(db, 'ja', doc);
    assert.deepEqual(rows.find(row => row.source === 'A.')?.value, 'あ！');
    assert.equal(rows.find(row => row.source === 'A.')?.reviewed, true);
    assert.ok(!rows.some(row => row.source === 'B.'), 'null removes');
    assert.deepEqual(await contentTranslationCounts(db, 'guide:'), { ja: { stored: 2, reviewed: 1 } });
    // The overview reads every guide line's state without its words.
    assert.deepEqual((await readGuideLineStates(db, 'ja')).map(row => [row.document, row.origin, row.reviewed]).sort(),
      [[doc, 'ai', false], [doc, 'manual', true]]);
    // The reader: a hidden language answers nothing; preview only with the link; live to anyone.
    assert.equal(await readerGuideText(db, 'ja', 'char_002_amiya', true), null, 'hidden');
    let language = (await readLanguage(db, 'ja'))!;
    language = (await updateLanguage(db, { ...language, status: 'preview' }, 'editor@example.org'))!;
    assert.equal(await readerGuideText(db, 'ja', 'char_002_amiya', false), null, 'preview without the link');
    assert.deepEqual(Object.values((await readerGuideText(db, 'ja', 'char_002_amiya', true))!).sort(), ['あ！', 'う。']);
    language = (await updateLanguage(db, { ...language, status: 'live' }, 'editor@example.org'))!;
    assert.equal(Object.keys((await readerGuideText(db, 'ja', 'char_002_amiya', false))!).length, 2);
    assert.deepEqual(await readerGuideText(db, 'ja', 'char_9999_none', false), {});
    assert.equal(await readerGuideText(db, 'ja', '../x', true), null);
    assert.equal(await readerGuideText(db, 'xx-bad!', 'char_002_amiya', true), null);
    // Removing a language removes its guides too.
    assert.ok(await removeLanguage(db, 'ja', language.revision));
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM content_translations').get().n, 0);
  } finally { sqlite.close(); }
});

test('before migration 0044 the reader answers nothing and Admin can tell why', async () => {
  const { sqlite, db } = database(['0026_operator_guides', '0037_navigation_settings', '0043_site_languages']);
  try {
    await addLanguage(db, japanese, 'editor@example.org', [], new Map());
    const language = (await readLanguage(db, 'ja'))!;
    await updateLanguage(db, { ...language, status: 'live' }, 'editor@example.org');
    assert.equal(await readerGuideText(db, 'ja', 'char_002_amiya', false), null);
    await assert.rejects(readContentTranslations(db, 'ja', 'guide:x'), error => contentTranslationsMissing(error));
  } finally { sqlite.close(); }
  // No database at all (a review copy, CI): a preview reads the shipped drafts.
  assert.equal(await readerGuideText(null, 'ja', 'char_002_amiya', false), null);
  assert.deepEqual(typeof await readerGuideText(null, 'ja', 'char_002_amiya', true), 'object');
});

test('the overview counts each guide\'s lines in force: translated, AI drafts waiting, reviewed', () => {
  const key = guideTextKey;
  const sources: GuideDraftFile = {
    char_1: { [key('s1', 'Old.')]: 'Old.', [key('s2', 'Kept.')]: 'Kept.' },
    char_2: { [key('s1', 'Two.')]: 'Two.' },
    char_3: { [key('s1', 'Three.')]: 'Three.' },
  };
  // char_1's first skill was rewritten in Admin; char_2's explanation was cleared.
  const edited = new Map([['char_1', new Map([['s1', new Set(['New.', 'Newer.'])]])], ['char_2', new Map([['s1', new Set<string>()]])]]);
  const keys = guideKeysInForce(sources, edited);
  assert.deepEqual([...keys.get('char_1')!].sort(), [key('s1', 'New.'), key('s1', 'Newer.'), key('s2', 'Kept.')].sort());
  assert.equal(keys.has('char_2'), false, 'a guide with no line left has nothing to translate');
  const states = guideTranslationStates(keys, [
    { document: 'guide:char_1', key: key('s1', 'New.'), origin: 'ai', reviewed: false },
    { document: 'guide:char_1', key: key('s2', 'Kept.'), origin: 'manual', reviewed: true },
    // Stored for English the guide no longer shows: counts for nothing.
    { document: 'guide:char_1', key: key('s1', 'Old.'), origin: 'ai', reviewed: true },
    { document: 'guide:char_3', key: key('s1', 'Three.'), origin: 'ai', reviewed: true },
  ]);
  assert.deepEqual(states.get('char_1'), { lines: 3, translated: 2, ai: 1, reviewed: 1 });
  assert.deepEqual(states.get('char_3'), { lines: 1, translated: 1, ai: 0, reviewed: 1 });
  // A guide read whole (Admin Preview's open guide) wins over the sources.
  assert.deepEqual([...guideKeysInForce(sources, new Map(), new Map([['char_3', ['s1:abc']]])).get('char_3')!], ['s1:abc']);
});

test('Fill lays drafts only for the English in force', async () => {
  const sources: GuideDraftFile = { char_1: { [guideTextKey('s1', 'Old.')]: 'Old.', [guideTextKey('s2', 'Kept.')]: 'Kept.' }, char_2: { [guideTextKey('s1', 'Two.')]: 'Two.' } };
  const drafts: GuideDraftFile = { char_1: { [guideTextKey('s1', 'Old.')]: '古い。', [guideTextKey('s2', 'Kept.')]: '残る。' }, char_2: { [guideTextKey('s1', 'Two.')]: '二。' }, char_3: { 's1:zzz': '無い。' } };
  const { sqlite, db } = database();
  try {
    // Admin rewrote char_1's first skill: its draft of the old English is not laid.
    sqlite.prepare('INSERT INTO operator_guide_edits VALUES (?, ?, 1, ?, ?, ?)').run('char_1', 's1', JSON.stringify({ kind: 'mastery', entries: [{ explanation: 'New.' }] }), 'editor', 'now');
    sqlite.prepare('INSERT INTO operator_guide_edits VALUES (?, ?, 1, NULL, ?, ?)').run('char_2', 's1', 'editor', 'now');
    const edits = draftEditsForAll(drafts, sources, await editedExplanations(db));
    assert.deepEqual(edits.map(edit => [edit.document, edit.source, edit.value, edit.origin, edit.reviewed]), [
      ['guide:char_1', 'Kept.', '残る。', 'ai', false], ['guide:char_2', 'Two.', '二。', 'ai', false],
    ], 'a restored edit (NULL) leaves the record\'s English in force; a draft with no source is skipped');
  } finally { sqlite.close(); }
  const lines = guideLines([{ recommendation: [{ explanation: 'Kept.' }] }, { recommendation: [{ explanation: 'Kept.' }] }]);
  assert.deepEqual(draftEditsFor(drafts, 'char_1', lines).map(edit => edit.key), [guideTextKey('s2', 'Kept.')], 'one operator: only lines it shows now');
});

/* Every place that prints a written explanation goes through the guide text. */
test('mastery explanations print through useGuideText', () => {
  const grid = fs.readFileSync('components/operators/MasteryPriorities.tsx', 'utf8');
  assert.match(grid, /guideText: GuideText;/, 'the grid takes the guide text as a required prop');
  assert.ok(!grid.includes('<p>{row.entry.explanation}</p>'));
  const page = fs.readFileSync('pages/operators/[name].tsx', 'utf8');
  assert.match(page, /useGuideText\(operator\.internalName,/);
  assert.match(page, /guideText=\{guideText\}/);
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  for (const file of ['pages', 'components'].flatMap(dir => walk(dir))) {
    const source = fs.readFileSync(file, 'utf8');
    assert.ok(!/>\{(?!TEXT\.)[\w.?]*\.explanation\}</.test(source), `${file} prints a guide explanation past useGuideText`);
  }
});
