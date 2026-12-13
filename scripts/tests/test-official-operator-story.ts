import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import {
  loadOperatorStory, operatorStoryFiles, operatorStoryId, operatorStoryPath, type OfficialOperatorStorySource, type OperatorStoryFile,
} from '../../lib/i18n/officialOperatorStory';
import { operatorStoryLookups } from '../../lib/i18n/useOperatorStory';
import type { OperatorVoiceLine } from '../../lib/operators/operatorVoices';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-operator-story stage writes
   (importer/scripts/sync/sync-official-operator-story.mjs), keyed by game id. */
const EXUSIAI = {
  profile: 'ラテラーノ公民であり、ペンギン急便に所属している。',
  basicInfo: [['性別', '女'], ['誕生日', '12月24日']],
  physicalExam: [['物理強度', '標準']],
  files: { 'Archive File 1': { title: '第一資料', text: '一般的なラテラーノ人とは異なり、\n楽観主義者である。' } },
  voices: {
    char_103_angel: { CN_001: { title: '秘書任命', text: 'リーダー、何か仕事をまわしてちょ。' } },
    'char_103_angel@summer#1': { CN_002: { title: '会話1', text: '夏だね！' } },
  },
};
const SOURCE = { version: 1, languages: { ja: 'jp', ko: 'kr', 'zh-CN': 'cn' }, text: { ja: { char_103_angel: EXUSIAI }, ko: {}, 'zh-CN': { char_103_angel: { profile: '能天使，拉特兰公民。' } } } } as unknown as OfficialOperatorStorySource;
const file = (lang: 'ja' | 'ko' | 'zh-CN' = 'ja'): OperatorStoryFile => operatorStoryFiles(SOURCE, lang).get('char_103_angel') as OperatorStoryFile;

test('the data file cuts into one file per operator and language, keyed by game id', () => {
  assert.deepEqual([...operatorStoryFiles(SOURCE, 'ja').keys()], ['char_103_angel']);
  assert.equal(operatorStoryFiles(SOURCE, 'ko').size, 0);
  assert.equal(file('zh-CN').profile, '能天使，拉特兰公民。');
  assert.deepEqual({ version: file().version, lang: file().lang, id: file().id }, { version: 1, lang: 'ja', id: 'char_103_angel' });
  assert.equal(operatorStoryFiles(null, 'ja').size, 0, 'data from before the stage: no files');
  assert.throws(() => operatorStoryFiles({ version: 2 } as unknown as OfficialOperatorStorySource, 'ja'), /is not/);
  // A game id is a file name: nothing but an ASCII word gets through.
  assert.throws(() => operatorStoryFiles({ version: 1, text: { ja: { '../../etc': {} } } } as unknown as OfficialOperatorStorySource, 'ja'), /is not an operator's story text/);
  // Rows are label and value pairs; files and voice lines carry a title and a text.
  assert.throws(() => operatorStoryFiles({ version: 1, text: { ja: { char_103_angel: { basicInfo: [['性別']] } } } } as unknown as OfficialOperatorStorySource, 'ja'), /is not an operator's story text/);
  assert.throws(() => operatorStoryFiles({ version: 1, text: { ja: { char_103_angel: { voices: { char_103_angel: { CN_001: 'x' } } } } } } as unknown as OfficialOperatorStorySource, 'ja'), /is not an operator's story text/);
  // The file's own fields cannot be overwritten by the source's.
  assert.equal(operatorStoryFiles({ version: 1, text: { ja: { char_103_angel: { id: 'char_002_amiya' } } } } as unknown as OfficialOperatorStorySource, 'ja').get('char_103_angel')?.id, 'char_103_angel');
  assert.equal(operatorStoryId('char_002_amiya'), 'char_002_amiya');
  assert.equal(operatorStoryId('a/b'), null);
  assert.equal(operatorStoryId(undefined), null);
});

test('the builder writes the files, and rewrites the folder whole', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'operator-story-build-'));
  const script = path.resolve('scripts/build/build-official-operator-story.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const at = (lang: 'ja' | 'ko' | 'zh-CN', id: string) => path.join(root, 'public', operatorStoryPath(lang, id));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    assert.equal(fs.existsSync(path.join(root, 'public/operator-story')), false);
    fs.writeFileSync(path.join(root, 'data/official-operator-story.json'), JSON.stringify(SOURCE));
    run();
    assert.deepEqual(JSON.parse(fs.readFileSync(at('ja', 'char_103_angel'), 'utf8')), file('ja'));
    assert.ok(fs.existsSync(at('zh-CN', 'char_103_angel')));
    assert.ok(!fs.existsSync(at('ko', 'char_103_angel')), 'no text, no file');
    // An operator the text no longer covers leaves no stale file.
    fs.writeFileSync(path.join(root, 'data/official-operator-story.json'), JSON.stringify({ ...SOURCE, text: { ja: {}, ko: {}, 'zh-CN': {} } }));
    run();
    assert.ok(!fs.existsSync(at('ja', 'char_103_angel')));
    fs.writeFileSync(path.join(root, 'data/official-operator-story.json'), JSON.stringify({ version: 1 }));
    assert.throws(run, 'a file of another shape fails the build');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the release publishes the files, and the page reads only the release\'s', async () => {
  const releaseUrl = `${release.baseUrl}/public/operator-story/ja/char_103_angel.json`;
  assert.equal(contentUrl(operatorStoryPath('ja', 'char_103_angel'), release), releaseUrl);
  assert.equal(contentUrl(operatorStoryPath('zh-CN', 'char_103_angel'), release), `${release.baseUrl}/public/operator-story/zh-CN/char_103_angel.json`);
  const exporter = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  assert.ok(exporter.includes('scripts/build/build-official-operator-story.ts'), 'the export builds them');
  assert.match(exporter, /[|(]operator-story[|)][^\n]*\\\/\.\+\\\.json\$/, 'and publishes the folder');
  // Never part of the deployment: only the release carries them.
  assert.ok(!JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['generate:public'].includes('build-official-operator-story'));
  const own = operatorStoryPath('ja', 'char_103_angel');
  const loads = async (from: Record<string, unknown>, local = false) => {
    const requests: string[] = [];
    const found = await loadOperatorStory(releaseUrl, 'ja', 'char_103_angel', { local, fetcher: async url => {
      requests.push(url);
      const body = from[url];
      if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
      if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
      return { ok: true, status: 200, json: async () => body };
    } });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: file() }), { found: file(), requests: [releaseUrl] });
  // No deployment copy: a release without the file prints English, with one request.
  assert.deepEqual(await loads({ [own]: file() }), { found: null, requests: [releaseUrl] });
  // next dev reads its own public/ when the release it reads lacks the file.
  assert.deepEqual(await loads({ [own]: file() }, true), { found: file(), requests: [releaseUrl, own] });
  assert.equal((await loads({ [releaseUrl]: 'html' })).found, null);
  assert.equal((await loads({ [releaseUrl]: file('zh-CN') })).found, null, 'another language\'s file is not this one');
  assert.equal((await loads({ [releaseUrl]: { ...file(), id: 'char_002_amiya' } })).found, null, 'nor another operator\'s');
});

