import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import readerReports from '../../pages/api/translation-reports';
import reviews from '../../pages/api/dashboard/translation-reports';
import { draftKey } from '../../lib/i18n/review/game';
import { translationVersion, type ReportGroup, type ReportPage, type ReportState, type TranslationRef } from '../../lib/i18n/review/model';
import { storeChanges } from '../../lib/i18n/review/save';
import { sourceHash } from '../../lib/i18n/siteText';
import { fileReport, reportDetail, reportPage } from '../../lib/i18n/reports/store';
import { admitReport } from '../../lib/i18n/reports/submission';
import { invoke, translationContext, translationDatabase } from './helpers/translationContext';

const migration = fs.readFileSync('migrations/accounts/0048_translation_reports.sql', 'utf8');
const language = 'de', english = 'All', value = 'Alle';
const ref = { language, document: 'site', key: 'filter:all', version: translationVersion(english, value) };
const origin = 'https://www.arkpedia.net';
const reader = { origin, host: 'www.arkpedia.net', 'cf-connecting-ip': '192.0.2.17', 'content-type': 'application/json' };
const limits = { limit: async () => ({ success: true }) };
const settings = {
  BETTER_AUTH_SECRET: 'synthetic-tests-only'.repeat(3), ARKPEDIA_AUTH_URL: origin,
  ACCOUNT_IP_LIMIT: limits, ACCOUNT_TRAFFIC_LIMIT: limits,
};

