import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { shippedSiteText, siteMessages } from '../../lib/i18n/catalogues';
import { applyEdits, editProblem, effectiveMessages, languageProgress, languageRows, plannedEdits, plannedImport, readerPack, textState, translatedShare,
  validLanguage, type StoredTranslation } from '../../lib/i18n/languageModel';
import { addLanguage, currentMessages, languagesMissing, readAllTranslations, readLanguagePack, readLanguages, readLiveLanguages, readTranslations,
  removeLanguage, saveTranslations, updateLanguage } from '../../lib/i18n/languageStore';
import { KNOWN_LANGUAGES, LANGUAGE_CODE, STARTER_LANGUAGES } from '../../lib/i18n/languages';
import { ENGLISH_CLIENT_LANGUAGES } from '../../lib/i18n/gameTermCheck';
import { operatorLabelPack } from '../build/operator-labels';
import { starterEdits, starterLanguagePack } from '../../lib/i18n/starterPacks';
import { formatMessage, messagePlaceholders, sourceHash } from '../../lib/i18n/siteText';
import { draftProblem, missingNumbers, RARITY_IN_ENGLISH, RARITY_IN_TRANSLATION } from '../i18n/draftChecks';
import { defaultNavigation } from '../../lib/nav/navigationSettings';
import { readPublicPageVisibility } from '../../lib/page-visibility/store';
import { readSiteText, SITE_TEXT_FILE } from '../../lib/i18n/shippedSiteText';
import { offlineEditorialId, recordEditorialKey } from '../../lib/i18n/recordEditorialText';

process.env.ARKPEDIA_CONTENT_DISABLED = '1';

// The store and the endpoints read the English from public/_site-text/en.json, which
// generate:public writes. Check's validation job runs npm test before prebuild, so write it here
// from the catalogues as they are now, whole or not at all (written aside, then renamed in).
{
  const destination = `public/${SITE_TEXT_FILE}`;
  const aside = `${destination}.${process.pid}.tmp`;
  fs.mkdirSync('public/_site-text', { recursive: true });
  fs.writeFileSync(aside, `${JSON.stringify(shippedSiteText())}\n`);
  fs.renameSync(aside, destination);
}

