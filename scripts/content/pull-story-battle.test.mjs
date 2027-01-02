import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { battleProjection, pullStoryBattle } from './pull-story-battle.mjs';
import { sha256 } from './story-pinned-source.mjs';

const stage = { stageId:'sub_07-1-1', code:'S7-1', title:'Ambush-1', anchor:20,
  parts:[{ path:'obt/tutorial/level/sub_07-1-1', oid:'c'.repeat(40), rows:[{ speaker:'12F', text:'Watch.' },
    { choices:[{ label:'Yes', value:'1' }] }] }] };
function fixture(t, mutate) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-battle-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const pin = { repository:'arkpedia/arkpedia-data', revision:'a'.repeat(40), source:'b'.repeat(40),
    package:'c'.repeat(40), languages:{} };
  const files = {};
  fs.mkdirSync(path.join(root, 'config'));
  for (const language of ['en','jp','kr','cn','tw']) {
    const data = { language, revision:pin.source, version:1, chapters:{ main_7:[structuredClone(stage)] } };
    if (language === 'tw') mutate?.(data.chapters.main_7[0]);
    const { index, digests } = battleProjection(data);
    pin.index ??= index;
    const body = JSON.stringify(data);
    pin.languages[language] = { sha256:sha256(body), digests };
    files['importer/story-battle/' + language + '.json'] = body;
  }
  const save = () => fs.writeFileSync(path.join(root, 'config/story-battle.json'), JSON.stringify(pin));
  save();
  const fetch = async (url, init) => {
    assert.equal(init.redirect, 'error');
    const prefix = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/' + pin.revision + '/';
    assert.ok(url.startsWith(prefix));
    return new Response(files[url.slice(prefix.length)]);
  };
  return { root, pin, fetch, save };
}

test('only indexed text reaches the battle payload and the committed digest covers each emitted file', async t => {
  const { root, pin, fetch } = fixture(t);
  await pullStoryBattle(root, fetch);
  for (const [language, source] of Object.entries(pin.languages)) {
    for (const [number, hash] of Object.entries(source.digests)) {
      const body = fs.readFileSync(path.join(root, 'public/story-reader-supplement', pin.revision, 'battle', language, number + '.json'));
      assert.equal(sha256(body), hash);
      assert.deepEqual(JSON.parse(body).stages[stage.stageId], { id:'main_7', rows:stage.parts[0].rows });
    }
  }
  assert.ok(!fs.existsSync(path.join(root, 'data')));
});

test('shifted placement, swapped scripts and missing answers invalidate a whole projection, including earlier languages', async t => {
  for (const mutate of [
    row => { row.anchor++; },
    row => { row.parts[0].path += '_other'; },
    row => { row.parts[0].rows.pop(); },
  ]) {
    const { root, fetch } = fixture(t, mutate);
    await assert.rejects(pullStoryBattle(root, fetch), /Mismatched battle data/);
    assert.ok(!fs.existsSync(path.join(root, 'public')));
  }
  const { root, pin, fetch, save } = fixture(t);
  pin.languages.en.digests = {};
  save();
  await assert.rejects(pullStoryBattle(root, fetch), /Mismatched battle data/);
  assert.ok(!fs.existsSync(path.join(root, 'public')));
});

test('a missing regional archive cannot exempt an unrelated stage or language', async t => {
  for (const [language, stage] of [['jp','act13mini_s01'], ['tw','sub_07-1-1'], ['tw','act13mini_s01']]) {
    const { root, pin, save, fetch } = fixture(t);
    pin.languages[language].missing = [stage];
    save();
    await assert.rejects(pullStoryBattle(root, fetch), /Unexpected missing battle data/);
    assert.ok(!fs.existsSync(path.join(root, 'public')));
  }
});

test('unexpected action data and malformed stage IDs cannot enter static text', () => {
  for (const mutate of [s => { s.stageId = '../escape'; }, s => { s.parts[0].rows[0].person = 'invented'; },
    s => { s.parts[0].rows[0].cue = 'action'; }, s => { s.parts[0].rows[1].choices[0].value = '2'; },
    s => { s.parts[0].rows = []; }]) {
    const row = structuredClone(stage);
    mutate(row);
    assert.throws(() => battleProjection({ version:1, revision:'a'.repeat(40), language:'en', chapters:{ main_7:[row] } }));
  }
});
