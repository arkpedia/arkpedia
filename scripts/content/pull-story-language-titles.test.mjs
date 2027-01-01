import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pullStoryLanguageTitles } from './pull-story-language-titles.mjs';
import { sha256 } from './story-pinned-source.mjs';

function fixture(t, change) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-language-titles-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const pin = { repository:'arkpedia/arkpedia-data', revision:'a'.repeat(40), source:'b'.repeat(40),
    package:'c'.repeat(40), hashes:{} };
  const source = { version:1, revision:pin.source, package:pin.package, editions:{} };
  const files = {};
  for (const language of ['jp','kr','cn','tw']) {
    source.editions[language] = { version:1, revision:pin.source, language, groups:{
      main_1:{ title:'Chapter', sections:[{ index:4, code:'1-1', original:'One', title:language }],
        battles:[{ stageId:'tr_01', code:'TR-1', original:'Training', title:language }] },
    } };
  }
  change?.(source);
  const raw = JSON.stringify(source);
  pin.sha256 = sha256(raw);
  for (const [language, data] of Object.entries(source.editions)) {
    files[language] = JSON.stringify(data) + '\n';
    pin.hashes[language] = sha256(files[language]);
  }
  fs.mkdirSync(path.join(root,'config'));
  const config = path.join(root,'config/story-language-titles.json');
  fs.writeFileSync(config, JSON.stringify(pin));
  fs.writeFileSync(path.join(root,'config/story-battle.json'), JSON.stringify({
    package:pin.package, source:pin.source, index:{ main_1:[['tr_01','TR-1','Training',4]] },
  }));
  const read = async (url, init) => {
    assert.equal(init.redirect, 'error');
    assert.equal(url, 'https://raw.githubusercontent.com/' + pin.repository + '/' + pin.revision + '/importer/story-language-titles.json');
    return new Response(raw);
  };
  return { root, pin, files, read, config };
}

test('one immutable source produces only four text files and a fully offline warm rerun', async t => {
  const { root, pin, files, read } = fixture(t);
  await pullStoryLanguageTitles(root, read);
  const dir = path.join(root,'public/story-reader-supplement',pin.revision,'titles');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['cn.json','jp.json','kr.json','tw.json']);
  for (const [key, body] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir,key + '.json'),'utf8'), body);
  fs.writeFileSync(path.join(dir,'tw.json'), 'outdated');
  await pullStoryLanguageTitles(root, () => assert.fail('warm title seed tried to fetch'));
  assert.equal(fs.readFileSync(path.join(dir,'tw.json'),'utf8'), files.tw);
});

test('a malformed final edition, wrong package or changed digest writes no titles', async t => {
  const invalid = [
    data => data.editions.tw.groups.main_1.sections.push(data.editions.tw.groups.main_1.sections[0]),
    data => { data.editions.tw.groups.main_1.title = '<script>'; },
    data => { data.editions.tw.groups.main_1.sections[0].audio = 'unexpected'; },
    data => { delete data.editions.tw.groups.main_1.battles; },
    data => { data.editions.tw.groups.main_1.battles[0].stageId = 'lt_tr_01'; },
    data => { data.editions.tw.groups.main_1.battles[0].code = 'TR-2'; },
    data => { data.editions.tw.groups.main_1.battles[0].original = 'Different'; },
    data => { data.editions.tw.groups.main_1.battles[0].audio = 'unexpected'; },
    data => { data.editions.tw.groups.main_1.battles.push(data.editions.tw.groups.main_1.battles[0]); },
    data => { data.editions.tw.language = 'cn'; },
    data => { data.editions.tw.revision = 'd'.repeat(40); },
    data => { data.package = 'd'.repeat(40); },
  ];
  for (const change of invalid) {
    const { root, read } = fixture(t, change);
    await assert.rejects(pullStoryLanguageTitles(root, read), /Invalid Story title file tw|Mismatched Story title source/);
    assert.equal(fs.existsSync(path.join(root,'public')), false);
    assert.equal(fs.existsSync(path.join(root,'.cache')), false);
  }
  const { root, pin, config, read } = fixture(t);
  await assert.rejects(pullStoryLanguageTitles(root, () => new Response('{}')), /Mismatched Story catalogue checksum/);
  pin.hashes.tw = pin.hashes.cn;
  fs.writeFileSync(config, JSON.stringify(pin));
  await assert.rejects(pullStoryLanguageTitles(root, read), /Mismatched Story title file tw/);
  assert.equal(fs.existsSync(path.join(root,'public')), false);
  assert.equal(fs.existsSync(path.join(root,'.cache')), false);
});
