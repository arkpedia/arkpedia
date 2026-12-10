import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import { describeStage } from '../../lib/stages/stageText';
import {
  loadOfficialStageText, loadStageDescriptions, officialStageTextPath, officialStageTextSlice, stageDescriptionFiles, stageDescriptionsPath,
  STAGE_TEXT_LANGUAGES, type OfficialStageTextSource,
} from '../../lib/i18n/officialStageText';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-stage-text stage writes (importer/scripts/sync/sync-official-stage-text.mjs),
   with the clients' own text for 1-7 (2026-12-10). */
const SOURCE: OfficialStageTextSource = {
  version: 1,
  descriptions: {
    '1-7': {
      id: 'main_01-07',
      ja: '戦場に設置された装置を利用し敵の苛烈な進攻を食い止めろ。\n<EMP発生装置>コストを消耗し起動すると周囲の敵にダメージを与えスタンさせる。',
      ko: '충격장치를 활용하여 적의 맹렬한 진격을 저지하라.\n<충격장치> 배치 코스트를 소모하여 작동시키면 주변 적에게 대미지를 입히며 기절시킨다.',
      'zh-CN': '请将战场中的震撼装置和我方火力输出进行配合使用，阻止敌人的高强度进攻。\n<震撼装置>消耗一定部署费用可以开启，伤害并晕眩周围的敌人',
    },
    '1-8': { id: 'main_01-08', 'zh-CN': '守住。' },
    // A stage the site's records no longer have: no file carries it.
    gone: { id: 'main_99-99', ja: '消えた' },
  },
  contents: { main_1: { ja: '暗黒時代・下', ko: '암흑 시대·하', 'zh-CN': '黑暗时代·下' }, act17d5: { ja: '闇夜に生きる' } },
  storylines: { act_0: { ja: '覚醒', ko: '각성', 'zh-CN': '觉醒' }, ssLine_1: { ja: '方舟' } },
  tiles: { tile_wall: { ja: { name: '高台', description: '遠距離ユニットが配置可能なマス、通過不可' } } },
  devices: { trap_002_emp: { ja: { name: 'EMP発生装置', description: null }, 'zh-CN': { name: '震撼装置', description: null } } },
};
const STAGES = [{ slug: '1-7', contentId: 'main_1' }, { slug: '1-8', contentId: 'main_1' }, { slug: 'no-content', contentId: null }];

test('each official language reads its own names, and a language without a client has none', () => {
  assert.deepEqual([...STAGE_TEXT_LANGUAGES], ['ja', 'ko', 'zh-CN']);
  const ja = officialStageTextSlice(SOURCE, 'ja');
  assert.deepEqual(ja, {
    version: 1, lang: 'ja',
    contents: { main_1: '暗黒時代・下', act17d5: '闇夜に生きる' },
    storylines: { act_0: '覚醒', ssLine_1: '方舟' },
    tiles: { tile_wall: { name: '高台', description: '遠距離ユニットが配置可能なマス、通過不可' } },
    devices: { trap_002_emp: { name: 'EMP発生装置', description: null } },
  });
  assert.deepEqual(officialStageTextSlice(SOURCE, 'ko').contents, { main_1: '암흑 시대·하' });
  assert.deepEqual(officialStageTextSlice(SOURCE, 'zh-CN').tiles, {});
  // Nothing derived for Traditional Chinese or anyone else.
  assert.ok(!(STAGE_TEXT_LANGUAGES as readonly string[]).includes('zh-TW'));
});

test('descriptions are one file per content, by slug, and keep the parts the page splits on', () => {
  const ja = stageDescriptionFiles(SOURCE, 'ja', STAGES);
  assert.deepEqual([...ja.keys()], ['main_1']);
  assert.deepEqual(Object.keys(ja.get('main_1')!.descriptions), ['1-7']);
  assert.deepEqual(Object.keys(stageDescriptionFiles(SOURCE, 'zh-CN', STAGES).get('main_1')!.descriptions), ['1-7', '1-8']);
  // The device line reads as a tagged rule, as the English one does.
  assert.deepEqual(describeStage(ja.get('main_1')!.descriptions['1-7']).map(line => line.tag), [null, 'EMP発生装置']);
  assert.deepEqual(describeStage(SOURCE.descriptions['1-7']['zh-CN']!).map(line => line.tag), [null, '震撼装置']);
  assert.equal(stageDescriptionsPath('ja', 'main_1'), '/stage-text/ja/main_1.json');
});

test('no text file is empty names and no descriptions, and a file of another shape fails the build', () => {
  assert.deepEqual(officialStageTextSlice(null, 'ja'), { version: 1, lang: 'ja', contents: {}, storylines: {}, tiles: {}, devices: {} });
  assert.equal(stageDescriptionFiles(null, 'ja', STAGES).size, 0);
  assert.throws(() => officialStageTextSlice({ version: 2 } as unknown as OfficialStageTextSource, 'ja'), /is not/);
  assert.throws(() => stageDescriptionFiles({ ...SOURCE, tiles: [] } as unknown as OfficialStageTextSource, 'ja', STAGES), /is not/);
});