test('only scoped reviewers see individual reports, exact version confirmations clear on edits without losing the original context', async () => {
  const previous = process.env.ARKPEDIA_CONTENT_DISABLED;
  process.env.ARKPEDIA_CONTENT_DISABLED = '1';
  const t = await translationContext();
  const { db, sqlite } = t;
  const cwd = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reports-test-'));
  try {
    Object.assign(t.env, settings);
    sqlite.exec(migration);
    sqlite.prepare('INSERT INTO translation_access VALUES (?,?,?,?)').run(t.team, 'translator@example.org', 'translator', '["de"]');
    for (const code of ['de', 'fr']) {
      sqlite.prepare("INSERT INTO site_languages(code,name,native_name,status,updated_at) VALUES (?,?,?,'preview','then')").run(code, code, code);
    }

    process.chdir(dir);
    const fixture = (name: string, data: unknown) => {
      fs.mkdirSync(path.dirname(name), { recursive: true });
      fs.writeFileSync(name, JSON.stringify(data));
    };
    const keys = [ref.key, 'other:all', 'missing:all'];
    fixture('public/_site-text/en.json', {
      features: [], messages: keys.map(key => ({ key, feature: key.split(':')[0], english, hash: sourceHash(english) })),
    });
    fixture('public/editorial-record-text.json', []);
    for (const key of keys.slice(0, 2)) {
      sqlite.prepare("INSERT INTO site_translations(language,key,value,source_hash,origin,updated_at) VALUES (?,?,?,?,'ai','then')")
        .run(language, key, value, sourceHash(english));
    }
    const id = 'char_291_aglina';
    const operator = { language, document: 'operator:' + id, key: draftKey(english), version: ref.version };
    fixture('public/_site-text/operators/index.json', [{ id, name: 'Angelina' }]);
    fixture('public/_site-text/operators/' + id + '.json', { sections: { skills: [english] }, reference: {}, buffs: {} });
    fixture('public/_operator-drafts/de/' + id + '.json', { version: 1, id, lang: language, text: { [english]: value } });

    const signed = await t.headers();
    const page = async (query: Record<string, string> = {}) =>
      (await invoke(reviews, signed, { language, ...query })).data as ReportPage;
    const post = (reference: TranslationRef, suggestion?: string, ip = '192.0.2.17', preview = true) =>
      invoke(readerReports, { ...reader, 'cf-connecting-ip': ip }, {}, { ref: reference, preview, suggestion });
    const publicList = async (preview = '1') => (await invoke(readerReports, {}, { language, preview })).data;
    const decide = (group: ReportGroup, state: ReportState, auth = signed) =>
      invoke(reviews, auth, {}, { ref: group.ref, revision: group.revision, state });

    assert.equal((await post(ref, undefined, '192.0.2.1', false)).status, 409, 'Preview must be explicitly selected');
    assert.equal((await post({ ...ref, key: keys[2], version: translationVersion(english, english) })).status, 409, 'English fallback is not a translation');
    assert.equal((await post({ ...ref, key: 'unknown:line' })).status, 409);
    assert.equal((await post({ ...ref, version: 'wrong.words' })).status, 409);
    assert.deepEqual((await post(ref, ' Alle auswählen ')).data, { received: true });
    assert.deepEqual((await post(ref, 'Second suggestion')).data, { received: true });
    const original = (await page()).items[0];
    assert.equal((await post({ ...ref, language: 'fr' })).status, 409, 'same text cannot cross languages');
    assert.deepEqual((await invoke(readerReports, {}, { language: 'fr', preview: '1' })).data, { confirmed: [] });
    assert.equal(original.count, 1);
    assert.deepEqual(original.suggestions, [' Alle auswählen ']);
    assert.equal(original.value, value);
    assert.equal(original.english, english);
    assert.equal(original.state, 'open');
    assert.deepEqual(await publicList(), { confirmed: [] });
    assert.deepEqual((await invoke(reviews, signed, { language, state: 'pending' })).data, { pending: [ref] });
    assert.equal((await invoke(reviews, {}, { language })).status, 403);
    assert.equal((await invoke(reviews, signed, { language: 'fr' })).status, 403);
    assert.equal((await invoke(reviews, signed, { language, state: 'all', cursor: 'bad' })).status, 400);
    assert.equal((await invoke(reviews, signed, { language, document: ref.document })).status, 400);
    assert.equal((await invoke(reviews, signed, { language: 'fr' }, { ref, revision: original.revision, state: 'confirmed' })).status, 400);
    assert.equal((await decide({ ...original, ref: { ...ref, language: 'fr' } }, 'confirmed')).status, 403);
    assert.equal((await decide(original, 'confirmed', { ...signed, origin })).status, 403);
    assert.equal((await decide(original, 'confirmed', { ...signed, 'content-type': 'text/plain' })).status, 415);

    await post(ref, 'Alle anzeigen', '192.0.2.19');
    assert.equal((await decide(original, 'confirmed')).status, 409, 'another reader has reported it');
    const current = (await page(ref)).items[0];
    assert.equal(current.count, 2);
    assert.equal(current.suggestions.length, 2);
    assert.deepEqual((await page({ ...ref, key: 'other:all' })).items, [], 'same words under a different key are independent');
    const approved = await decide(current, 'confirmed');
    assert.equal(approved.status, 200);
    assert.equal(approved.headers['Cache-Control'], 'private, no-store');
    assert.deepEqual(await publicList(), { confirmed: [ref] });
    assert.deepEqual(await publicList('0'), { confirmed: [] });
    assert.equal((await decide(current, 'dismissed')).status, 409);
    assert.equal((await page()).items.length, 0);

    const mark = (await page({ state: 'confirmed' })).items[0];
    assert.equal((await decide(mark, 'dismissed', await t.headers(t.admin))).status, 200);
    assert.deepEqual(await publicList(), { confirmed: [] });
    assert.equal((await decide((await page(ref)).items[0], 'open')).status, 200);
    assert.equal((await decide((await page(ref)).items[0], 'confirmed')).status, 200);
    const beforeEdit = (await page(ref)).items[0];
    await storeChanges(db, language, 'site', [{ key: ref.key, source: sourceHash(english), value: 'Alle anzeigen',
      origin: 'manual', reviewed: true, previous: 'then' }], 'translator@example.org');
    assert.deepEqual(await publicList(), { confirmed: [] }, 'stale reports do not transfer to revised wording');
    assert.equal((await post(ref)).status, 409);
    assert.equal((await decide(beforeEdit, 'confirmed')).status, 409);
    assert.equal((await decide(beforeEdit, 'resolved')).status, 200, 'the prior wording may still be resolved after save');
    const refreshed = { ...ref, version: translationVersion(english, 'Alle anzeigen') };
    assert.equal((await post(refreshed)).status, 200);
    assert.equal((await page(refreshed)).items[0].count, 1);
    assert.equal((await page(ref)).items[0].state, 'resolved');

    assert.equal((await post(operator, 'HP < 30%\nATK +{amount}')).status, 200);
    const game = (await page(operator)).items[0];
    assert.equal(game.context, 'Angelina · Skills');
    assert.deepEqual(game.suggestions, ['HP < 30%\nATK +{amount}']);
    assert.match(game.href!, /^\/operators\/Angelina/);
    assert.equal((await decide(game, 'confirmed')).status, 200);
    assert.deepEqual(await publicList(), { confirmed: [operator] });
    await storeChanges(db, language, operator.document, [{ key: operator.key, source: english, value: 'Alle',
      origin: 'manual', reviewed: true, previous: null }], 'translator@example.org');
    assert.deepEqual(await publicList(), { confirmed: [operator] }, 'review alone preserves this wording');
    const row = sqlite.prepare('SELECT updated_at FROM content_translations').get();
    await storeChanges(db, language, operator.document, [{ key: operator.key, source: english, value: 'Alle Ziele',
      origin: 'manual', reviewed: true, previous: row?.updated_at == null ? null : String(row.updated_at) }], 'translator@example.org');
    assert.deepEqual(await publicList(), { confirmed: [] });
    const storage = JSON.stringify(['translation_reports', 'translation_report_receipts', 'translation_report_limits']
      .map(table => sqlite.prepare('SELECT * FROM ' + table).all()));
    assert.doesNotMatch(storage, /192\.0\.2\.|translator@|synthetic-tests|Second suggestion|cf-access|admin\.test/);
    const hashes = sqlite.prepare('SELECT digest FROM translation_report_receipts').all();
    assert.equal(new Set(hashes.map(row => String(row.digest))).size, 4, 'no receipt joins across versions or keys');
    sqlite.exec("UPDATE site_languages SET status='hidden'");
    assert.deepEqual(await publicList(), { confirmed: [] });
    assert.equal((await post(refreshed)).status, 409);
    sqlite.exec('DELETE FROM site_languages');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM translation_report_receipts').get()?.n, 0);
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
    if (previous === undefined) delete process.env.ARKPEDIA_CONTENT_DISABLED;
    else process.env.ARKPEDIA_CONTENT_DISABLED = previous;
    t.close();
  }
});

