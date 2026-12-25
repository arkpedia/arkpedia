import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { invoke, translationContext } from './helpers/translationContext';
import reviewApi from '../../pages/api/dashboard/translations';
import overridesApi from '../../pages/api/translation-overrides';
import siteText from '../../pages/api/site-text';
import { groupedWording, referenceFor, type ReviewDocument } from '../../lib/i18n/review/types';
import siteUpdates from '../../pages/api/site-updates';
import { registerAnnouncement } from '../../lib/site-updates/translations';
import type { SiteUpdate } from '../../lib/site-updates/types';
import { privateReview } from '../../lib/i18n/review/privateReview';
import { TranslationIndex } from '../../lib/i18n/review/index';
import { readerClient, readerDraft } from '../../lib/i18n/review/useRecordChanges';
import { translationVersion } from '../../lib/i18n/review/model';
import { draftEntries } from '../../lib/i18n/review/gameSource';
import { readerReplacements } from '../../lib/i18n/review/overrides';
import { resolvePublicTranslation, reviewLine, withStored } from '../../lib/i18n/review/server';
import { gameProblem, storeChanges } from '../../lib/i18n/review/save';
import { amendDraft, amendClient, draftKey, nativeKey, moveLinks, type GameReplacement } from '../../lib/i18n/review/game';
import { sourceHash } from '../../lib/i18n/siteText';
import type { LanguagePack } from '../../lib/i18n/languageModel';
import { recordTextLookups } from '../../lib/i18n/useOperatorRecordText';
import { operatorStoryLookups } from '../../lib/i18n/useOperatorStory';
import type { OperatorDraft } from '../../lib/i18n/operatorDraft';
import type { OperatorStoryFile } from '../../lib/i18n/officialOperatorStory';
import { guideTextKey } from '../../lib/i18n/guideText';

test('link movement refuses ambiguous or missing effects and preserves UTF-16 character offsets', () => {
  assert.equal(moveLinks('0:4:a 8:4:b', 'Slow +2 Bind', '🐾 Bind +2 Slow'), '3:4:b 11:4:a');
  assert.equal(moveLinks('0:4:a', 'Slow', 'Slow Slow'), null);
  assert.equal(moveLinks('0:4:a', 'Slow', 'Slower'.toLowerCase()), null);
  assert.equal(moveLinks('1:4:a', 'Slow', 'Slow'), null);
  assert.equal(moveLinks('0:3:a 2:2:b', 'Slow', 'Slow'), null);
});