/** The account database as the store uses it, on the real migrations. */
function database(migrations = ['0037_navigation_settings', '0043_site_languages']) {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of migrations) sqlite.exec(fs.readFileSync(`migrations/accounts/${name}.sql`, 'utf8'));
  const statement = (sql: string, values: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    run: () => sqlite.prepare(sql).all(...values),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    // One transaction, as D1 runs a batch: a statement that fails undoes the ones before it.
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

const messages = siteMessages();
const hashes = new Map(messages.map(message => [message.key, message.hash]));
const japanese = { code: 'ja', name: 'Japanese', nativeName: '日本語' };

test('a message is missing, unchecked, reviewed or outdated, and progress adds up to the whole', () => {
  const [first, second, third, fourth] = messages;
  const row = (key: string, hash: string, reviewed: boolean): StoredTranslation => ({ key, value: 'x', sourceHash: hash, origin: 'ai', reviewed, editor: null, updatedAt: '' });
  const rows = [row(first.key, first.hash, true), row(second.key, second.hash, false), row(third.key, 'an older hash', true)];
  assert.deepEqual([first, second, third, fourth].map(message => textState(message, rows.find(each => each.key === message.key))), ['reviewed', 'unchecked', 'outdated', 'missing']);
  const progress = languageProgress(messages, rows);
  assert.deepEqual({ total: progress.total, reviewed: progress.reviewed, unchecked: progress.unchecked, outdated: progress.outdated, missing: progress.missing },
    { total: messages.length, reviewed: 1, unchecked: 1, outdated: 1, missing: messages.length - 3 });
  assert.equal(Object.values(progress.byFeature).reduce((sum, feature) => sum + feature.total, 0), messages.length);
  assert.equal(translatedShare(progress), 2 / messages.length);
  // A reader is sent what is current, checked or not, and never the outdated one.
  assert.deepEqual(Object.keys(readerPack(messages, rows)).sort(), [first.key, second.key].sort());
});

test('an edit is refused when it cannot stand for its English, and kept text keeps its origin', () => {
  const known = new Map(messages.map(message => [message.key, message]));
  const reset = 'chrome:clock.resetTitle';
  assert.equal(editProblem(known, { key: reset, value: '{server} のリセットは {hour}:00（{offset}）', reviewed: true, origin: 'manual' }), null);
  assert.equal(editProblem(known, { key: reset, value: 'リセット {hour}:00', reviewed: true, origin: 'manual' }), 'Missing {offset}, {server}.');
  assert.match(editProblem(known, { key: 'chrome:no.such', value: 'x', reviewed: true, origin: 'manual' }) ?? '', /not on the text layer/);
  assert.match(editProblem(known, { key: reset, value: '   ', reviewed: true, origin: 'manual' }) ?? '', /empty/);
  assert.equal(editProblem(known, { key: reset, value: null, reviewed: false, origin: 'manual' }), null);

  const stored: StoredTranslation[] = [{ key: 'chrome:settings.title', value: '設定', sourceHash: hashes.get('chrome:settings.title')!, origin: 'ai', reviewed: false, editor: null, updatedAt: '' }];
  const planned = plannedEdits(messages, stored, [
    { key: 'chrome:settings.title', value: '設定', reviewed: true },           // ticked as checked: still AI text
    { key: 'chrome:settings.audio', value: 'オーディオ', reviewed: true },      // typed: the editor's
    { key: 'chrome:search.all', value: '全部', reviewed: true },               // drops {count} and {query}
    { key: 'chrome:skip', value: null, reviewed: false },                      // nothing stored: nothing to remove
  ]);
  assert.deepEqual(planned.edits.map(edit => [edit.key, edit.origin, edit.reviewed]), [['chrome:settings.title', 'ai', true], ['chrome:settings.audio', 'manual', true]]);
  assert.deepEqual(planned.refused, [{ key: 'chrome:search.all', problem: 'Missing {count}, {query}.' }]);
  const after = applyEdits(stored, planned.edits, hashes, 'editor@example.org', '2026-12-08T00:00:00.000Z');
  assert.deepEqual(after.map(row => [row.key, row.value, row.origin, row.reviewed]), [['chrome:settings.audio', 'オーディオ', 'manual', true], ['chrome:settings.title', '設定', 'ai', true]]);
});

test('AI text fills what is missing or outdated and never replaces a translation that stands', () => {
  const stored: StoredTranslation[] = [
    { key: 'chrome:settings.title', value: '設定', sourceHash: hashes.get('chrome:settings.title')!, origin: 'manual', reviewed: true, editor: null, updatedAt: '' },
    { key: 'chrome:settings.audio', value: '音', sourceHash: 'an older hash', origin: 'ai', reviewed: false, editor: null, updatedAt: '' },
  ];
  const entries = { 'chrome:settings.title': 'セッティング', 'chrome:settings.audio': 'オーディオ', 'chrome:skip': 'コンテンツへ', 'chrome:search.all': '全部', 'chrome:gone': 'x', 'chrome:new': 7 };
  const ai = plannedImport(messages, stored, entries, 'ai');
  assert.deepEqual(ai.edits.map(edit => [edit.key, edit.value, edit.origin, edit.reviewed]), [['chrome:settings.audio', 'オーディオ', 'ai', false], ['chrome:skip', 'コンテンツへ', 'ai', false]]);
  assert.equal(ai.kept, 1);
  assert.deepEqual(ai.refused.map(row => row.key), ['chrome:search.all', 'chrome:gone', 'chrome:new']);
  const reviewed = plannedImport(messages, stored, { 'chrome:settings.title': 'セッティング' }, 'reviewed');
  assert.deepEqual(reviewed.edits, [{ key: 'chrome:settings.title', value: 'セッティング', reviewed: true, origin: 'manual' }]);
});

test('the store adds, edits and removes a language, and readers are sent only what they may read', async () => {
  const { sqlite, db } = database();
  try {
    assert.deepEqual(await readLiveLanguages(db), []);
    const created = await addLanguage(db, japanese, 'first@example.org', [{ key: 'chrome:settings.title', value: '設定', reviewed: false, origin: 'ai' }], hashes);
    assert.deepEqual([created?.code, created?.status, created?.position, created?.textRevision], ['ja', 'hidden', 1, 1]);
    assert.equal(await addLanguage(db, japanese, 'second@example.org', [], hashes), null);
    const korean = await addLanguage(db, { code: 'ko', name: 'Korean', nativeName: '한국어' }, 'first@example.org', [], hashes);
    assert.deepEqual((await readLanguages(db)).map(language => [language.code, language.position]), [['ja', 1], ['ko', 2]]);

    // Hidden: nobody is sent it. Preview: only with the preview link. Live: everyone.
    assert.equal(await readLanguagePack(db, 'ja', ['preview', 'live']), null);
    const preview = await updateLanguage(db, { ...created!, status: 'preview' }, 'first@example.org');
    assert.equal(preview?.revision, 2);
    assert.equal(await updateLanguage(db, { ...created!, status: 'live' }, 'second@example.org'), null, 'an older revision does not save');
    assert.equal(await readLanguagePack(db, 'ja', ['live']), null);
    assert.deepEqual((await readLanguagePack(db, 'ja', ['preview', 'live']))?.messages, { 'chrome:settings.title': '設定' });
    assert.deepEqual(await readLiveLanguages(db), []);
    const live = await updateLanguage(db, { ...preview!, status: 'live' }, 'first@example.org');
    const [offered] = await readLiveLanguages(db);
    assert.deepEqual([offered.code, offered.name], ['ja', '日本語']);

    // A save counts, and the version readers compare changes with it.
    const saved = await saveTranslations(db, 'ja', [{ key: 'chrome:settings.audio', value: 'オーディオ', reviewed: true, origin: 'manual' }, { key: 'chrome:settings.title', value: null, reviewed: false, origin: 'manual' }], hashes, 'second@example.org');
    assert.equal(saved?.textRevision, 2);
    assert.notEqual((await readLiveLanguages(db))[0].version, offered.version);
    assert.deepEqual((await readTranslations(db, 'ja')).map(row => [row.key, row.value, row.reviewed, row.origin, row.editor]), [['chrome:settings.audio', 'オーディオ', true, 'manual', 'second@example.org']]);
    assert.equal(await saveTranslations(db, 'xx', [], hashes, 'second@example.org'), null);
    // More than one batch of text: every row lands, and the count is taken once.
    const many = messages.slice(0, 70).map(message => ({ key: message.key, value: `訳 ${messagePlaceholdersOf(message.english)}`, reviewed: false, origin: 'ai' as const }));
    assert.equal((await saveTranslations(db, 'ja', many, hashes, 'second@example.org'))?.textRevision, 3);
    assert.equal((await readTranslations(db, 'ja')).length, new Set([...many.map(edit => edit.key), 'chrome:settings.audio']).size);

    // The owner renames a menu: its translation is outdated until someone looks again.
    await saveTranslations(db, 'ja', [{ key: 'nav:group.database', value: 'データベース', reviewed: true, origin: 'manual' }], hashes, 'second@example.org');
    assert.equal((await readLanguagePack(db, 'ja', ['live']))?.messages['nav:group.database'], 'データベース');
    const renamed = { ...defaultNavigation, groups: defaultNavigation.groups.map(group => (group.id === 'database' ? { ...group, label: 'Archive' } : group)) };
    sqlite.prepare('UPDATE navigation_settings SET layout = ?, revision = 1 WHERE id = 1').run(JSON.stringify(renamed));
    const current = await currentMessages(db, siteMessages());
    assert.equal(current.find(message => message.key === 'nav:group.database')?.english, 'Archive');
    assert.equal((await readLanguagePack(db, 'ja', ['live']))?.messages['nav:group.database'], undefined);
    assert.equal(languageRows(current, await readTranslations(db, 'ja')).find(row => row.key === 'nav:group.database')?.state, 'outdated');

    // Removing a language takes its text with it, and an older revision removes nothing.
    assert.equal(await removeLanguage(db, 'ja', 1), false);
    assert.equal((await readTranslations(db, 'ja')).length > 0, true);
    assert.equal(await removeLanguage(db, 'ja', live!.revision), true);
    assert.deepEqual([...await readAllTranslations(db)], []);
    assert.deepEqual((await readLanguages(db)).map(language => language.code), [korean!.code]);
  } finally { sqlite.close(); }
});

/** A stand-in translation that asks for exactly what its English asks for. */
function messagePlaceholdersOf(english: string): string {
  return (english.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g) ?? []).join(' ');
}

