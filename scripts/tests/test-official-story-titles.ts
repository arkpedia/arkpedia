import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { officialStoryTitlePath, storyTitleLookups, validStoryTitleGroups } from '../../lib/story/officialStoryTitles';
import { contentUrl } from '../../lib/content/urls';

const groups = { chapter: { title: '公式の章', sections: [
  { code: 'RS-1', original: 'Original', title: '公式の場面' },
  { code: 'RS-1', original: 'Other', title: 'もう一つの場面' },
] } };

test('the chapter popup requires unambiguous English metadata in its group', () => {
  const title = storyTitleLookups({ version: 1, lang: 'ja', groups });
  assert.equal(title.group('chapter'), '公式の章');
  assert.equal(title.group('constructor'), undefined);
  assert.equal(title.section('chapter', 'RS-1', 'Original'), '公式の場面');
  assert.equal(title.section('chapter', 'RS-1', 'Unrelated title'), undefined);
  assert.equal(storyTitleLookups(null).group('chapter'), undefined);
  const sections = [...groups.chapter.sections, { ...groups.chapter.sections[0], title: '別の題名' }];
  const ambiguous = storyTitleLookups({ version: 1, lang: 'ja', groups: { chapter: { ...groups.chapter, sections } } });
  assert.equal(ambiguous.section('chapter', 'RS-1', 'Original'), undefined);
});

test('the validated language files publish alongside the original story records', () => {
  assert.ok(validStoryTitleGroups(groups));
  assert.ok(!validStoryTitleGroups({ chapter: { title: 'Bad', sections: [{ code: 'RS-1' }] } }));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-story-titles-'));
  const script = path.resolve('scripts/build/build-official-story-titles.ts');
  const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');
  const run = () => execFileSync(process.execPath, [tsx, script], { cwd: root, stdio: 'pipe' });
  const source = path.join(root, 'data/official-story-titles.json');
  const ja = path.join(root, 'public', officialStoryTitlePath('ja'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    run();
    assert.ok(!fs.existsSync(ja));
    fs.writeFileSync(source, JSON.stringify({ version: 1, text: { ja: groups, ko: groups, 'zh-CN': groups } }));
    run();
    assert.deepEqual(JSON.parse(fs.readFileSync(ja, 'utf8')), { version: 1, lang: 'ja', groups });
    fs.writeFileSync(source, 'null');
    assert.throws(run, /invalid ja story titles/);
    fs.rmSync(source);
    run();
    assert.ok(!fs.existsSync(ja));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
  assert.match(fs.readFileSync('scripts/content/export.mjs', 'utf8'), /build-official-story-titles\.ts/);
  assert.equal(contentUrl(officialStoryTitlePath('ja'), { release: 'story', baseUrl: 'https://example.test', assets: {} }), 'https://example.test/public/official-story-titles-ja.json');
});