test('the files are read from the content release, as the other generated records are', () => {
  assert.equal(contentUrl(officialStageTextPath('ja'), release), `${release.baseUrl}/public/official-stage-text-ja.json`);
  assert.equal(contentUrl(stageDescriptionsPath('ko', 'main_1'), release), `${release.baseUrl}/public/stage-text/ko/main_1.json`);
  // Every file the builder writes is one export.mjs publishes.
  const exporter = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  assert.match(exporter, /build-official-stage-text\.ts/);
  assert.match(exporter, /[|(]stage-text[|)][^\n]*\\\/\.\+\\\.json\$/);
  assert.match(exporter, /official-stage-text-\(\?:ja\|ko\|zh-CN\)/);
});

test('the builder writes the names files and the descriptions, empty while the data has no text file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-stage-text-'));
  const script = path.resolve('scripts/build/build-official-stage-text.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, 'public', file), 'utf8'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    assert.deepEqual(read('official-stage-text-ja.json').contents, {});
    assert.ok(!fs.existsSync(path.join(root, 'public/stage-text')));
    fs.writeFileSync(path.join(root, 'data/official-stage-text.json'), JSON.stringify(SOURCE));
    assert.throws(run, 'text without the stage records fails the build');
    fs.mkdirSync(path.join(root, 'data/stages'));
    fs.writeFileSync(path.join(root, 'data/stages/1-7.json'), JSON.stringify({ slug: '1-7', content: { id: 'main_1' } }));
    fs.writeFileSync(path.join(root, 'data/stages/1-8.json'), JSON.stringify({ slug: '1-8', content: { id: 'main_1' } }));
    run();
    // Each names file lists the contents that have a descriptions file, for the page to skip the rest.
    for (const lang of STAGE_TEXT_LANGUAGES) assert.deepEqual(read(`official-stage-text-${lang}.json`), { ...officialStageTextSlice(SOURCE, lang), described: ['main_1'] });
    assert.deepEqual(read('stage-text/ja/main_1.json'), { version: 1, lang: 'ja', descriptions: { '1-7': SOURCE.descriptions['1-7'].ja } });
    assert.deepEqual(Object.keys(read('stage-text/zh-CN/main_1.json').descriptions), ['1-7', '1-8']);
    // Rewritten whole: a content the text no longer covers leaves no file behind.
    fs.writeFileSync(path.join(root, 'public/stage-text/ja/stale.json'), '{}');
    run();
    assert.ok(!fs.existsSync(path.join(root, 'public/stage-text/ja/stale.json')));
    fs.writeFileSync(path.join(root, 'data/official-stage-text.json'), JSON.stringify({ ...SOURCE, contents: 'broken' }));
    assert.throws(run, 'a file of another shape fails the build');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the browser reads the release\'s file, then the deployment\'s, then keeps English', async () => {
  const slice = officialStageTextSlice(SOURCE, 'ja');
  const answers = (table: Record<string, unknown>) => async (url: string) => (url in table
    ? { ok: true, status: 200, json: async () => table[url] }
    : { ok: false, status: 404, json: async () => null });
  const releaseUrl = `${release.baseUrl}/public/official-stage-text-ja.json`;
  assert.deepEqual(await loadOfficialStageText(releaseUrl, 'ja', answers({ [releaseUrl]: slice })), slice);
  // A release compiled before the file existed: the deployment's own copy.
  assert.deepEqual(await loadOfficialStageText(releaseUrl, 'ja', answers({ '/official-stage-text-ja.json': slice })), slice);
  // Another language's file, a file of another shape, or nothing: English.
  assert.equal(await loadOfficialStageText(releaseUrl, 'ko', answers({ [releaseUrl]: slice, '/official-stage-text-ko.json': slice })), null);
  assert.equal(await loadOfficialStageText(releaseUrl, 'ja', answers({ [releaseUrl]: { version: 1, lang: 'ja' } })), null);
  assert.equal(await loadOfficialStageText(releaseUrl, 'ja', answers({ [releaseUrl]: { ...slice, described: 'main_1' } })), null);
  const listed = { ...slice, described: ['main_1'] };
  assert.deepEqual(await loadOfficialStageText(releaseUrl, 'ja', answers({ [releaseUrl]: listed })), listed);
  assert.equal(await loadOfficialStageText(releaseUrl, 'ja', async () => { throw new Error('offline'); }), null);
  const file = stageDescriptionFiles(SOURCE, 'ja', STAGES).get('main_1');
  assert.deepEqual(await loadStageDescriptions('/stage-text/ja/main_1.json', 'ja', 'main_1', answers({ '/stage-text/ja/main_1.json': file })), file);
  assert.equal(await loadStageDescriptions('/stage-text/ja/main_2.json', 'ja', 'main_2', answers({})), null);
});