test('public discovery reads one menu and advertises the exact version for each live pack', async t => {
  const { db, sqlite } = database(['0032_page_visibility', '0037_navigation_settings', '0043_site_languages']);
  const scope = globalThis as unknown as Record<symbol, unknown>, context = Symbol.for('__cloudflare-context__');
  const previous = scope[context];
  scope[context] = { env: { ARKPEDIA_ACCOUNTS_DB: db } };
  t.after(() => { scope[context] = previous; sqlite.close(); });
  sqlite.exec(`INSERT INTO site_languages (code, name, native_name, status, position, text_revision, updated_at) VALUES
    ('ja','Japanese','日本語','live',2,8,'today'), ('ko','Korean','한국어','live',1,2,'today'),
    ('de','German','Deutsch','preview',0,1,'today'), ('fr','French','Français','hidden',3,1,'today')`);
  const prepared = t.mock.method(db, 'prepare');
  const first = await readPublicPageVisibility();
  assert.equal(prepared.mock.calls.filter(call => call.arguments[0].includes('FROM navigation_settings')).length, 1);
  assert.deepEqual(first.languages?.map(language => language.code), ['ko', 'ja']);
  for (const language of first.languages!) {
    assert.equal(language.version, (await readLanguagePack(db, language.code, ['live']))?.version);
  }
  sqlite.prepare('UPDATE navigation_settings SET revision=1, layout=?')
    .run(JSON.stringify({ groups: [{ id: 'own', label: 'My tools' }], items: [] }));
  const changed = await readPublicPageVisibility();
  assert.notEqual(changed.languages?.[0].version, first.languages?.[0].version);
  assert.equal(changed.languages?.[0].version, (await readLanguagePack(db, 'ko', ['live']))?.version);
  sqlite.exec("UPDATE site_languages SET status='preview'");
  assert.equal((await readPublicPageVisibility()).languages, undefined);
});

test('before the migration nothing is offered and nothing throws', async () => {
  const { sqlite, db } = database(['0037_navigation_settings']);
  try {
    assert.deepEqual(await readLiveLanguages(db), []);
    assert.equal(await readLanguagePack(db, 'ja', ['live']), null);
    // A preview link finds nothing either: with a database, the shipped AI text is never the answer.
    assert.equal(await readLanguagePack(db, 'ja', ['preview', 'live']), null);
    assert.deepEqual(await readLiveLanguages(null), []);
    await assert.rejects(readLanguages(db), error => languagesMissing(error));
    assert.equal(languagesMissing(new Error('D1_ERROR: no such table: site_translations: SQLITE_ERROR')), true);
    assert.equal(languagesMissing(new Error('database is locked')), false);
  } finally { sqlite.close(); }
});

test('a language needs a real code and two names, and the list Admin offers is sound', () => {
  assert.equal(validLanguage(japanese), true);
  for (const bad of [{ ...japanese, code: 'en' }, { ...japanese, code: 'Japanese' }, { ...japanese, code: 'ja_JP' }, { ...japanese, name: '' }, { ...japanese, nativeName: ' 日本語' }, null]) {
    assert.equal(validLanguage(bad), false, JSON.stringify(bad));
  }
  for (const code of ['ja', 'zh-CN', 'zh-Hant', 'zh-Hant-TW', 'pt-BR', 'es-419', 'fil']) assert.match(code, LANGUAGE_CODE);
  assert.equal(new Set(KNOWN_LANGUAGES.map(language => language.code)).size, KNOWN_LANGUAGES.length);
  for (const language of KNOWN_LANGUAGES) assert.equal(validLanguage(language), true, language.code);
  for (const code of STARTER_LANGUAGES) assert.ok(KNOWN_LANGUAGES.some(language => language.code === code), code);
});

/* A pack may lag the English: text moves onto the layer in English first and is translated
   later, language by language (scripts/i18n/site-text.ts). A message a pack lacks reads in
   English and counts as untranslated in Admin. What a pack does hold must be right. */
test('every shipped AI translation fits its English, and a missing one is only untranslated', async () => {
  for (const code of STARTER_LANGUAGES) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8')) as Record<string, string>;
    const unknown = Object.keys(pack).filter(key => !hashes.has(key));
    assert.deepEqual(unknown, [], `${code}: entries for messages the layer does not have`);
    const held = messages.filter(message => message.key in pack);
    for (const message of held) assert.equal(draftProblem(code, message.english, pack[message.key]), null, `${code} ${message.key}`);
    assert.equal((await starterEdits(code, messages)).length, held.length);
    assert.equal(Object.keys((await starterLanguagePack(code, messages))?.messages ?? {}).length, held.length);
  }
  assert.deepEqual(await starterEdits('xx', messages), []);
  assert.equal(await starterLanguagePack('pl', messages), null);
  // A renamed menu is English the shipped text was not made from: it is left for a person.
  const renamed = effectiveMessages(siteMessages(), { ...defaultNavigation, groups: defaultNavigation.groups.map(group => (group.id === 'database' ? { ...group, label: 'Archive' } : group)) });
  assert.equal(renamed.find(message => message.key === 'nav:group.database')?.hash, sourceHash('Archive'));
  for (const code of STARTER_LANGUAGES) {
    const edits = await starterEdits(code, renamed);
    assert.equal(edits.some(edit => edit.key === 'nav:group.database'), false, `${code}: the shipped text for "Database" is not a translation of "Archive"`);
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8')) as Record<string, string>;
    assert.equal(edits.length, messages.filter(message => message.key in pack).length - ('nav:group.database' in pack ? 1 : 0));
  }
});