test('real migrations and signed API calls preserve grouped uses, editorial status and game text through the reader', async () => {
  process.env.ARKPEDIA_CONTENT_DISABLED = '1';
  // The review reads the client's text from disk only outside production (gameSource.ts
  // nativeEntries); Prepare content release runs npm test with NODE_ENV=production.
  const environment = process.env as Record<string, string | undefined>;
  const nodeEnv = environment.NODE_ENV;
  environment.NODE_ENV = 'test';
  const context = await translationContext();
  const { sqlite, db, team, headers } = context;
  const cwd = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'translation-review-'));
  sqlite.exec(fs.readFileSync('migrations/accounts/0033_site_updates.sql', 'utf8'));
  const fixture = (key: string, data: unknown) => {
    fs.mkdirSync(path.dirname(key), { recursive: true });
    fs.writeFileSync(key, JSON.stringify(data));
  };
  try {
    process.chdir(temp);
    const id = 'char_291_aglina', document = 'operator:' + id;
    const source = 'Grant Weightless to 2 targets.', value = 'Schwerelosigkeit für 2 Ziele.';
    const file = 'Operator record', voice = 'Good morning!', moduleText = 'Gain 12% ATK';
    const story: OperatorStoryFile = { version: 1, id, lang: 'ja', files: { Archive: { title: '資料', text: '資料本文' } } };
    const draft: OperatorDraft = {
      version: 1, id, lang: 'de', text: { [source]: value, [file]: 'Akte', [moduleText]: 'ATK +12%' },
      links: { [value]: '0:16:ba.weightless' },
      terms: { 'ba.weightless': { name: 'Schwerelosigkeit', description: 'Gewicht sinkt.' } },
    };
    const known = 'public/_site-text/operators/';
    fixture(known + 'index.json', [{ id, name: 'Angelina' }]);
    fixture(known + id + '.json', {
      sections: { skills: [source], files: [file], voices: [voice], modules: [moduleText] },
      reference: { [nativeKey('files/Archive/text')]: draftKey(file) }, buffs: {},
    });
    fixture(known + 'glossary-de.json', [
      { name: 'Schwerelosigkeit', term: 'ba.weightless', field: 'description', value: 'Gewicht sinkt.', english: 'Weight reduced.' },
    ]);
    fixture('public/_operator-drafts/de/' + id + '.json', draft);
    fixture('public/operator-story/ja/' + id + '.json', story);
    const english = 'All', keys = ['toolbar:all', 'filter:all', 'results:all'];
    fixture('public/_site-text/en.json', { features: [], messages: keys.map(key => ({ key, feature: key.split(':')[0], english, hash: sourceHash(english) })) });
    fixture('public/editorial-record-text.json', []);
    const guide = 'Use Skill 3.', guideKey = guideTextKey('s3', guide);
    fixture('lib/i18n/guide-drafts/sources.json', { [id]: { [guideKey]: guide } });
    fixture('lib/i18n/guide-drafts/de.json', { [id]: { [guideKey]: 'Skill 3 nutzen.' } });
    sqlite.prepare('INSERT INTO translation_access VALUES (?,?,?,?)').run(team, 'translator@example.org', 'translator', '["de","ja"]');
    for (const language of ['de', 'fr', 'ja']) {
      sqlite.prepare("INSERT INTO site_languages(code,name,native_name,status,updated_at) VALUES (?,?,?,'preview','then')").run(language, language, language);
    }
    for (const key of keys) {
      sqlite.prepare("INSERT INTO site_translations(language,key,value,source_hash,origin,reviewed,updated_at) VALUES ('de',?,'Alle',?,'ai',?,'then')")
        .run(key, sourceHash(english), Number(key === keys[2]));
    }
    const signed = await headers([team]);
    const get = async (name: string, language = 'de') => {
      const response = await invoke(reviewApi, signed, { document: name, language });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      return response.data as ReviewDocument;
    };
    const save = (doc: ReviewDocument, indexes: number[], text: string | null, reviewed = false, auth: Record<string, string> = signed) =>
      invoke(reviewApi, auth, {}, {
        language: doc.language, document: doc.document, value: text, reviewed,
        targets: indexes.map(i => ({ key: doc.lines[i].key, stamp: doc.lines[i].stamp })),
      });
    const overrides = async (name: string, lang = 'de') => {
      const response = await invoke(overridesApi, {}, { document: name, lang, preview: '1' });
      assert.equal(response.status, 200);
      return (response.data as { changes: GameReplacement[] }).changes;
    };
    const pack = async () => (await invoke(siteText, {}, { lang: 'de', preview: '1' })).data as LanguagePack;
    assert.equal((await invoke(reviewApi, {}, { view: 'menu' })).status, 403);
    const menu = await invoke(reviewApi, signed, { view: 'menu' });
    assert.equal(menu.status, 200);
    assert.ok(!JSON.stringify(menu.data).includes('@'), 'no actor information');
    assert.deepEqual((menu.data as { languages: {code: string}[] }).languages.map(l => l.code), ['de', 'ja']);
    assert.equal((await invoke(reviewApi, signed, { document: 'site', language: 'fr' })).status, 403);
    assert.equal((await invoke(reviewApi, signed, { document: '../secrets', language: 'de' })).status, 400);
    assert.equal((await invoke(overridesApi, {}, { document, lang: 'de' })).status, 404);
    const scoped = await invoke(reviewApi, signed, { language: 'de', document: 'site', focus: keys[0] });
    assert.equal((scoped.data as ReviewDocument).lines.length, 3, 'direct edit includes all uses of the chosen wording');
    const site = await get('site');
    assert.equal(groupedWording(site.lines).length, 1);
    assert.equal((await save(site, [0], 'Alles', false, { ...signed, origin: 'https://elsewhere.test' })).status, 403);
    assert.equal((await save(site, [0, 2], 'Alles')).status, 400, 'checked contexts protected');
    assert.equal((await save(site, [0, 1], '{wrong}')).status, 400);
    assert.equal((await save(site, [0, 1], 'Alles', true)).status, 200);
    assert.equal((await save(site, [0, 1], 'Nochmals')).status, 409);
    const messages = (await pack()).messages;
    assert.deepEqual(keys.map(key => messages[key]), ['Alles', 'Alles', 'Alle']);
    const beforeRevision = (await pack()).version;
    const original = await get(document);
    const row = original.lines[0];
    assert.deepEqual(row.locked, ['Schwerelosigkeit']);
    const ref = referenceFor(original, row);
    assert.equal((await resolvePublicTranslation(db, ref, true))?.value, value);
    assert.equal(await resolvePublicTranslation(db, ref, false), null);
    assert.equal((await save(original, [0], value.replace('2', '3'))).status, 400);
    assert.equal((await save(original, [0], '2 Ziele')).status, 400);
    const replacement = 'Verleiht ' + value;
    assert.equal((await save(original, [0], replacement, true)).status, 200);
    assert.equal(await resolvePublicTranslation(db, ref, true), null, 'report on the previous wording has expired');
    const current = await get(document);
    assert.deepEqual([current.lines[0].value, current.lines[0].origin, current.lines[0].reviewed], [replacement, 'manual', true]);
    assert.equal((await save(original, [0], value)).status, 409);
    assert.notEqual((await pack()).version, beforeRevision);
    assert.deepEqual((await pack()).changedRecords, [document]);
    const glossary = await get('glossary');
    assert.equal((await save(glossary, [0], 'Gewicht verringert.')).status, 200);
    const edits = await overrides(document);
    const copy = amendDraft(draft, { lines: edits, glossary: await overrides('glossary') });
    const shown = recordTextLookups(null, copy);
    assert.equal(shown.skillLevel(0, 0, source), replacement);
    const mark = shown.marks(replacement)?.marks[0];
    assert.equal(mark?.start, 9);
    assert.equal(mark?.description, 'Gewicht verringert.');
    assert.equal(draft.text[source], value, 'immutable baseline untouched');
    assert.equal((await save(current, [0], null)).status, 200);
    assert.deepEqual(await overrides(document), []);
    const files = await get(document);
    assert.equal(files.lines[2].value, '', 'source fallback remains editable');
    assert.equal((await save(files, [2], 'Guten Morgen!')).status, 200);
    assert.equal((await save(files, [1], 'Personalakte')).status, 200);
    const amended = amendDraft(draft, { lines: await overrides(document), glossary: [] });
    assert.equal(amended.text[voice], 'Guten Morgen!');
    assert.equal(amended.text[file], 'Personalakte');
    const client = await get(document, 'ja');
    const rowIndex = client.lines.findIndex(line => line.english === file);
    assert.equal(client.lines[rowIndex].origin, 'client');
    assert.equal((await save(client, [rowIndex], '資料の本文', true)).status, 200);
    const clientEdits = await overrides(document, 'ja');
    const changedStory = amendClient(story, { lines: clientEdits, glossary: [] });
    assert.equal(operatorStoryLookups(changedStory).file({ section: 'Archive', description: file } as never).text, '資料の本文');
    assert.equal(story.files?.Archive.text, '資料本文');
    const guideDoc = await get('guide:' + id);
    assert.equal((await save(guideDoc, [0], 'Skill verwenden.')).status, 400);
    assert.equal((await save(guideDoc, [0], 'Skill 3 verwenden.', true)).status, 200);
    assert.equal((await get(guideDoc.document)).lines[0].value, 'Skill 3 verwenden.');
    assert.equal((await invoke(reviewApi, signed, { language: 'de', document: 'announcement:tools-and-guides' })).status, 404,
      'unpublished notes cannot be read through the translation editor');
    sqlite.exec("UPDATE site_updates SET published_at = 1800000000000 WHERE id = 'tools-and-guides'");
    const notes = await get('announcement:tools-and-guides');
    assert.equal(notes.lines.length, 4);
    assert.equal((await save(notes, [1], '[Andere Seite](https://example.org/)')).status, 400);
    assert.equal((await save(notes, [0], 'Alle Tools im Überblick')).status, 200);
    assert.equal((await save(notes, [1], 'Alles im Menü **Tools**.\n\nWeitere Hinweise folgen.')).status, 200);
    const published = (await invoke(siteUpdates, {}, { lang: 'de', preview: '1' })).data as SiteUpdate[];
    assert.equal(published[0].title, 'Alle Tools im Überblick');
    const index = new TranslationIndex('de');
    registerAnnouncement(index, published[0]);
    const [reported] = index.find('Alles im Menü Tools.');
    assert.equal(reported.document, notes.document);
    assert.equal((await resolvePublicTranslation(db, reported, true))?.value, published[0].body);
    assert.equal((await resolvePublicTranslation(db, reported, false)), null);
    const cn = '该干员尚未实装。';
    const retained = draftEntries({ sections: { files: [cn] }, reference: {}, buffs: {} }, null)[0];
    assert.equal(retained.english, cn);
    assert.equal(retained.value, '');
    assert.equal(retained.origin, 'source');
    sqlite.prepare('UPDATE site_languages SET status = ? WHERE code = ?').run('hidden', 'de');
    assert.equal((await invoke(overridesApi, {}, { lang: 'de', document, preview: '1' })).status, 404);

    const stale = keys.slice(0, 2).map((key, index) => ({ key, previous: index ? 'stale' : null, value: 'Kept', reviewed: false,
      origin: 'manual' as const, source: english }));
    await assert.rejects(storeChanges(db, 'de', 'operator:char_qa', stale, 'editor@example.org'), /changed/);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM content_translations WHERE document = 'operator:char_qa'").get()?.n, 0);
  } finally {
    process.chdir(cwd);
    context.close();
    fs.rmSync(temp, { recursive: true, force: true });
    if (nodeEnv === undefined) delete environment.NODE_ENV; else environment.NODE_ENV = nodeEnv;
  }
});

