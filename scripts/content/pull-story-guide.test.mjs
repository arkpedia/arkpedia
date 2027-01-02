import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pullStoryGuide } from './pull-story-guide.mjs';
import { sha256 } from './story-pinned-source.mjs';

function fixture(t, edit = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'story-guide-'));
  t.after(() => fs.rmSync(root,{ recursive:true,force:true }));
  const source = 'a'.repeat(40), revision = 'b'.repeat(40);
  const hashes = {}, editions = {};
  for (const language of ['en','jp','kr','cn','tw']) {
    const file = (path,n,restart = false) => ({
      path, oid:'c'.repeat(40), rows:Array.from({length:n}, (_,i) => ({
        speaker:'A', runs:[restart && i === 1 ? '{@nickname}' : language],
      })),
    });
    const level = (number, counts) => counts.map((n,i) =>
      file('obt/tutorial/level/guide_0' + number + '_' + 'abcdefghi'[i],n));
    const groups = {
      first:level(1,[4,14,5,7]), after:[file('obt/guide/beg/1a_guide_1to2',1)],
      restart:[file('obt/guide/beg/1b_guide_1to2',3,true)], second:level(2,[3,12,2,2,3,3,2,1,3]),
    };
    editions[language] = { version:1, revision:source, language, groups };
    hashes[language] = sha256(JSON.stringify(editions[language]) + '\n');
  }
  edit(editions.tw.groups);
  const body = JSON.stringify({ version:1,revision:source,editions });
  const pin = { repository:'arkpedia/arkpedia-data',revision,source,hashes,sha256:sha256(body) };
  fs.mkdirSync(path.join(root,'config'));
  fs.writeFileSync(path.join(root,'config/story-guide.json'),JSON.stringify(pin));
  return { root, pin, get:async url => {
    assert.equal(url,'https://raw.githubusercontent.com/arkpedia/arkpedia-data/' + revision + '/importer/story-guide.json');
    return new Response(body);
  } };
}

test('a single source seeds only the five optional prologue texts and supports offline reuse', async t => {
  const {root,pin,get} = fixture(t);
  await pullStoryGuide(root,get);
  await pullStoryGuide(root,async () => { throw Error('Unexpected request'); });
  const output = path.join(root,'public/story-reader-supplement',pin.revision,'guide');
  assert.equal(fs.readdirSync(output).length,5);
  for (const [language,hash] of Object.entries(pin.hashes)) {
    assert.equal(sha256(fs.readFileSync(path.join(output,language + '.json'))),hash);
  }
  assert.ok(!fs.existsSync(path.join(root,'data')));
});

test('a changed bridge, instruction or checksum blocks every edition before writing', async t => {
  for (const edit of [
    g => g.after.splice(0,1,g.restart[0]), g => { g.second[0].rows[0].target = 'guide_02'; },
    g => { g.first[0].rows[0].runs = ['Edited']; },
  ]) {
    const {root,get} = fixture(t,edit);
    await assert.rejects(pullStoryGuide(root,get), /prologue transcript/);
    assert.equal(fs.existsSync(path.join(root,'public')),false);
  }
});