/* The written records' drafts (lib/i18n/record-drafts) live apart from the packs: a record's key
   holds a hash of its English, so a draft of English no record shows any more just matches
   nothing. Each draft is held to the English it was made from (sources.json), as a pack is. */
test('every record draft fits the English it was made from, and reaches a reader only beside that English', async () => {
  const sources = JSON.parse(fs.readFileSync('lib/i18n/record-drafts/sources.json', 'utf8')) as Record<string, string>;
  for (const code of STARTER_LANGUAGES) {
    const drafts = JSON.parse(fs.readFileSync(`lib/i18n/record-drafts/${code}.json`, 'utf8')) as Record<string, string>;
    for (const [key, value] of Object.entries(drafts)) {
      assert.ok(/^record-[a-z-]+:/.test(key), `${code} ${key}: a record draft is filed under a record's key`);
      const english = sources[key];
      assert.equal(typeof english, 'string', `${code} ${key}: its English is kept in sources.json`);
      assert.equal(key.slice(key.lastIndexOf('.') + 1), sourceHash(english), `${code} ${key}: the key was made from this English`);
      assert.equal(draftProblem(code, english, value), null, `${code} ${key}`);
    }
  }
  // Applied only where the reader's page shows that exact English.
  const [key] = Object.keys(sources);
  if (key) {
    const english = sources[key];
    const current = [{ key, feature: key.slice(0, key.indexOf(':')), english, hash: sourceHash(english) }];
    // A record's key ends in its English's hash: changed English is a new key the draft was not made for.
    const changedEnglish = `${english} (changed)`;
    const changed = [{ ...current[0], key: `${key.slice(0, key.lastIndexOf('.') + 1)}${sourceHash(changedEnglish)}`, english: changedEnglish, hash: sourceHash(changedEnglish) }];
    const lang = STARTER_LANGUAGES.find(code => key in JSON.parse(fs.readFileSync(`lib/i18n/record-drafts/${code}.json`, 'utf8')));
    if (lang) {
      assert.equal((await starterEdits(lang, current)).length, 1);
      assert.equal((await starterEdits(lang, changed)).length, 0, 'a draft of other English is not offered');
    }
  }
});

