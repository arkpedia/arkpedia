import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import { loadOfficialEnemyText, officialAbilities, officialEnemyTextPath, officialEnemyTextSlice, type OfficialEnemyTextSource } from '../../lib/i18n/officialEnemyText';
import { OFFICIAL_NAME_LANGUAGES } from '../../lib/i18n/officialRecordNames';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-enemy-text stage writes (importer/scripts/sync/sync-official-enemy-text.mjs):
   CN reworded the guard's abilities, so its list kept English there and has no zh-CN abilities. */
const SOURCE: OfficialEnemyTextSource = {
  version: 1,
  races: { 'Infected Creature': { id: 'infection', ja: '感染生物', ko: '감염 생물', 'zh-CN': '感染生物' }, Sarkaz: { id: 'sarkaz', ja: 'サルカズ' } },
  enemies: {
    originium_slug_enemy_1007_slime: { id: 'enemy_1007_slime', ja: { description: '野生の感染生物。' }, ko: { description: '야생의 감염 생물.' }, 'zh-CN': { description: '野生的被感染生物。' } },
    guard_enemy_2001_guard: {
      id: 'enemy_2001_guard',
      ja: { description: '訓練された衛兵。', abilities: ['攻撃が対象をスタンさせる', '<警備塔>の攻撃を受けるとシールドを失う'] },
      'zh-CN': { description: '训练有素的卫兵。' },
    },
  },
};

test('each language\'s file holds only that client\'s text, by slug and by the English race name', () => {
  const ja = officialEnemyTextSlice(SOURCE, 'ja');
  assert.deepEqual(ja, {
    version: 1, lang: 'ja',
    enemies: {
      originium_slug_enemy_1007_slime: { description: '野生の感染生物。' },
      guard_enemy_2001_guard: { description: '訓練された衛兵。', abilities: ['攻撃が対象をスタンさせる', '<警備塔>の攻撃を受けるとシールドを失う'] },
    },
    races: { 'Infected Creature': '感染生物', Sarkaz: 'サルカズ' },
  });
  const ko = officialEnemyTextSlice(SOURCE, 'ko');
  assert.deepEqual(Object.keys(ko.enemies), ['originium_slug_enemy_1007_slime'], 'KR lacks the guard: English stays');
  assert.deepEqual(ko.races, { 'Infected Creature': '감염 생물' });
  assert.equal(officialEnemyTextSlice(SOURCE, 'zh-CN').enemies.guard_enemy_2001_guard.abilities, undefined);
  // Data from before the stage: empty files, English everywhere.
  assert.deepEqual(officialEnemyTextSlice(null, 'ja'), { version: 1, lang: 'ja', enemies: {}, races: {} });
});

test('a file of another shape fails the build', () => {
  const broken = (value: unknown) => () => officialEnemyTextSlice(value as OfficialEnemyTextSource, 'ja');
  assert.throws(broken({ version: 1 }), /official-enemy-text\.json is not/);
  assert.throws(broken({ version: 2, races: {}, enemies: {} }), /official-enemy-text\.json is not/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: { id: 'x', ja: { abilities: 'one line' } } } }), /enemy a has ja text of another shape/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: { id: 'x', ko: { description: 7 } } } }), /enemy a has ko text of another shape/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: 'text' } }), /enemy a is not an object/);
});

test('ability lines print only where they cover exactly the record\'s lines', () => {
  const lines = ['一', '二'];
  assert.deepEqual(officialAbilities({ abilities: lines }, 2), lines);
  // The release's file and the deployment's record can come from different data: a record with
  // another number of lines keeps English, never a half-matched list.
  assert.equal(officialAbilities({ abilities: lines }, 3), null);
  assert.equal(officialAbilities({ abilities: lines }, 1), null);
  assert.equal(officialAbilities({ abilities: ['一', ' '] }, 2), null);
  assert.equal(officialAbilities({ description: 'x' }, 0), null);
  assert.equal(officialAbilities(null, 0), null);
});

test('the builder writes one file per language, empty while the data has no text file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-enemy-text-build-'));
  const script = path.resolve('scripts/build/build-official-enemy-text.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const read = (lang: string) => JSON.parse(fs.readFileSync(path.join(root, 'public', `official-enemy-text-${lang}.json`), 'utf8'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    for (const lang of OFFICIAL_NAME_LANGUAGES) assert.deepEqual(read(lang), { version: 1, lang, enemies: {}, races: {} });
    fs.writeFileSync(path.join(root, 'data/official-enemy-text.json'), JSON.stringify(SOURCE));
    run();
    for (const lang of OFFICIAL_NAME_LANGUAGES) assert.deepEqual(read(lang), officialEnemyTextSlice(SOURCE, lang));
    assert.ok(!fs.existsSync(path.join(root, 'public/official-enemy-text-zh-TW.json')), 'no client, no file');
    fs.writeFileSync(path.join(root, 'data/official-enemy-text.json'), JSON.stringify({ version: 1 }));
    assert.throws(run);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the browser reads the release\'s file, then the deployment\'s, then keeps English', async () => {
  const releaseUrl = `${release.baseUrl}/public/official-enemy-text-ja.json`;
  assert.equal(contentUrl(officialEnemyTextPath('ja'), release), releaseUrl);
  assert.equal(contentUrl(officialEnemyTextPath('zh-CN'), release), `${release.baseUrl}/public/official-enemy-text-zh-CN.json`);
  assert.equal(contentUrl('/official-enemy-text-zh-TW.json', release), '/official-enemy-text-zh-TW.json', 'no such file is published');
  const slice = officialEnemyTextSlice(SOURCE, 'ja');
  const answer = (url: string, from: Record<string, unknown>) => {
    const body = from[url];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
    return { ok: true, status: 200, json: async () => body };
  };
  const loads = async (from: Record<string, unknown>, url = releaseUrl) => {
    const requests: string[] = [];
    const found = await loadOfficialEnemyText(url, 'ja', async (asked: string) => { requests.push(asked); return answer(asked, from); });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: slice }), { found: slice, requests: [releaseUrl] });
  // A release compiled before the file existed.
  assert.deepEqual(await loads({ '/official-enemy-text-ja.json': slice }), { found: slice, requests: [releaseUrl, '/official-enemy-text-ja.json'] });
  assert.deepEqual((await loads({ [releaseUrl]: 'html', '/official-enemy-text-ja.json': slice })).found, slice);
  // Nothing anywhere, or another language's file: English, one request each, no retry.
  assert.deepEqual(await loads({}), { found: null, requests: [releaseUrl, '/official-enemy-text-ja.json'] });
  assert.equal((await loads({ [releaseUrl]: officialEnemyTextSlice(SOURCE, 'ko'), '/official-enemy-text-ja.json': 'html' })).found, null);
  assert.deepEqual((await loads({}, '/official-enemy-text-ja.json')).requests, ['/official-enemy-text-ja.json'], 'no release: one request');
});

test('the content release publishes the files and the deployment writes its own copy', () => {
  const exporter = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  assert.ok(exporter.includes("['scripts/build/build-official-enemy-text.ts']"), 'the release builds them');
  assert.ok(/official-enemy-text-\(\?:ja\|ko\|zh-CN\)/.test(exporter), 'and publishes them');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts['generate:public'].includes('scripts/build/build-official-enemy-text.ts'), 'prebuild and predev write the fail-safe copy');
});