test('reader input stays narrow, rejects forwarded identity, fails closed, and throttles before any catalogue read', async () => {
  const t = await translationContext();
  try {
    t.sqlite.exec(migration);
    const body = { ref, preview: true };
    const submit = (extra = {}, headers: Record<string, string> = reader) => invoke(readerReports, headers, {}, { ...body, ...extra });
    assert.equal((await submit()).status, 403, 'missing configured origin');
    Object.assign(t.env, settings);
    assert.equal((await submit({}, { ...reader, host: 'rogue.test' })).status, 403);
    assert.equal((await submit({}, { ...reader, origin: 'https://rogue.test' })).status, 403);
    assert.equal((await submit({}, { ...reader, 'content-type': 'text/plain' })).status, 415);
    assert.equal((await submit({}, { ...reader, 'cf-connecting-ip': '', 'x-forwarded-for': '192.0.2.1' })).status, 503);
    for (const payload of [
      { text: 'selection' }, { url: '/account?private=test' }, { preview: '1' },
      { ref: { ...ref, english: 'forged' } }, { ref: { ...ref, language: 'en' } },
      { ref: { ...ref, document: 'guide:../admin' } }, { ref: { ...ref, key: 'x'.repeat(251) } },
      { ref: { ...ref, version: ['bad'] } }, { ref: { ...ref, key: 'title\n' } },
    ]) assert.equal((await submit(payload)).status, 400);
    for (const suggestion of [42, {}, 'a'.repeat(1001), 'x\u0000', 'A\u202eB', '<img src=x>', 'https://bad.test',
      'token=fake', 'someone@example.org', 'IP 192.0.2.5', 'id 123456789', 'IP 2001:db8::11',
      '/account?uid=123456', '/my-profile?key=abc', '@player42', 'Authorization: test', 'uid=123456']) {
      assert.equal((await submit({ suggestion })).status, 422);
    }
    assert.equal(t.sqlite.prepare('SELECT COUNT(*) AS n FROM translation_report_limits').get()?.n, 0);
    Object.assign(t.env, { ACCOUNT_IP_LIMIT: { limit: async () => ({ success: false }) } });
    const limited = await submit();
    assert.equal(limited.status, 429);
    assert.equal(limited.headers['Retry-After'], '60');
    Object.assign(t.env, { ACCOUNT_IP_LIMIT: undefined });
    assert.equal((await submit()).status, 503);
    Object.assign(t.env, settings);
    const check = (at: number) => admitReport({ headers: reader } as never, t.env, ref, at);
    for (let i = 0; i < 12; i++) assert.equal(typeof await check(i), 'object');
    assert.equal(await check(12), 'limited');
    assert.equal(typeof await check(60_000), 'object');
    assert.equal(t.sqlite.prepare('SELECT COUNT(*) AS n FROM translation_report_limits').get()?.n, 1);
    assert.equal(t.sqlite.prepare('SELECT COUNT(*) AS n FROM translation_reports').get()?.n, 0);
  } finally { t.close(); }
});