test('every shipped AI translation can be said: plurals resolve and nothing is left in braces', async () => {
  for (const code of STARTER_LANGUAGES) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8')) as Record<string, string>;
    for (const message of messages.filter(message => message.key in pack)) {
      // Every count a language may treat differently: one, a few, many, and none.
      for (const count of [0, 1, 2, 3, 5, 11, 21, 22, 25, 101]) {
        const params = Object.fromEntries(messagePlaceholders(message.english).map(name => [name, name === 'count' ? count : `<${name}>`]));
        const said = formatMessage(pack[message.key], params, code);
        // A # is the count inside a plural; elsewhere it may be a number sign of the text's own.
        assert.doesNotMatch(said, /\bplural\b/.test(pack[message.key]) ? /[{}#]/ : /[{}]/, `${code} ${message.key} with ${count}: ${said}`);
        if ('count' in params && /\bplural\b/.test(pack[message.key])) assert.match(said, new RegExp(String(count)), `${code} ${message.key} with ${count}: ${said}`);
      }
    }
  }
  // The ticker's lines as a Japanese and a Russian reader is given them.
  const ja = JSON.parse(fs.readFileSync('lib/i18n/starter/ja.json', 'utf8')) as Record<string, string>;
  const ru = JSON.parse(fs.readFileSync('lib/i18n/starter/ru.json', 'utf8')) as Record<string, string>;
  assert.equal(formatMessage(ja['home:ticker.annihilation'], { time: formatMessage(ja['home:ticker.days'], { count: 3 }, 'ja') }, 'ja'), '殲滅作戦の終了まであと 3日');
  assert.deepEqual([1, 3, 5, 21].map(count => formatMessage(ru['home:ticker.hours'], { count }, 'ru')), ['1 час', '3 часа', '5 часов', '21 час']);
});

/*
 * The two endpoints themselves, as a signed-in editor's and a reader's browser call them, over
 * the same database. The editor is recognised the way production does it: a Cloudflare Access
 * token, here signed by a key made for the test and served as the issuer's key set.
 */
test('the endpoints add a language from the AI text, save, publish, fill and remove it, and refuse a stranger', async () => {
  const totalMessages = (await readSiteText()).messages.length;
  const { exportJWK, generateKeyPair, SignJWT } = await import('jose');
  const { default: languages } = await import('../../pages/api/dashboard/languages');
  const { default: siteText } = await import('../../pages/api/site-text');
  const { sqlite, db } = database();
  const origin = 'https://admin.test', issuer = 'https://arkpedia-test.cloudflareaccess.com', audience = 'test-audience';
  const context = Symbol.for('__cloudflare-context__');
  const scope = globalThis as unknown as Record<symbol, unknown>;
  const before = { context: scope[context], fetch: globalThis.fetch };
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'RS256', use: 'sig' };
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    assert.equal(String(input instanceof Request ? input.url : input), `${issuer}/cdn-cgi/access/certs`, 'nothing but the key set is fetched');
    return Response.json({ keys: [jwk] });
  }) as typeof fetch;
  scope[context] = { env: { ARKPEDIA_DASHBOARD_ORIGIN: origin, ARKPEDIA_DASHBOARD_ACCESS_ISSUER: issuer, ARKPEDIA_DASHBOARD_ACCESS_AUD: audience, ARKPEDIA_ACCOUNTS_DB: db }, ctx: {}, cf: {} };
  const token = await new SignJWT({ email: 'editor@example.org' }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(issuer).setAudience(audience).setSubject('editor').setIssuedAt().setExpirationTime('5m').sign(privateKey);

  type Handler = (req: never, res: never) => unknown;
  const call = async (handler: Handler, method: string, query: Record<string, string>, body?: unknown, headers: Record<string, string> = {}) => {
    const answer = { status: 200, body: undefined as unknown };
    const res = { setHeader() { return res; }, status(code: number) { answer.status = code; return res; }, json(value: unknown) { answer.body = value; return res; }, end() { return res; } };
    await handler({ method, query, body, headers: { host: 'admin.test', ...headers } } as never, res as never);
    return answer as { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const signed = { 'cf-access-jwt-assertion': token };
  const write = { ...signed, origin, 'content-type': 'application/json' };
  const post = (body: unknown, headers: Record<string, string> = write) => call(languages as Handler, 'POST', {}, body, headers);

  try {
    // Nobody without Access reads or writes, and a write from another origin is refused.
    assert.equal((await call(languages as Handler, 'GET', {})).status, 403);
    assert.equal((await post({ action: 'add', ...japanese }, { origin, 'content-type': 'application/json' })).status, 403);
    assert.equal((await post({ action: 'add', ...japanese }, { ...signed, origin: 'https://elsewhere.test', 'content-type': 'application/json' })).status, 403);
    assert.equal((await post({ action: 'add', ...japanese }, { ...signed, origin })).status, 415);

    const empty = await call(languages as Handler, 'GET', {}, undefined, signed);
    assert.deepEqual([empty.status, empty.body.available, empty.body.languages, empty.body.messages], [200, true, [], totalMessages]);

    // The AI packs may lag the English (text moves onto the layer first), so what a starter
    // fill lays down is what each pack holds, not every message.
    // The written records' drafts come along beside the pack, for the records the text layer shows.
    const shown = (await readSiteText()).messages;
    const held = (code: string) => {
      const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
      const pack = { ...read(`lib/i18n/record-drafts/${code}.json`), ...read(`lib/i18n/starter/${code}.json`) };
      return shown.filter(message => message.key in pack).length;
    };
    const jaHeld = held('ja'), koHeld = held('ko');
    const added = await post({ action: 'add', ...japanese, starter: true });
    assert.equal(added.status, 201);
    assert.deepEqual([added.body.language.status, added.body.language.progress.unchecked, added.body.language.progress.reviewed], ['hidden', jaHeld, 0]);
    assert.equal(added.body.language.editor, 'editor@example.org');
    assert.equal((await post({ action: 'add', ...japanese })).status, 409);
    assert.equal((await post({ action: 'add', ...japanese, code: 'en' })).status, 400);

    // A hidden language is sent to nobody, a preview only to the preview link.
    assert.equal((await call(siteText as Handler, 'GET', { lang: 'ja', preview: '1' })).status, 404);
    const key = messages[0].key;
    const refused = await post({ action: 'save', code: 'ja', edits: [{ key: messages.find(message => message.english.includes('{'))!.key, value: 'no placeholder', reviewed: true }] });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.refused.length, 1);
    const saved = await post({ action: 'save', code: 'ja', edits: [{ key, value: '手で直した', reviewed: true }] });
    assert.deepEqual([saved.status, saved.body.stored, saved.body.language.progress.reviewed], [200, 1, 1]);
    assert.deepEqual(saved.body.rows.find((row: { key: string }) => row.key === key).state, 'reviewed');

    const preview = await post({ action: 'update', language: { ...saved.body.language, status: 'preview' } });
    assert.equal(preview.status, 200);
    assert.equal((await post({ action: 'update', language: { ...saved.body.language, status: 'live' } })).status, 409, 'a stale revision is refused');
    assert.equal((await call(siteText as Handler, 'GET', { lang: 'ja' })).status, 404);
    assert.equal((await call(siteText as Handler, 'GET', { lang: 'ja', preview: '1' })).body.messages[key], '手で直した');
    const live = await post({ action: 'update', language: { ...preview.body.language, status: 'live' } });
    const pack = await call(siteText as Handler, 'GET', { lang: 'ja' });
    assert.deepEqual([live.status, pack.status, pack.body.lang, pack.body.name, Object.keys(pack.body.messages).length], [200, 200, 'ja', '日本語', jaHeld]);
    assert.deepEqual((await readLiveLanguages(db)).map(language => language.code), ['ja']);

    const imported = await post({ action: 'import', code: 'ja', as: 'reviewed', entries: { [messages[1].key]: '取り込み', 'no:such.key': 'x' } });
    assert.deepEqual([imported.status, imported.body.stored, imported.body.refused.length], [200, 1, 1]);
    const one = await call(languages as Handler, 'GET', { language: 'ja' }, undefined, signed);
    assert.equal(one.body.language.progress.reviewed, 2);
    assert.equal((await call(languages as Handler, 'GET', { language: 'ko' }, undefined, signed)).status, 404);
    assert.equal((await call(languages as Handler, 'PUT', {}, {}, write)).status, 405);
    assert.equal((await post({ action: 'rename' })).status, 400);

    assert.equal((await post({ action: 'remove', code: 'ja', revision: live.body.language.revision - 1 })).status, 409);
    assert.deepEqual((await post({ action: 'remove', code: 'ja', revision: live.body.language.revision })).body, { removed: 'ja' });
    assert.equal((await call(siteText as Handler, 'GET', { lang: 'ja' })).status, 404);
    assert.equal((sqlite.prepare('SELECT COUNT(*) AS rows FROM site_translations').get() as { rows: number }).rows, 0);

    // Text added to the layer after a language was made: one action lays the shipped AI
    // translation under what is missing, and leaves a translation that stands alone.
    const korean = await post({ action: 'add', code: 'ko', name: 'Korean', nativeName: '한국어' });
    assert.deepEqual([korean.status, korean.body.language.progress.missing], [201, totalMessages]);
    await post({ action: 'save', code: 'ko', edits: [{ key, value: '손으로 쓴 번역', reviewed: true }] });
    const filled = await post({ action: 'fill', code: 'ko' });
    assert.deepEqual([filled.status, filled.body.stored, filled.body.kept, filled.body.refused.length], [200, koHeld - 1, 1, 0]);
    assert.deepEqual([filled.body.language.progress.missing, filled.body.language.progress.reviewed, filled.body.language.progress.unchecked], [totalMessages - koHeld, 1, koHeld - 1]);
    assert.equal(filled.body.rows.find((row: { key: string }) => row.key === key).value, '손으로 쓴 번역');
    const again = await post({ action: 'fill', code: 'ko' });
    assert.deepEqual([again.status, again.body.stored, again.body.kept], [200, 0, koHeld]);
    const polish = await post({ action: 'add', code: 'pl', name: 'Polish', nativeName: 'Polski' });
    assert.equal((await post({ action: 'fill', code: 'pl' })).status, 400, 'no AI translation is shipped for Polish');
    assert.equal((await post({ action: 'fill', code: 'xx' })).status, 400);
    for (const language of [again.body.language, polish.body.language]) assert.equal((await post({ action: 'remove', code: language.code, revision: language.revision })).status, 200);

    // Before the migration the view is told so and a save is refused, neither with a crash.
    const bare = database(['0037_navigation_settings']);
    try {
      (scope[context] as { env: Record<string, unknown> }).env.ARKPEDIA_ACCOUNTS_DB = bare.db;
      const told = await call(languages as Handler, 'GET', {}, undefined, signed);
      assert.deepEqual([told.status, told.body.available, told.body.languages], [200, false, []]);
      assert.equal((await post({ action: 'add', ...japanese })).status, 503);
      assert.equal((await call(siteText as Handler, 'GET', { lang: 'ja', preview: '1' })).status, 404);
    } finally { bare.sqlite.close(); }

    // Only genuinely absent or unoffered languages should end a reader's preview.
    const env = (scope[context] as { env: Record<string, unknown> }).env;
    env.ARKPEDIA_ACCOUNTS_DB = { prepare() { throw Error('D1 database is locked'); } };
    const read = (host: string) => call(siteText as Handler, 'GET', { lang: 'ja', preview: '1' }, undefined, { host });
    const busy = await read('www.arkpedia.net');
    assert.equal(busy.status, 503);
    assert.doesNotMatch(JSON.stringify(busy.body), /D1|locked|messages/);
    delete env.ARKPEDIA_ACCOUNTS_DB;
    assert.equal((await read('preview.arkpedia.net')).status, 503);
    assert.equal((await read('127.0.0.1:3000')).status, 200);
    env.ARKPEDIA_DEPLOYMENT_ROLE = 'production';
    assert.equal((await read('alternate.test')).status, 503);
  } finally {
    scope[context] = before.context;
    globalThis.fetch = before.fetch;
    sqlite.close();
  }
});