const line = (id: string, title: string, text: string | null, status: OperatorVoiceLine['status'] = 'current'): OperatorVoiceLine => ({ id, title, text, category: 'profile', status, unlock: null, order: 0 });

test('every lookup prints the client\'s words where the file has them, and the record\'s English otherwise', () => {
  const story = operatorStoryLookups(file());
  assert.equal(story.lang, 'ja');
  assert.deepEqual(story.profile('Exusiai is a citizen of Laterano.'), { text: EXUSIAI.profile, lang: 'ja' });
  // Rows keep the record's English label as their key.
  assert.deepEqual(story.info('basicInfo', { Gender: 'Female', 'Date of Birth': 'December 24th' }), [
    { key: 'Gender', label: '性別', value: '女', lang: 'ja' }, { key: 'Date of Birth', label: '誕生日', value: '12月24日', lang: 'ja' },
  ]);
  // A block with other rows than the file stays English whole.
  assert.deepEqual(story.info('physicalExam', { 'Physical Strength': 'Standard', Mobility: 'Excellent' }).map(row => [row.label, row.value, row.lang]),
    [['Physical Strength', 'Standard', undefined], ['Mobility', 'Excellent', undefined]]);
  assert.deepEqual(story.file({ section: 'Archive File 1', unlock: 'Unlocked at 50 trust', description: 'She is an optimist.' }),
    { title: '第一資料', text: EXUSIAI.files['Archive File 1'].text, lang: 'ja' });
  assert.deepEqual(story.file({ section: 'Archive File 2', unlock: 'Unlocked at 100 trust', description: 'The gun.' }), { title: 'Archive File 2', text: 'The gun.' });
  assert.deepEqual(story.file({ section: 'constructor', unlock: '', description: 'x' }), { title: 'constructor', text: 'x' }, 'never an inherited key');
  // The operator's own lines are filed under its game id; an outfit's under the outfit set's.
  const own = story.voiceLines(null, [line('CN_001', 'Appointed as Assistant', 'Doctor, give me something to do.'), line('CN_002', 'Talk 1', 'Party?'), line('CN_090', 'Unused recording CN_090', null, 'unused')]);
  assert.deepEqual(own.map(l => [l.id, l.title, l.text, l.lang]), [
    ['CN_001', '秘書任命', 'リーダー、何か仕事をまわしてちょ。', 'ja'], ['CN_002', 'Talk 1', 'Party?', undefined], ['CN_090', 'Unused recording CN_090', null, undefined],
  ]);
  assert.equal(own[0].category, 'profile', 'a line keeps everything else');
  assert.equal(story.voiceLines('char_103_angel@summer#1', [line('CN_002', 'Talk 1', 'Summer!')])[0].text, '夏だね！');
  assert.equal(story.voiceLines('char_103_angel@other#1', [line('CN_002', 'Talk 1', 'Summer!')])[0].text, 'Summer!');
  // Nothing loaded: English everywhere.
  const english = operatorStoryLookups(null);
  assert.equal(english.lang, null);
  assert.deepEqual(english.profile('Exusiai.'), { text: 'Exusiai.' });
  assert.deepEqual(english.info('basicInfo', { Gender: 'Female' }), [{ key: 'Gender', label: 'Gender', value: 'Female' }]);
  const lines = [line('CN_001', 'Appointed as Assistant', 'Hi')];
  assert.equal(english.voiceLines(null, lines), lines, 'the lines themselves, unchanged');
});

test('a missing or draft profile keeps the fan translation source even if other files are native', () => {
  const native = file();
  assert.equal(operatorStoryLookups(native).nativeProfile, true);
  assert.equal(operatorStoryLookups({ ...native, profile: undefined }).nativeProfile, false);
  assert.equal(operatorStoryLookups(null, { version: 1, id: native.id, lang: 'de', text: { Story: 'Geschichte' } }).nativeProfile, false);
});
