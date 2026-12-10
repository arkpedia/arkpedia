import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import { enemyRacesPath, enemyTextPath, enemyTextSlug, loadOfficialEnemyFile, loadOfficialEnemyRaces, officialAbilities, officialEnemyTextFiles, type OfficialEnemyTextSource } from '../../lib/i18n/officialEnemyText';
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

test('each language has one small file per enemy the client covers, and one of race names', () => {
  const ja = officialEnemyTextFiles(SOURCE, 'ja');
  assert.deepEqual([...ja.enemies.keys()], ['originium_slug_enemy_1007_slime', 'guard_enemy_2001_guard']);
  assert.deepEqual(ja.enemies.get('guard_enemy_2001_guard'), {
    version: 1, lang: 'ja', slug: 'guard_enemy_2001_guard', description: '訓練された衛兵。', abilities: ['攻撃が対象をスタンさせる', '<警備塔>の攻撃を受けるとシールドを失う'],
  });
  assert.deepEqual(ja.races, { version: 1, lang: 'ja', races: { 'Infected Creature': '感染生物', Sarkaz: 'サルカズ' } });
  const ko = officialEnemyTextFiles(SOURCE, 'ko');
  assert.deepEqual([...ko.enemies.keys()], ['originium_slug_enemy_1007_slime'], 'KR lacks the guard: no file, English stays');
  assert.deepEqual(ko.races.races, { 'Infected Creature': '감염 생물' });
  assert.equal(officialEnemyTextFiles(SOURCE, 'zh-CN').enemies.get('guard_enemy_2001_guard')?.abilities, undefined);
  // Data from before the stage: no enemy files and empty race names, English everywhere.
  const none = officialEnemyTextFiles(null, 'ja');
  assert.equal(none.enemies.size, 0);
  assert.deepEqual(none.races, { version: 1, lang: 'ja', races: {} });
  assert.equal(enemyTextPath('ja', 'originium_slug_enemy_1007_slime'), '/enemy-text/ja/originium_slug_enemy_1007_slime.json');
  assert.equal(enemyRacesPath('ko'), '/enemy-text/ko.json');
  // Only a slug that can name a file is ever fetched.
  assert.equal(enemyTextSlug('../secret'), null);
  assert.equal(enemyTextSlug(null), null);
});

test('a file of another shape fails the build', () => {
  const broken = (value: unknown) => () => officialEnemyTextFiles(value as OfficialEnemyTextSource, 'ja');
  assert.throws(broken({ version: 1 }), /official-enemy-text\.json is not/);
  assert.throws(broken({ version: 2, races: {}, enemies: {} }), /official-enemy-text\.json is not/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: { id: 'x', ja: { abilities: 'one line' } } } }), /enemy a has ja text of another shape/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: { id: 'x', ko: { description: 7 } } } }), /enemy a has ko text of another shape/);
  assert.throws(broken({ version: 1, races: {}, enemies: { a: 'text' } }), /enemy a is not an object/);
  assert.throws(broken({ version: 1, races: {}, enemies: { 'Not/A Slug': { id: 'x' } } }), /is not a slug a file can carry/);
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