test('rarity is written 6★ in English and in every starter language, never spelled out or turned around', () => {
  /* The owner's rule (2026-12-09): one form everywhere, the one the English site already uses on
     its filters, cards and banners. A screen reader's "{rarity} stars" is a placeholder, not a rarity. */
  const wrong: string[] = [];
  for (const message of siteMessages()) if (RARITY_IN_ENGLISH.test(message.english)) wrong.push(`en ${message.key}: ${message.english}`);
  for (const code of STARTER_LANGUAGES) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8')) as Record<string, string>;
    for (const [key, value] of Object.entries(pack)) if (RARITY_IN_TRANSLATION.test(value)) wrong.push(`${code} ${key}: ${value}`);
  }
  assert.deepEqual(wrong, []);
});

test('a message moved onto the layer before its translation is left out of every language, not refused', async () => {
  const added = [...messages, { key: 'home:freshly.moved', feature: 'home', english: 'Text moved before anyone translated it', hash: sourceHash('Text moved before anyone translated it') }];
  for (const code of STARTER_LANGUAGES) {
    const before = await starterEdits(code, messages);
    const after = await starterEdits(code, added);
    assert.equal(after.length, before.length, code);
    assert.equal(after.some(edit => edit.key === 'home:freshly.moved'), false, code);
  }
});

test('only published Admin offline events offer source-matched title overrides', async () => {
  const { sqlite, db } = database(['0037_navigation_settings', '0039_offline_events', '0043_site_languages']);
  const event = { name: 'Original event title', country: 'Japan', lat: 35, lng: 139, startTime: '2026-12-10T00:00:00Z', url: 'https://example.com/event' };
  try {
    sqlite.prepare("INSERT INTO offline_events (id, event_key, payload, published_at, updated_at, actor) VALUES ('fixture', 'key', ?, NULL, 0, 'fixture')").run(JSON.stringify(event));
    const address = recordEditorialKey('record-community-events', offlineEditorialId(event), 'title', event.name);
    assert.ok(!(await currentMessages(db, [])).some(row => row.key === address));
    sqlite.exec("UPDATE offline_events SET published_at = 1");
    const [offered] = await currentMessages(db, []);
    assert.equal(offered.key, address);
    assert.equal(offered.english, event.name);
    assert.equal(offered.hash, sourceHash(event.name));
  } finally { sqlite.close(); }
});

test('a draft keeps the English\'s numbers, and a scale word may become the language\'s own unit', () => {
  const english = 'Exclude a joke enemy with 100 million HP.';
  for (const kept of ['HP1億のネタ敵を除外', 'HP 1억의 적 제외', '排除HP1亿的敌人', 'Exclure un ennemi à 100 millions de PV']) assert.deepEqual(missingNumbers(english, kept), [], kept);
  // A decimal comma is the same number; a comma before three digits still groups thousands.
  assert.deepEqual(missingNumbers('A 62.5 Hz tone', 'Ein 62,5-Hz-Ton'), []);
  assert.deepEqual(missingNumbers('Costs 2,110', 'Kostet 2\u00a0110'), []);
  assert.deepEqual(missingNumbers('A 62.5 Hz tone', 'Ein 625-Hz-Ton'), ['62.5']);
  assert.deepEqual(missingNumbers(english, 'HP2億の敵'), ['100'], 'the value must match');
  assert.deepEqual(missingNumbers('Costs 3,000 LMD for 2 items.', '2個で3000龍門幣'), []);
  assert.deepEqual(missingNumbers('Costs 3,000 LMD for 2 items.', '2個で龍門幣'), ['3000']);
  assert.deepEqual(missingNumbers('Gallus2 and 2 allies', 'GALLUS²と味方2人'), []);
  assert.deepEqual(missingNumbers('Gallus2 and 2 allies', 'GALLUS²'), ['2']);
  assert.deepEqual(missingNumbers('Gallus2 and 2 allies', 'GALLUS² / GALLUS²'), ['2']);
  assert.deepEqual(missingNumbers('2 allies', 'GALLUS²'), ['2']);
  assert.deepEqual(missingNumbers('Gallus2', 'GALLUS²x'), ['2']);
});