test('formatting follows the editable baseline when the language omits English game tags', () => {
  const source = 'Deploy <Substitute> for 10s.';
  const baseline = 'Setzt 10s lang einen Ersatz ein.';
  const [line] = draftEntries({ sections: { skills: [source] }, reference: {}, buffs: {} }, {
    version: 1, lang: 'de', id: 'char_qa', text: { [source]: baseline },
  });
  assert.equal(gameProblem(line, 'Setzt für 10s einen Ersatz ein.', 'de'), null);
  assert.match(gameProblem(line, '<i>' + baseline + '</i>', 'de')!, /formatting/);
  const missing = { ...line, baseline: '<i>Deploy</i> for 10s.', value: '' };
  assert.match(gameProblem(missing, baseline, 'de')!, /formatting/);
  assert.equal(gameProblem(missing, '<i>Einsetzen</i> für 10s.', 'de'), null);
});

test('missing English effects retain the localized dictionary entry, offset and exact placeholder set', () => {
  const source = 'Apply Weightless to {count} targets for 10s.';
  const file: OperatorDraft = {
    version: 1, lang: 'de', id: 'char_291_aglina', text: {}, links: { [source]: '6:10:ba.weightless' },
    terms: { 'ba.weightless': { name: 'Schwerelosigkeit', description: 'Gewicht sinkt.' } },
  };
  const [line] = draftEntries({ sections: { skills: [source] }, reference: {}, buffs: {} }, file);
  const earlier = reviewLine(line);
  assert.equal(earlier.value, '');
  assert.deepEqual(earlier.linkedTerms, [{ word: 'Schwerelosigkeit', id: 'ba.weightless' }]);
  const value = 'Versetzt {count} Ziele 10s lang in Schwerelosigkeit.';
  assert.equal(gameProblem(line, value, 'de'), null);
  assert.match(gameProblem(line, value.replace('{count}', ''), 'de')!, /placeholders/);
  assert.match(gameProblem(line, value.replace('10s', '12s'), 'de')!, /values/);
  assert.match(gameProblem(line, value.replace('Schwerelosigkeit', 'Freiheit'), 'de')!, /linked/);
  assert.match(gameProblem(line, '<tag>' + value, 'de')!, /formatting/);
  const changes = readerReplacements([{ ...line, reset: true, value }]);
  const amended = amendDraft(file, { lines: changes, glossary: [] });
  assert.equal(amended.text[source], value);
  assert.equal(amended.links?.[value], value.indexOf('Schwerelosigkeit') + ':16:ba.weightless');
  assert.equal(recordTextLookups(null, amended).marks(value)?.marks[0]?.term, 'ba.weightless');
  const changed = { ...file, text: { [source]: 'New baseline' } };
  assert.equal(amendDraft(changed, { lines: changes, glossary: [] }).text[source], 'New baseline');
  const updated = { ...line, baseline: 'New baseline', specs: ['0:3:ba.weightless'], localTerms: undefined };
  const stale = withStored({ document: 'operator:' + file.id, title: 'Angelina', language: 'de', lines: [updated] },
    [{ key: line.key, source, value, origin: 'manual', reviewed: true, updatedAt: '2026-12-13' }]);
  assert.equal(stale.lines[0].previous, value, 'a new baseline with different links invalidates the old edit');
  assert.deepEqual(readerReplacements(stale.lines), []);
});

