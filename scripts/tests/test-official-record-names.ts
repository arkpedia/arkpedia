import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import { officialRelevanceName } from '../../lib/music/youtubeRelevance';
import {
  fullOrShortName, loadOfficialNames, loadOfficialRecords, officialNameLanguage, officialOutfitName, officialNameSlice, officialNamesPath, officialRecordsPath, officialRecordsSlice,
  OFFICIAL_NAME_LANGUAGES, type OfficialNamesSource,
} from '../../lib/i18n/officialRecordNames';
import type { RegionalSchedules } from '../../lib/time/regional';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-names stage writes (importer/scripts/sync/sync-official-names.mjs). */
const SOURCE: OfficialNamesSource = {
  version: 1,
  operators: {
    Amiya: { id: 'char_002_amiya', ja: 'アーミヤ', ko: '아미야', 'zh-CN': '阿米娅' },
    Blitz: { id: 'char_457_blitz', ja: 'Blitz', ko: 'Blitz', 'zh-CN': '闪击' },
    'Only On CN': { id: 'char_9000_cn', 'zh-CN': '仅国服 ' },
  },
  outfits: { 'char_002_amiya@winter#1': { name: 'Winter Holiday', model: 'Amiya', ja: '冬の休日', ko: '겨울 휴가', 'zh-CN': '寒假' } },
  branches: { Marksman: { id: 'fastshot', ja: '速射手', ko: '명사수', 'zh-CN': '速射手' } },
  // Enemies and stages by the site's slug, materials by the site's name (2026-12 stage).
  enemies: { originium_slug: { id: 'enemy_1007_slime', ja: 'オリジムシ', ko: '원석충', 'zh-CN': '源石虫' }, cn_only: { id: 'enemy_9001_cn', 'zh-CN': '新敌人' } },
  items: { 'Orirock Cube': { id: '30012', ja: '初級源岩', ko: '원암 큐브', 'zh-CN': '固源岩' } },
  stages: { '1-7': { id: 'main_01-07', ja: '暴君', ko: '폭군', 'zh-CN': '暴君' } },
};
/* The site's own outfit records (data/skins.json): its English name for an outfit can differ from the client's. */
const SITE_OUTFITS = [{ name: 'Winter Holiday Nya', model: 'Amiya', skinId: 'char_002_amiya@winter#1' }, { name: 'No Id', model: 'Amiya' }];
/* The regional table (data/regional-schedules.json), cut to the fields the names read: Global's
   rows by the site's name, each server's with its own name and the game's id for the record. */
const REGIONAL = { version: 1, servers: {
  en: {
    events: { '[Side Story] Code of Brawl': { activityId: 'act5d0' }, '[Rerun] Code of Brawl Rerun': { activityId: 'act5d0_rep' }, 'Only On Global': { activityId: 'act_en' } },
    banners: { '[Limited] Lunar Feast': { poolId: 'LIMITED_EN_9_1_1' }, 'Standard Headhunting': { poolId: 'NORM_EN_9_0_1' } },
  },
  jp: {
    events: { '[Side Story] Code of Brawl': { activityId: 'act5d0', localName: '喧騒の掟' }, '[Rerun] Code of Brawl Rerun': { activityId: 'act5d0_rep', localName: '喧騒の掟・復刻' }, 'Only On Global': { activityId: 'act_other', localName: '別物' } },
    banners: { '[Limited] Lunar Feast': { poolId: 'LIMITED_JP_9_1_1', localName: '月夜の宴' }, 'Standard Headhunting': { poolId: 'NORM_JP_9_0_1', localName: 'スカウト最初の10回以内に★5以上確定！' } },
  },
} } as unknown as RegionalSchedules;

