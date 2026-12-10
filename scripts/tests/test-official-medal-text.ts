import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadOfficialMedalText, medalWords, officialMedalTextPath, validMedalText } from '../../lib/account/officialMedalText';
import { contentUrl } from '../../lib/content/urls';

const words = {
  medals: { medal_a: { name: '勲章', requirement: '条件' } },
  sets: { set_a: { name: 'セット' } },
  categories: { event: { name: 'イベント' } },
};

test('medal text has only recognised fields and does not match inherited names', () => {
  assert.ok(validMedalText(words));
  assert.equal(medalWords(words.medals, 'medal_a')?.requirement, '条件');
  assert.equal(medalWords(words.medals, 'constructor'), undefined);
  assert.ok(!validMedalText({ ...words, categories: { event: { description: 'a category has only a name' } } }));
  assert.ok(!validMedalText({ ...words, medals: { medal_a: { name: true } } }));
});

test('an absent or mismatched language keeps the catalogue fallback, and can be retried', async context => {
  const url = 'https://example.test/public/official-medal-text-ja.json';
  const ja = { ...words, version: 1, lang: 'ja' };
  const responses = [new Response(null, { status: 404 }), Response.json({ ...ja, lang: 'ko' }), Response.json(ja)];
  const request = context.mock.method(globalThis, 'fetch', async () => responses.shift());
  assert.equal(await loadOfficialMedalText(url, 'ja'), null);
  assert.equal(await loadOfficialMedalText(url, 'ja'), null);
  assert.deepEqual(await loadOfficialMedalText(url, 'ja'), ja);
  assert.deepEqual(await loadOfficialMedalText(url, 'ja'), ja);
  assert.equal(request.mock.callCount(), 3);
});

test('content export writes per-language files and removes them when the data is absent', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-medal-text-'));
  const script = path.resolve('scripts/build/build-official-medal-text.ts');
  const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');
  const run = () => execFileSync(process.execPath, [tsx, script], { cwd: root, stdio: 'pipe' });
  const source = path.join(root, 'data/official-medal-text.json');
  const ja = path.join(root, 'public', officialMedalTextPath('ja'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    run();
    assert.ok(!fs.existsSync(ja));
    fs.writeFileSync(source, JSON.stringify({ version: 1, text: { ja: words, ko: words, 'zh-CN': words } }));
    run();
    assert.deepEqual(JSON.parse(fs.readFileSync(ja, 'utf8')), { version: 1, lang: 'ja', ...words });
    assert.deepEqual(fs.readdirSync(path.join(root, 'public')).sort(), ['official-medal-text-ja.json', 'official-medal-text-ko.json', 'official-medal-text-zh-CN.json']);
    fs.writeFileSync(source, JSON.stringify({ version: 1, text: { ja: words } }));
    assert.throws(run, /invalid ko medal text/);
    fs.writeFileSync(source, 'null');
    assert.throws(run, /invalid ja medal text/);
    fs.rmSync(source);
    run();
    assert.ok(!fs.existsSync(ja));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  const content = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  assert.match(content, /build-official-medal-text\.ts/);
  assert.match(content, /official-medal-text-\(\?:ja\|ko\|zh-CN\)/);
  const release = { release: 'medal-fixture', baseUrl: 'https://example.test', assets: {} };
  assert.equal(contentUrl(officialMedalTextPath('ja'), release), 'https://example.test/public/official-medal-text-ja.json');
});
