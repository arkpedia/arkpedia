import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { projectStorySynopses, pullStoryLanguageSynopses } from './pull-story-language-synopses.mjs';
import { sha256 } from './story-pinned-source.mjs';

function source() {
  const data = { version:1, revision:'b'.repeat(40), package:'c'.repeat(40), rows:{} };
  for (const id of 'abcdefghijklmnopq') {
    const translations = { jp:'JP ' + id, kr:'KR ' + id, cn:'CN ' + id, tw:'TW ' + id };
    if (id === 'q') { translations.en = 'EN q'; delete translations.tw; }
    data.rows[id + '/0'] = { storyId:id + '_0', path:'obt/' + id, english:sha256('EN ' + id), translations };
  }
  return data;
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-synopses-'));
  t.after(() => fs.rmSync(root,{ recursive:true, force:true }));
  const data = source(), raw = JSON.stringify(data);
  const { files, ...metadata } = projectStorySynopses(data);
  const pin = { repository:'arkpedia/arkpedia-data', revision:'a'.repeat(40), source:data.revision,
    package:data.package, sha256:sha256(raw), ...metadata };
  fs.mkdirSync(path.join(root,'config'));
  const save = () => fs.writeFileSync(path.join(root,'config/story-language-synopses.json'), JSON.stringify(pin));
  const read = async (url, options) => {
    assert.equal(url, 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/' + pin.revision +
      '/importer/story-language-synopses.json');
    assert.equal(options.redirect,'error');
    return new Response(raw);
  };
  return { root, pin, files, save, read };
}

test('the seed projects only supplemental English and available translations, and replays offline', async t => {
  const { root, pin, files, save, read } = fixture(t);
  save();
  await pullStoryLanguageSynopses(root, read);
  const dir = path.join(root,'public/story-reader-supplement',pin.revision,'synopses');
  assert.equal(files.size,65);
  assert.deepEqual(Object.keys(JSON.parse(files.get('en/0.json')).rows),['q/0']);
  assert.deepEqual(pin.missingTW,['q/0']);
  assert.equal(JSON.stringify(pin).includes('EN q'),false);
  for (const [name,bytes] of files) assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),bytes);
  fs.writeFileSync(path.join(dir,'jp/4.json'),'corrupt');
  await pullStoryLanguageSynopses(root, () => assert.fail('Warm synopsis seed tried to fetch'));
  assert.equal(fs.readFileSync(path.join(dir,'jp/4.json'),'utf8'),files.get('jp/4.json'));
});

test('wrong language, identity, source, projection and unapproved fields fail closed', async t => {
  for (const change of [
    row => { row.translations.other = 'unknown'; },
    row => { delete row.translations.kr; },
    row => { row.translations.en = 'changed'; },
    row => { row.translations.cn = '<i>unsafe</i>'; },
    row => { row.translations.tw = 'x'.repeat(1025); },
    row => { row.path = 'obt/../elsewhere'; },
    row => { row.storyId = 'b_0'; },
    row => { row.audio = 'unapproved'; },
  ]) {
    const data = source();
    change(data.rows['a/0']);
    assert.throws(() => projectStorySynopses(data));
  }
  for (const change of [
    pin => { pin.package = 'd'.repeat(40); },
    pin => { pin.source = 'd'.repeat(40); },
    pin => { pin.sha256 = 'd'.repeat(64); },
    pin => { pin.hashes.tw[15] = pin.hashes.cn[15]; },
    pin => { pin.extras = {}; },
    pin => { pin.missingTW = []; },
  ]) {
    const { root, pin, save, read } = fixture(t);
    change(pin);
    save();
    await assert.rejects(pullStoryLanguageSynopses(root,read));
    assert.equal(fs.existsSync(path.join(root,'public')),false);
    assert.equal(fs.existsSync(path.join(root,'.cache')),false);
  }
});