test('only the languages with an official client have names, and each reads its own', () => {
  assert.deepEqual(OFFICIAL_NAME_LANGUAGES, ['ja', 'ko', 'zh-CN']);
  assert.deepEqual(['ja', 'ko', 'zh-CN', 'zh-TW', 'en', 'fr', 'toString'].map(officialNameLanguage), ['ja', 'ko', 'zh-CN', null, null, null, null]);
  const ja = officialNameSlice(SOURCE, 'ja', SITE_OUTFITS, REGIONAL);
  assert.deepEqual(ja, {
    version: 1, lang: 'ja',
    operators: { Amiya: 'アーミヤ', Blitz: 'Blitz' },
    outfits: { 'char_002_amiya@winter#1': '冬の休日' },
    // The same outfit by the site's own key and English name (not the client's), for records
    // that carry no skin id.
    outfitNames: { 'Amiya / Winter Holiday Nya': '冬の休日' },
    branches: { Marksman: '速射手' },
    items: { 'Orirock Cube': '初級源岩' },
    // The same event on JP, by its activity id; a limited banner, which is one banner everywhere.
    events: { '[Side Story] Code of Brawl': '喧騒の掟', '[Rerun] Code of Brawl Rerun': '喧騒の掟・復刻' },
    banners: { '[Limited] Lunar Feast': '月夜の宴' },
  }, 'an operator the JP client lacks is left out, so the site prints English');
  assert.equal(officialNameSlice(SOURCE, 'zh-CN', SITE_OUTFITS, REGIONAL).operators['Only On CN'], '仅国服', 'trimmed');
  // Outfits are keyed by their skin id, which the site's outfit records carry; an operator's and
  // a branch's game id stays in the data.
  const ko = JSON.stringify(officialNameSlice(SOURCE, 'ko', SITE_OUTFITS, REGIONAL));
  for (const id of ['char_457_blitz', 'fastshot']) assert.ok(!ko.includes(id), id);
});

test('no names file is empty slices, and a file of another shape fails the build', () => {
  assert.deepEqual(officialNameSlice(null, 'ko', SITE_OUTFITS, null), { version: 1, lang: 'ko', operators: {}, outfits: {}, outfitNames: {}, branches: {}, items: {}, events: {}, banners: {} });
  for (const broken of [{}, { version: 2, operators: {}, outfits: {}, branches: {} }, { version: 1, operators: [], outfits: {}, branches: {} },
    { version: 1, operators: {}, outfits: {}, branches: {}, stages: [] }]) {
    assert.throws(() => officialNameSlice(broken as unknown as OfficialNamesSource, 'ja', SITE_OUTFITS, REGIONAL), /official-names\.json is not/);
  }
});

test('enemy and stage names are a second file per language, by slug, and a file from before them has none', () => {
  assert.deepEqual(officialRecordsSlice(SOURCE, 'ja'), { version: 1, lang: 'ja', enemies: { originium_slug: 'オリジムシ' }, stages: { '1-7': '暴君' } });
  assert.deepEqual(officialRecordsSlice(SOURCE, 'zh-CN').enemies, { originium_slug: '源石虫', cn_only: '新敌人' });
  // The game ids stay in the data; the first file carries neither enemies nor stages.
  assert.ok(!JSON.stringify(officialRecordsSlice(SOURCE, 'ko')).includes('enemy_1007_slime'));
  const first = officialNameSlice(SOURCE, 'ja', SITE_OUTFITS, REGIONAL) as unknown as Record<string, unknown>;
  assert.equal(first.enemies, undefined); assert.equal(first.stages, undefined);
  // A names file from before the stage named them: none, and the site prints English.
  const older: OfficialNamesSource = { version: 1, operators: SOURCE.operators, outfits: SOURCE.outfits, branches: SOURCE.branches };
  assert.deepEqual(officialRecordsSlice(older, 'ja'), { version: 1, lang: 'ja', enemies: {}, stages: {} });
  assert.deepEqual(officialNameSlice(older, 'ja', SITE_OUTFITS, null).items, {});
  assert.deepEqual(officialRecordsSlice(null, 'ko'), { version: 1, lang: 'ko', enemies: {}, stages: {} });
  assert.equal(officialRecordsPath('ja'), '/official-names-ja-records.json');
});