test('same-time reports page without duplicates and expired receipts and reports are pruned without identity transfer', async () => {
  const { sqlite, db } = translationDatabase();
  const day = 86_400_000, now = 100 * day;
  const source = { english, value, context: 'Filter' };
  try {
    sqlite.exec(migration);
    sqlite.exec("INSERT INTO site_languages(code,name,native_name,status,updated_at) VALUES ('de','de','de','live','then')");
    for (let i = 0; i < 30; i++) await fileReport(db, { ...ref, key: 'prefix:' + i }, source, 'digest-' + i, undefined, now);
    const first = await reportPage(db, language, 'all', null, now);
    assert.equal(first.items.length, 25);
    const next = await reportPage(db, language, 'all', first.next!.split('.').map(Number), now);
    assert.equal(next.next, null);
    assert.equal(new Set([...first.items, ...next.items].map(row => row.ref.key)).size, 30);
    await fileReport(db, ref, source, 'example', 'Original', now);
    const old = (await reportDetail(db, ref, now)).items[0];
    assert.deepEqual((await reportDetail(db, ref, now + 31 * day)).items[0].suggestions, []);
    await fileReport(db, ref, source, 'example', 'Later', now + 31 * day);
    const newer = (await reportDetail(db, ref, now + 31 * day)).items[0];
    assert.equal(newer.count, 2);
    assert.deepEqual(newer.suggestions, ['Later']);
    const after = now + 122 * day;
    assert.deepEqual((await reportPage(db, language, 'all', null, after)).items, []);
    await fileReport(db, ref, source, 'example', 'New', after);
    const fresh = (await reportDetail(db, ref, after)).items[0];
    assert.deepEqual(fresh.suggestions, ['New']);
    assert.equal(fresh.count, 1);
    assert.notEqual(fresh.revision, old.revision);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM translation_report_receipts').get()?.n, 1);
  } finally { sqlite.close(); }
});
