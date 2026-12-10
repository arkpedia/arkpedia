import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import { loadOfficialSkinText, officialSkinTextPath, officialSkinTextSlice, SKIN_TEXT_LANGUAGES, type OfficialSkinTextSource } from '../../lib/i18n/officialSkinText';
import { skinTextLookups } from '../../lib/i18n/useOfficialSkinText';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-skin-text stage writes (importer/scripts/sync/sync-official-skin-text.mjs). */
const SOURCE: OfficialSkinTextSource = {
  version: 1,
  outfits: {
    'char_002_amiya@winter#1': {
      name: 'Newsgirl', model: 'Amiya',
      ja: { code: 'テストコレクション/新聞配達員', description: '地域限定。' },
      ko: { code: '테스트 컬렉션 시리즈 - 신문팔이 소녀', description: ' 지역 한정 상품. ' },
      'zh-CN': { code: '忒斯特™收藏系列/报童', description: '限定区域供应。' },
    },
    // Prose first: a blurb and no collection line.
    'char_282_catap@summer#17': { name: 'Holiday HD66', model: 'Catapult', ja: { description: 'MARTHE[CoralCoast]「ホリデー」モデル66。' } },
    // Not on JP or KR yet.
    'char_478_kirara@epoque#57': { name: 'Leisurely Snapshot', model: 'Kirara', 'zh-CN': { code: 'EPOQUE系列新款/轻闲快照', description: '' } },
  },
  series: {
    'Test Collection': { id: 'sale', ja: 'TestCollection', ko: '테스트 컬렉션', 'zh-CN': '忒斯特收藏' },
    '0011 Yun': { id: 'yun', ja: '0011/韻' },
  },
};

test('a language\'s slice takes its own text, trimmed, and leaves out what that client lacks', () => {
  assert.deepEqual(officialSkinTextSlice(SOURCE, 'ko'), {
    version: 1, lang: 'ko',
    outfits: { 'char_002_amiya@winter#1': { code: '테스트 컬렉션 시리즈 - 신문팔이 소녀', description: '지역 한정 상품.' } },
    series: { 'Test Collection': '테스트 컬렉션' },
  });
  const ja = officialSkinTextSlice(SOURCE, 'ja');
  assert.deepEqual(ja.outfits['char_282_catap@summer#17'], { description: 'MARTHE[CoralCoast]「ホリデー」モデル66。' });
  assert.deepEqual(ja.series, { 'Test Collection': 'TestCollection', '0011 Yun': '0011/韻' });
  // An empty blurb is no blurb.
  assert.deepEqual(officialSkinTextSlice(SOURCE, 'zh-CN').outfits['char_478_kirara@epoque#57'], { code: 'EPOQUE系列新款/轻闲快照' });
  // No file yet: empty, and the site prints English.
  assert.deepEqual(officialSkinTextSlice(null, 'ja'), { version: 1, lang: 'ja', outfits: {}, series: {} });
});

test('a file of another shape fails the build', () => {
  for (const broken of [{ version: 1 }, { version: 2, outfits: {}, series: {} }, { version: 1, outfits: [], series: {} },
    { version: 1, outfits: { x: 'text' }, series: {} }, { version: 1, outfits: { x: { name: 'x', model: 'y', ja: 'text' } }, series: {} },
    { version: 1, outfits: {}, series: { x: 'name' } }]) {
    assert.throws(() => officialSkinTextSlice(broken as unknown as OfficialSkinTextSource, 'ja'), /official-skin-text\.json/);
  }
});

test('the lookups answer by skin id and by any spelling of a series, and null to keep English', () => {
  const ja = skinTextLookups('ja', officialSkinTextSlice(SOURCE, 'ja'));
  assert.equal(ja.description('char_002_amiya@winter#1'), '地域限定。');
  assert.equal(ja.code('char_002_amiya@winter#1'), 'テストコレクション/新聞配達員');
  assert.equal(ja.code('char_282_catap@summer#17'), null);
  // The series is the filter's key in the site's spellings; the label follows every one of them.
  assert.equal(ja.series('Test Collection'), 'TestCollection');
  assert.equal(ja.series('0011/Yun'), '0011/韻');
  assert.equal(ja.series('Witch Feast'), null);
  for (const key of ['constructor', '', null, undefined]) {
    assert.equal(ja.description(key), null);
    assert.equal(ja.series(key), null);
  }
  const english = skinTextLookups('en', null);
  assert.equal(english.description('char_002_amiya@winter#1'), null);
  assert.equal(english.series('Test Collection'), null);
});

test('the builder writes one file per language, empty while the data has no text file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-skin-text-build-'));
  const script = path.resolve('scripts/build/build-official-skin-text.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const read = (lang: string) => JSON.parse(fs.readFileSync(path.join(root, 'public', `official-skin-text-${lang}.json`), 'utf8'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    for (const lang of SKIN_TEXT_LANGUAGES) assert.deepEqual(read(lang), { version: 1, lang, outfits: {}, series: {} });
    fs.writeFileSync(path.join(root, 'data/official-skin-text.json'), JSON.stringify(SOURCE));
    run();
    for (const lang of SKIN_TEXT_LANGUAGES) assert.deepEqual(read(lang), officialSkinTextSlice(SOURCE, lang));
    assert.ok(!fs.existsSync(path.join(root, 'public/official-skin-text-zh-TW.json')), 'no client, no file');
    fs.writeFileSync(path.join(root, 'data/official-skin-text.json'), JSON.stringify({ version: 1 }));
    assert.throws(run);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the browser reads the release\'s file, then the deployment\'s, then keeps English', async () => {
  const releaseUrl = `${release.baseUrl}/public/official-skin-text-ja.json`;
  assert.equal(contentUrl(officialSkinTextPath('ja'), release), releaseUrl);
  assert.equal(contentUrl(officialSkinTextPath('zh-CN'), release), `${release.baseUrl}/public/official-skin-text-zh-CN.json`);
  assert.equal(contentUrl('/official-skin-text-zh-TW.json', release), '/official-skin-text-zh-TW.json', 'no such file is published');
  const slice = officialSkinTextSlice(SOURCE, 'ja');
  const answer = (url: string, from: Record<string, unknown>) => {
    const body = from[url];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
    return { ok: true, status: 200, json: async () => body };
  };
  const loads = async (from: Record<string, unknown>, url = releaseUrl) => {
    const requests: string[] = [];
    const found = await loadOfficialSkinText(url, 'ja', async (asked: string) => { requests.push(asked); return answer(asked, from); });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: slice }), { found: slice, requests: [releaseUrl] });
  // A release compiled before the file existed.
  assert.deepEqual(await loads({ '/official-skin-text-ja.json': slice }), { found: slice, requests: [releaseUrl, '/official-skin-text-ja.json'] });
  assert.deepEqual((await loads({ [releaseUrl]: 'html', '/official-skin-text-ja.json': slice })).found, slice);
  // Nothing anywhere, or another language's file: English, one request each, no retry.
  assert.deepEqual(await loads({}), { found: null, requests: [releaseUrl, '/official-skin-text-ja.json'] });
  assert.equal((await loads({ [releaseUrl]: officialSkinTextSlice(SOURCE, 'ko'), '/official-skin-text-ja.json': 'html' })).found, null);
  assert.deepEqual((await loads({}, '/official-skin-text-ja.json')).requests, ['/official-skin-text-ja.json'], 'no release: one request');
});