test('event and banner names follow the regional rules: same record, one banner everywhere, a server per language', () => {
  const ja = officialNameSlice(null, 'ja', SITE_OUTFITS, REGIONAL);
  assert.equal(ja.events!['Only On Global'], undefined, 'another activity under the same English name is not this event');
  assert.equal(ja.banners!['Standard Headhunting'], undefined, 'a rotating pool is each server\'s own: its "name" is a tagline');
  assert.deepEqual(officialNameSlice(null, 'zh-CN', SITE_OUTFITS, REGIONAL).events, {}, 'no CN board yet');
  assert.deepEqual(officialNameSlice(null, 'ko', SITE_OUTFITS, REGIONAL).events, {}, 'no KR rows, no names');
});

test('an event is found by its full name or the short form a page prints, which means the first run', () => {
  const event = fullOrShortName({ '[Side Story] Code of Brawl': '喧騒の掟', '[Rerun] Code of Brawl Rerun': '喧騒の掟・復刻', '[Story] Twin': 'A', '[Side Story] Twin': 'B', toString: 'x' });
  assert.equal(event('[Rerun] Code of Brawl Rerun'), '喧騒の掟・復刻');
  assert.equal(event('Code of Brawl'), '喧騒の掟', 'never the rerun');
  assert.equal(event('Code of Brawl Rerun'), '喧騒の掟・復刻', 'a page\'s "Rerun" is the rerun');
  // Only the rerun on record: the first run is its name less the client's rerun mark, and only that mark.
  const older = fullOrShortName({ '[Rerun] Near Light Rerun': 'ニアーライト·復刻', '[Rerun] Guide Ahead Rerun': '吾れ先導者たらん', '[Rerun] Dossoles Holiday Rerun': '도소레스 홀리데이 (재개방)' });
  assert.equal(older('Near Light'), 'ニアーライト');
  assert.equal(older('Dossoles Holiday'), '도소레스 홀리데이');
  assert.equal(older('Guide Ahead'), null, 'no mark to take off: no guess');
  assert.equal(older('Near Light Rerun'), 'ニアーライト·復刻');
  assert.equal(event('Twin'), null, 'two records, two names: it cannot say which');
  assert.equal(event('constructor'), null);
  assert.equal(event(null), null);
  assert.equal(fullOrShortName(undefined)('Code of Brawl'), null);
});