test('a page-local address covers only canonical words and disambiguates equal text', () => {
  const index = new TranslationIndex('de');
  const source = 'Hello {name}. You have {count} messages.';
  const value = 'Hallo {name}. Du hast {count} Nachrichten.';
  const rendered = 'Hallo Testperson. Du hast 172 Nachrichten.';
  index.record('site', 'user:greeting', source, value, rendered);
  const found = index.find(rendered);
  assert.equal(found.length, 1);
  assert.doesNotMatch(JSON.stringify(found), /Testperson|172 /);
  assert.equal(index.excerpt(found[0]), value, 'only the public template may appear in the report form');
  const long = 'A'.repeat(400) + 'Wacht auf!' + '🌳'.repeat(100);
  index.record('site', 'story:long', long, long);
  assert.match(index.excerpt(index.find(long)[0], 400), /^….*Wacht auf!.*🌳$/u);
  assert.deepEqual(found[0], { document: 'site', key: 'user:greeting', language: 'de', version: translationVersion(source, value) });
  index.record('site', 'footer:greeting', source, value, rendered);
  assert.equal(index.find(rendered).length, 2);
  index.register({ ...found[0], language: 'fr' }, 'Bonjour');
  index.record('site', 'user:greeting', source, '', source);
  assert.equal(index.find('Bonjour').length, 0);
  assert.equal(index.find(source).length, 0);
  const editor = new TranslationIndex('de', true);
  editor.record('site', 'user:greeting', source, '', source);
  assert.equal(editor.find(source).length, 1);
  index.passage('operator:char_291_aglina', 'voice:1', 'Good morning!\nWelcome back!', 'Guten Morgen!\nWillkommen zurück!');
  assert.deepEqual(index.find('Guten Morgen!'), index.find('Willkommen zurück!'));
  assert.equal(index.find('Willkommen zurück!').length, 1);
});