/* Cloudflare allows a Worker invocation 1,000 D1 calls on the paid plan. Adding a language with
   its whole AI translation (every message, 9,254 on 2026-12-11) is one request: its batches of
   50 must stay well inside that, or the add stops partway. */
const D1_CALLS_PER_REQUEST = 1000;
test('a language added with its whole AI translation stores every message within one request\'s D1 calls', async () => {
  for (const code of STARTER_LANGUAGES) {
    const { sqlite, db } = database();
    try {
      let calls = 0;
      const counted = { ...db, prepare: db.prepare.bind(db), batch: (statements: Parameters<D1Database['batch']>[0]) => { calls += 1; return db.batch(statements); } } as unknown as D1Database;
      const starter = await starterEdits(code, messages);
      const created = await addLanguage(counted, { code, name: code, nativeName: code }, 'first@example.org', starter, hashes);
      assert.ok(created, code);
      assert.ok(calls < D1_CALLS_PER_REQUEST / 2, `${code}: ${calls} D1 batches in one add`);
      const stored = await readTranslations(db, code);
      assert.equal(stored.length, starter.length, `${code}: every AI translation is stored`);
      assert.equal(Object.keys(readerPack(messages, stored)).length, starter.length);
      assert.equal(plannedImport(messages, stored, Object.fromEntries(starter.map(edit => [edit.key, edit.value!])), 'ai').edits.length, 0, `${code}: a fill after the add has nothing left`);
    } finally { sqlite.close(); }
  }
});

test('Global client terminology reaches existing operator and CCB translations without replacing other copy', async () => {
  const { currentOperatorLabels } = await import('../../lib/i18n/starterPacks');
  for (const code of ENGLISH_CLIENT_LANGUAGES) {
    const values = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8'));
    const pack = operatorLabelPack(code, messages, values);
    for (const key of ['operators:section.mastery', 'operators:section.masteryPriorities', 'operators:talents.potential',
      'operators:statsPanel.trust', 'ccb:stats.blockCount', 'ccb:team.potential', 'ccb:team.trustLabel']) {
      const sourceHash = hashes.get(key)!;
      assert.deepEqual(pack[key], { sourceHash, value: values[key] }, `${code}: ${key}`);
      const row = { key, sourceHash, value: 'older', origin: 'ai' as const, reviewed: false, updatedAt: '', editor: null };
      assert.deepEqual(currentOperatorLabels([row], pack), [{ ...row, value: values[key] }]);
      for (const pinned of [{ ...row, origin: 'manual' as const }, { ...row, reviewed: true }, { ...row, sourceHash: 'stale' }]) {
        assert.deepEqual(currentOperatorLabels([pinned], pack), [pinned]);
      }
    }
    for (const key of ['operators:roster.search', 'ccb:team.searchLabel', 'chrome:skip']) assert.ok(!(key in pack));
    if (code === 'de') {
      assert.equal(pack['operators:section.mastery'].value, 'Mastery');
      assert.equal(pack['operators:section.potential'].value, 'Potential');
      assert.equal(pack['operators:statsPanel.trust'].value, 'Trust');
    }
  }
  for (const code of ['ja', 'ko', 'zh-CN', 'zh-TW']) {
    assert.deepEqual(operatorLabelPack(code, messages, { 'operators:section.mastery': 'Mastery' }), {});
  }
});

test('a terminology update refreshes unreviewed AI labels only against their original English', async () => {
  const { currentOperatorLabels } = await import('../../lib/i18n/starterPacks');
  const key = 'operators:section.modules';
  const row = { key, value: 'Modules', sourceHash: 'en', reviewed: false, origin: 'ai' as const, updatedAt: '', editor: null };
  const labels = { [key]: { sourceHash: 'en', value: 'Módulos' } };
  assert.deepEqual(currentOperatorLabels([row], labels), [{ ...row, value: 'Módulos' }]);
  for (const pinned of [{ ...row, origin: 'manual' as const }, { ...row, reviewed: true },
    { ...row, sourceHash: 'older' }, { ...row, key: 'different' }]) {
    assert.deepEqual(currentOperatorLabels([pinned], labels), [pinned]);
  }
  assert.deepEqual(currentOperatorLabels([], labels), []);
});

test('editor and file import preserve separators and intentional sentence spacing only', async () => {
  const { translationValue } = await import('../../lib/i18n/languageModel');
  const entries = {
    'account:summary.join': ', ',
    'account:unheld.partsJoin': ' und ',
    'account:summary.training': ' Skill {skill} von {operator} zählt als Mastery {mastery}.',
    'account:page.registered': 'Seit {date} ({age}). ',
    'chrome:account.mine': '  Konto  ',
  };
  const result = plannedImport(messages, [], entries, 'reviewed');
  assert.deepEqual(result.refused, []);
  for (const { key, value } of result.edits) {
    const raw = entries[key as keyof typeof entries];
    assert.equal(value, key === 'chrome:account.mine' ? 'Konto' : raw);
    assert.equal(translationValue(messages.find(item => item.key === key)?.english, raw), value);
  }
  assert.equal(translationValue(' and ', '   '), '');
  assert.equal(plannedImport(messages, [], { 'account:summary.join': ' ' }, 'ai').refused.length, 1);
});