test('the builder writes one file per language, empty while the data has no names file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-names-build-'));
  const script = path.resolve('scripts/build/build-official-names.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const read = (lang: string) => JSON.parse(fs.readFileSync(path.join(root, 'public', `official-names-${lang}.json`), 'utf8'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    assert.deepEqual(read('ja').operators, {});
    fs.writeFileSync(path.join(root, 'data/official-names.json'), JSON.stringify(SOURCE));
    assert.throws(run, 'names without the site\'s outfit records fail the build');
    fs.writeFileSync(path.join(root, 'data/skins.json'), JSON.stringify(SITE_OUTFITS));
    run();
    for (const lang of OFFICIAL_NAME_LANGUAGES) assert.deepEqual(read(lang), officialNameSlice(SOURCE, lang, SITE_OUTFITS, null), 'no regional table, no event names');
    fs.writeFileSync(path.join(root, 'data/regional-schedules.json'), JSON.stringify(REGIONAL));
    run();
    for (const lang of OFFICIAL_NAME_LANGUAGES) assert.deepEqual(read(lang), officialNameSlice(SOURCE, lang, SITE_OUTFITS, REGIONAL));
    for (const lang of OFFICIAL_NAME_LANGUAGES) assert.deepEqual(read(`${lang}-records`), officialRecordsSlice(SOURCE, lang));
    assert.equal(read('ja').events['[Side Story] Code of Brawl'], '喧騒の掟');
    fs.writeFileSync(path.join(root, 'data/regional-schedules.json'), JSON.stringify({ version: 1 }));
    assert.throws(run, 'a regional table of another shape fails the build');
    fs.writeFileSync(path.join(root, 'data/regional-schedules.json'), JSON.stringify(REGIONAL));
    assert.ok(!fs.existsSync(path.join(root, 'public/official-names-zh-TW.json')), 'no client, no file');
    fs.writeFileSync(path.join(root, 'data/official-names.json'), JSON.stringify({ version: 1 }));
    assert.throws(run);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the browser reads the release\'s file, then the deployment\'s, then keeps English', async () => {
  const releaseUrl = `${release.baseUrl}/public/official-names-ja.json`;
  assert.equal(contentUrl(officialNamesPath('ja'), release), releaseUrl);
  assert.equal(contentUrl(officialNamesPath('zh-CN'), release), `${release.baseUrl}/public/official-names-zh-CN.json`);
  assert.equal(contentUrl('/official-names-zh-TW.json', release), '/official-names-zh-TW.json', 'no such file is published');
  const slice = officialNameSlice(SOURCE, 'ja', SITE_OUTFITS, REGIONAL);
  const answer = (url: string, from: Record<string, unknown>) => {
    const body = from[url];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    // A host that answers a missing file with a page: not JSON.
    if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
    return { ok: true, status: 200, json: async () => body };
  };
  const loads = async (from: Record<string, unknown>, url = releaseUrl) => {
    const requests: string[] = [];
    const found = await loadOfficialNames(url, 'ja', async (asked: string) => { requests.push(asked); return answer(asked, from); });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: slice }), { found: slice, requests: [releaseUrl] });
  // A release compiled before the file existed.
  assert.deepEqual(await loads({ '/official-names-ja.json': slice }), { found: slice, requests: [releaseUrl, '/official-names-ja.json'] });
  assert.deepEqual((await loads({ [releaseUrl]: 'html', '/official-names-ja.json': slice })).found, slice);
  // Nothing anywhere, or another language's file: English, one request each, no retry.
  assert.deepEqual(await loads({}), { found: null, requests: [releaseUrl, '/official-names-ja.json'] });
  assert.equal((await loads({ [releaseUrl]: officialNameSlice(SOURCE, 'ko', SITE_OUTFITS, REGIONAL), '/official-names-ja.json': 'html' })).found, null);
  assert.deepEqual((await loads({}, '/official-names-ja.json')).requests, ['/official-names-ja.json'], 'no release: one request');
});

test('a video\'s reason names its event, operator or outfit by the record, in the reader\'s language', () => {
  const official = {
    event: (key: string) => ({ '[Rerun] A Flurry to the Flame Rerun': '紅炎遣らう落葉・復刻' } as Record<string, string>)[key] ?? null,
    operator: (name: string) => ({ Vendela: 'ヴァンデラ', Amiya: 'アーミヤ' } as Record<string, string>)[name] ?? null,
    outfit: (skinId: string | undefined) => (skinId === 'char_4105_almond@xmas#1' ? '謎抱く薔薇' : null),
  };
  // The English label is shortened ("A Flurry to the Flame"); the record is what is looked up.
  assert.equal(officialRelevanceName({ kind: 'event', name: 'A Flurry to the Flame', key: '[Rerun] A Flurry to the Flame Rerun' }, official), '紅炎遣らう落葉・復刻');
  assert.equal(officialRelevanceName({ kind: 'operator', name: 'Amiya' }, official), 'アーミヤ');
  assert.equal(officialRelevanceName({ kind: 'outfit', name: 'Vendela · The Enigma of Roses', key: 'char_4105_almond@xmas#1', model: 'Vendela' }, official), 'ヴァンデラ · 謎抱く薔薇');
  // Half named: each half on its own.
  assert.equal(officialRelevanceName({ kind: 'outfit', name: 'Vendela · Other Outfit', key: 'char_4105_almond@other#1', model: 'Vendela' }, official), 'ヴァンデラ · Other Outfit');
  // A reason from a release that carried no record, or one no table names: English.
  assert.equal(officialRelevanceName({ kind: 'event', name: 'A Flurry to the Flame' }, official), 'A Flurry to the Flame');
  assert.equal(officialRelevanceName({ kind: 'outfit', name: 'Vendela · The Enigma of Roses' }, official), 'Vendela · The Enigma of Roses');
  assert.equal(officialRelevanceName({ kind: 'operator', name: 'Nobody' }, official), 'Nobody');
});