test('the builder writes the files per language, none while the data has no text file, and no stale ones', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-enemy-text-build-'));
  const script = path.resolve('scripts/build/build-official-enemy-text.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, 'public', file), 'utf8'));
  const enemyFiles = (lang: string) => fs.readdirSync(path.join(root, 'public/enemy-text', lang)).sort();
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    for (const lang of OFFICIAL_NAME_LANGUAGES) {
      assert.deepEqual(read(enemyRacesPath(lang)), { version: 1, lang, races: {} });
      assert.deepEqual(enemyFiles(lang), []);
    }
    fs.writeFileSync(path.join(root, 'data/official-enemy-text.json'), JSON.stringify(SOURCE));
    run();
    for (const lang of OFFICIAL_NAME_LANGUAGES) {
      const files = officialEnemyTextFiles(SOURCE, lang);
      assert.deepEqual(read(enemyRacesPath(lang)), files.races);
      assert.deepEqual(enemyFiles(lang), [...files.enemies.keys()].map(slug => `${slug}.json`).sort());
      for (const [slug, file] of files.enemies) assert.deepEqual(read(enemyTextPath(lang, slug)), file);
    }
    assert.ok(!fs.existsSync(path.join(root, 'public/enemy-text/zh-TW')), 'no client, no files');
    // An enemy the text no longer covers leaves no file behind.
    fs.writeFileSync(path.join(root, 'data/official-enemy-text.json'), JSON.stringify({ ...SOURCE, enemies: { originium_slug_enemy_1007_slime: SOURCE.enemies.originium_slug_enemy_1007_slime } }));
    run();
    assert.deepEqual(enemyFiles('ja'), ['originium_slug_enemy_1007_slime.json']);
    fs.writeFileSync(path.join(root, 'data/official-enemy-text.json'), JSON.stringify({ version: 1 }));
    assert.throws(run);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the browser reads the release\'s files, then the deployment\'s, then keeps English', async () => {
  const slug = 'guard_enemy_2001_guard';
  const releaseUrl = `${release.baseUrl}/public/enemy-text/ja/${slug}.json`;
  assert.equal(contentUrl(enemyTextPath('ja', slug), release), releaseUrl);
  assert.equal(contentUrl(enemyRacesPath('zh-CN'), release), `${release.baseUrl}/public/enemy-text/zh-CN.json`);
  const file = officialEnemyTextFiles(SOURCE, 'ja').enemies.get(slug)!;
  const own = enemyTextPath('ja', slug);
  const answer = (url: string, from: Record<string, unknown>) => {
    const body = from[url];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
    return { ok: true, status: 200, json: async () => body };
  };
  const loads = async (from: Record<string, unknown>, url = releaseUrl) => {
    const requests: string[] = [];
    const found = await loadOfficialEnemyFile(url, 'ja', slug, async (asked: string) => { requests.push(asked); return answer(asked, from); });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: file }), { found: file, requests: [releaseUrl] });
  // A release compiled before the files existed.
  assert.deepEqual(await loads({ [own]: file }), { found: file, requests: [releaseUrl, own] });
  assert.deepEqual((await loads({ [releaseUrl]: 'html', [own]: file })).found, file);
  // No file anywhere (the client has nothing for this enemy), or another enemy's or language's: English.
  assert.deepEqual(await loads({}), { found: null, requests: [releaseUrl, own] });
  assert.equal((await loads({ [releaseUrl]: { ...file, slug: 'other' }, [own]: 'html' })).found, null);
  assert.equal((await loads({ [releaseUrl]: { ...file, lang: 'ko' } })).found, null);
  assert.deepEqual((await loads({}, own)).requests, [own], 'no release: one request');
  // The race names follow the same order.
  const races = officialEnemyTextFiles(SOURCE, 'ja').races;
  const raceRelease = `${release.baseUrl}/public/enemy-text/ja.json`;
  assert.deepEqual(await loadOfficialEnemyRaces(raceRelease, 'ja', async (asked: string) => answer(asked, { [enemyRacesPath('ja')]: races })), races);
  assert.equal(await loadOfficialEnemyRaces(raceRelease, 'ja', async (asked: string) => answer(asked, {})), null);
});

test('the content release publishes the files and the deployment writes its own copy', () => {
  const exporter = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  assert.ok(exporter.includes("['scripts/build/build-official-enemy-text.ts']"), 'the release builds them');
  // In any place among the folders: other folders join the same list.
  assert.ok(/[|(]enemy-text[|)][^\n]*\\\/\.\+\\\.json/.test(exporter), 'and publishes the folder');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts['generate:public'].includes('scripts/build/build-official-enemy-text.ts'), 'prebuild and predev write the fail-safe copy');
});