test('operator reports match the visible title and emphasis but reference the unmodified game record', () => {
  const source = 'Dr. {@nickname}, good <i>morning</i>!';
  const id = 'char_291_aglina', document = 'operator:' + id;
  const index = new TranslationIndex('de');
  const value = 'Dr. {@nickname}, guten <I>Mor<i>gen</i></I>!\n<Substitute> bleibt.';
  const file: OperatorDraft = { version: 1, lang: 'de', id, text: { [source]: value },
    terms: { slow: { name: 'Langsam', description: 'Reduziert Bewegung.\nNicht stapelbar.' } } };
  const draft = readerDraft(file, { lines: [], glossary: [] }, index);
  assert.equal(operatorStoryLookups(null, draft).file({ section: 'File', description: source, unlock: '' }).text, value);
  const shown = 'Doktor, guten Morgen!\n<Substitute> bleibt.';
  const ref = { language: 'de', document, key: draftKey(source), version: translationVersion(source, value) };
  assert.deepEqual(index.find(shown), [ref]);
  assert.deepEqual(index.find(value), []);
  assert.equal(index.excerpt(index.find(shown)[0]), shown);
  const first = index.find('Doktor, guten Morgen!');
  assert.deepEqual(first, [ref]);
  assert.equal(index.excerpt(first[0]), 'Doktor, guten Morgen!');
  assert.equal(index.find('Nicht stapelbar.')[0].document, 'glossary');
  index.passage(document, 'another', 'A different field', 'Doktor, guten Morgen!');
  assert.equal(index.find('Doktor, guten Morgen!').length, 2, 'a matching alias must not displace another field');
  const editor = new TranslationIndex('de', true);
  editor.passage(document, 'missing', source, '');
  index.passage(document, 'missing', source, '');
  assert.equal(editor.find('Doctor, good morning!').length, 1);
  assert.equal(index.find('Doctor, good morning!').length, 0);
});