test('the enemy and stage names are read from the release, then the deployment, then English', async () => {
  const releaseUrl = `${release.baseUrl}/public/official-names-ja-records.json`;
  assert.equal(contentUrl(officialRecordsPath('ja'), release), releaseUrl, 'the release publishes the second file too');
  const slice = officialRecordsSlice(SOURCE, 'ja');
  const load = async (from: Record<string, unknown>) => {
    const requests: string[] = [];
    const found = await loadOfficialRecords(releaseUrl, 'ja', async (asked: string) => {
      requests.push(asked);
      const body = from[asked];
      return body === undefined ? { ok: false, status: 404, json: async () => ({}) } : { ok: true, status: 200, json: async () => body };
    });
    return { found, requests };
  };
  assert.deepEqual(await load({ [releaseUrl]: slice }), { found: slice, requests: [releaseUrl] });
  // A release compiled before the file existed, by the app commit then serving production.
  assert.deepEqual(await load({ '/official-names-ja-records.json': slice }), { found: slice, requests: [releaseUrl, '/official-names-ja-records.json'] });
  assert.equal((await load({ [releaseUrl]: officialRecordsSlice(SOURCE, 'ko') })).found, null, 'another language\'s file is not this one');
  assert.equal((await load({ [releaseUrl]: { version: 1, lang: 'ja', enemies: [] } })).found, null);
});

test('faction display keys ship only the reader’s available official names', () => {
  const names = { version: 1 as const, operators: {}, outfits: {}, branches: {}, factions: {
    Aegir: { id: 'egir', ja: 'エーギル', ko: '에기르' },
    'Rhodes Island': { id: 'rhodes', ja: 'ロドス・アイランド' },
  } };
  assert.deepEqual(officialNameSlice(names, 'ja', [], null).factions, { Aegir: 'エーギル', 'Rhodes Island': 'ロドス・アイランド' });
  assert.deepEqual(officialNameSlice(names, 'ko', [], null).factions, { Aegir: '에기르' });
  assert.equal(officialNameSlice(null, 'ja', [], null).factions, undefined);
});

test('the JP and KR outfit announcements cover missing client names by skin ID only', () => {
  const lin = 'char_4080_lin@littlePony#1';
  assert.equal(officialOutfitName('ja', lin, {}), '探求の魔法');
  assert.equal(officialOutfitName('ja', 'char_4138_narant@littlePony#1'), '素直で誠実な者');
  assert.equal(officialOutfitName('ja', 'char_423_blemsh@littlePony#1'), '優しく強い心');
  assert.equal(officialOutfitName('ja', lin, { [lin]: 'ゲーム内名称' }), 'ゲーム内名称');
  assert.equal(officialOutfitName('ko', lin, {}), '지식과 마법');
  assert.equal(officialOutfitName('ko', 'char_4138_narant@littlePony#1'), '정직과 진실함');
  assert.equal(officialOutfitName('ko', 'char_423_blemsh@littlePony#1'), '친절과 강인함');
  assert.equal(officialOutfitName('ko', lin, { [lin]: '게임 내 이름' }), '게임 내 이름');
  assert.equal(officialOutfitName('zh-CN', lin, {}), null);
  const site = [{ model: 'Lin', name: 'Knowledge and Magic', skinId: lin }];
  assert.equal(officialNameSlice(SOURCE, 'ko', site, null).outfitNames?.['Lin / Knowledge and Magic'], '지식과 마법');
  assert.equal(officialOutfitName('ja', 'constructor', {}), null);
  assert.equal(officialOutfitName('ja', 'char_4080_lin@other#1'), null);
});