test('guarded revisions match both stored AI wording and the labels previously shown over it', async () => {
  const { currentOperatorLabels } = await import('../../lib/i18n/starterPacks');
  const revisions = JSON.parse(fs.readFileSync('scripts/build/operator-label-revisions.json', 'utf8'));
  // The terminology refresh changed what the editor displayed without rewriting the stored value.
  for (const [code, key, ...prior] of [
    ['de', 'operators:skills.priorityGuide', 'Meisterschafts-Prioritäten-Guide', 'Leitfaden zur Mastery-Priorität'],
    ['th', 'operators:talents.potential', 'ระดับ Potential พรสวรรค์', 'ระดับ Potential ของ Talent'],
    ['de', 'events:dorm.trustTap', '{operator}: Vertrauens-Tippen'],
  ]) {
    const values = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8'));
    const pack = operatorLabelPack(code, messages, values, revisions[code]);
    for (const value of prior) {
      const row = { key, sourceHash: hashes.get(key)!, value, origin: 'ai' as const, reviewed: false, editor: null, updatedAt: '' };
      assert.deepEqual(currentOperatorLabels([row], pack), [{ ...row, value: values[key] }], `${code} ${key}`);
      for (const saved of [{ ...row, reviewed: true }, { ...row, origin: 'manual' as const },
        { ...row, value: value + '!' }, { ...row, sourceHash: 'different' }]) {
        assert.deepEqual(currentOperatorLabels([saved], pack), [saved]);
      }
    }
  }
});

test('the Terminal, section heading and page title agree on stage terminology', () => {
  for (const lang of STARTER_LANGUAGES) {
    const starter = JSON.parse(fs.readFileSync(`lib/i18n/starter/${lang}.json`, 'utf8'));
    for (const [section, tab] of [['explore', 'exploration'], ['regular', 'regular'], ['seasonal', 'seasonal']]) {
      const title = starter['stages:terminal.' + tab];
      assert.ok(title, lang + ' ' + tab);
      for (const suffix of ['title', 'heading']) assert.equal(starter[`stages:${section}.${suffix}`], title, lang + ' ' + tab);
      if (section === 'explore') assert.equal(starter['stages:home.exploration'], title, lang);
    }
    if (lang === 'ms') {
      assert.equal(starter['nav:item./stages'], 'Peringkat');
      assert.equal(starter['farming:eventStages'], 'Peringkat acara');
      assert.match(starter['operators:modules.stage'], /^Tahap Modul$/);
    }
  }
});

test('new technique definitions mentioning skills have no automatic Malay override', () => {
  const key = 'record-techniques:definition.example.' + sourceHash('Cannot use skills.');
  const source = [{ key, english: 'Cannot use skills.', hash: sourceHash('Cannot use skills.') }];
  const values = { [key]: 'Tidak boleh menggunakan Skill.' };
  assert.deepEqual(operatorLabelPack('ms', source, values), {});
  const previous = [sourceHash('Tidak boleh menggunakan kemahiran.')];
  assert.deepEqual(operatorLabelPack('ms', source, values, { [key]: previous })[key].previous, previous);
});

test('revised labels reach only previously shipped, unreviewed AI rows, including record drafts', async () => {
  const { currentOperatorLabels } = await import('../../lib/i18n/starterPacks');
  const revisions: Record<string, Record<string, string[]>> = JSON.parse(fs.readFileSync('scripts/build/operator-label-revisions.json', 'utf8'));
  const records: Record<string, string> = JSON.parse(fs.readFileSync('lib/i18n/record-drafts/sources.json', 'utf8'));
  const sources = [...messages, ...Object.entries(records).map(([key, english]) => ({ key, english, hash: sourceHash(english) }))];
  for (const code of STARTER_LANGUAGES) {
    const read = (dir: string) => JSON.parse(fs.readFileSync(`lib/i18n/${dir}/${code}.json`, 'utf8'));
    const values = { ...read('record-drafts'), ...read('starter') };
    const pack = operatorLabelPack(code, sources, values, revisions[code]);
    for (const [key, previous] of Object.entries(revisions[code])) {
      assert.ok(previous.length && pack[key]?.previous?.length, `${code} ${key}`);
      assert.ok(previous.every(hash => /^[a-z0-9]+$/.test(hash)));
      assert.equal(pack[key].value, values[key]);
      const custom = { key, sourceHash: pack[key].sourceHash, value: 'custom', origin: 'ai' as const, reviewed: false, updatedAt: '', editor: null };
      assert.deepEqual(currentOperatorLabels([custom], pack), [custom]);
    }
    const key = 'account:summary.join';
    if (values[key] === ', ') {
      const row = { key, sourceHash: hashes.get(key)!, value: ',', origin: 'ai' as const, reviewed: false, updatedAt: '', editor: null };
      assert.deepEqual(currentOperatorLabels([row], pack), [{ ...row, value: ', ' }]);
      for (const protectedRow of [{ ...row, reviewed: true }, { ...row, origin: 'manual' as const }, { ...row, sourceHash: 'old' }]) {
        assert.deepEqual(currentOperatorLabels([protectedRow], pack), [protectedRow]);
      }
    }
    assert.ok(!Object.keys(revisions[code]).some(k => k.startsWith('record-story-map:')));
  }
});

test('import counts, training and omitted entries remain readable with old trimmed rows', async () => {
  const { summarySeparator, summarySentences } = await import('../../lib/account/summarySpacing');
  for (const code of STARTER_LANGUAGES) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8'));
    for (const key of ['summary.join', 'unheld.partsJoin', 'unheld.namesJoin']) {
      const separator = pack['account:' + key];
      assert.equal(summarySeparator(code, separator.trim()), separator, `${code}: ${key}`);
    }
    const gap = /^(?:zh|ja)/.test(code) ? '' : ' ';
    assert.equal(summarySentences(code, 'A.', '', 'B.', ' C.'), 'A.' + gap + 'B.' + gap + 'C.');
    const phrase = (key: string, params = {}) => formatMessage(pack['account:' + key], params, code);
    const trained = phrase('summary.training', { operator: 'Angelina', skill: 2, mastery: 3 });
    const pulls = phrase('summary.pulls', { count: 0, shown: '0' });
    const failed = phrase('summary.pullsFailed', { error: 'X' });
    const skipped = phrase('unheld.skipped', { parts: 'Y' });
    for (const status of [pulls, failed]) {
      const old = [trained, status, skipped].map(s => s.trim());
      assert.equal(summarySentences(code, ...old), old.join(gap));
      assert.equal(summarySentences(code, trained, status, skipped), old.join(gap));
    }
  }
});