test('a formatted quote keeps its exact owner and excerpt beyond the reverse lookup limit', () => {
  const index = new TranslationIndex('de');
  const raw = '<i>Guten Morgen</i>, Dr. {@nickname}!', shown = 'Guten Morgen, Doktor!';
  for (let i = 0; i < 70; i++) index.passage('operator:char_' + i, 'voice', raw, raw);
  const bind = index.passageRef('operator:char_291_aglina', 'voice', raw, raw)!;
  const node = { textContent: shown } as HTMLElement;
  bind(node);
  const owner = index.ownerFor(node)!;
  assert.equal(owner.document, 'operator:char_291_aglina');
  assert.equal(owner.version, translationVersion(raw, raw));
  assert.equal(index.excerpt(owner), shown);
  node.textContent = raw;
  assert.equal(index.ownerFor(node), undefined);
  node.textContent = shown;
  bind(null);
  assert.equal(index.ownerFor(node), undefined);
});

test('native voice titles, raw game edits and uncommon forms of address resolve to the correct field', () => {
  const id = 'char_291_aglina', document = 'operator:' + id;
  const index = new TranslationIndex('ja');
  const source = 'Dr.{@nickname}、おはよう。', value = 'Dr.{@nickname}、おはようございます！';
  const file: OperatorStoryFile = { version: 1, lang: 'ja', id,
    voices: { [id]: { CN_001: { title: '挨拶', text: source } } } };
  const key = nativeKey('voices/' + id + '/CN_001/text');
  const updated = readerClient(file, { lines: [{ key, value, source }], glossary: [] }, index);
  assert.equal(updated.voices?.[id].CN_001.text, value);
  assert.equal(file.voices?.[id].CN_001.text, source);
  assert.deepEqual(index.find('ドクター、おはようございます！'),
    [{ language: 'ja', document, key, version: translationVersion(source, value) }]);
  assert.equal(index.find('挨拶')[0].key, nativeKey('voices/' + id + '/CN_001/title'));
  for (const [language, raw, shown] of [
    ['zh-CN', '{@nickname}博士！', '博士！'], ['ko', '{@nickname} 선생님!', '선생님!'],
    ['de', 'Professor {@nickname}!', 'Professor!'], ['ru', 'Для доктора {@nickname}.', 'Для доктора.'],
    ['hi', 'डॉ. {@nickname}!', 'डॉक्टर!'], ['vi', 'Bác sĩ {@nickname}!', 'Tiến sĩ!'],
  ]) {
    const local = new TranslationIndex(language);
    local.passage(document, key, raw, raw);
    assert.equal(local.excerpt(local.find(shown)[0]), shown);
  }
});

test('only an immutable, private release review can use a bundled query-language preview', () => {
  const name = 'cde91234-release-review-arkpedia.cloudflare-1ff.workers.dev';
  assert.equal(privateReview('https://' + name), true);
  for (const origin of [
    'http://' + name, 'https://' + name + ':444', 'https://' + name + '.example.org',
    'https://release-review-arkpedia.cloudflare-1ff.workers.dev',
    'https://admin.arkpedia.net', 'https://preview.arkpedia.net', 'https://www.arkpedia.net',
    'https://evil.' + name, 'https://f' + name,
  ]) assert.equal(privateReview(origin), false);
});
