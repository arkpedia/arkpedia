import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { catalogueRoutes, pullStoryCatalogue, storyAliasPairs } from './pull-story-catalogue.mjs';

test('chapter aliases require a verified address, same script path and every original line', () => {
  const lines = [{ kind:'dialogue', text:'a', speaker:'b' }];
  const rows = [0,1].map(index => ({ index, title:'Intro', path:'activities/act17d7/level_act17d7_entry', lines }));
  assert.deepEqual(storyAliasPairs('other', rows), []);
  assert.deepEqual(storyAliasPairs('act17d7', rows), [[1,0,'Intro']]);
  for (const altered of [{ path:'other' }, { lines:[] }, { lines:[{ ...lines[0], speaker:'c' }] }]) {
    assert.throws(() => storyAliasPairs('act17d7', [rows[0], { ...rows[1], ...altered }]), /alias no longer matches/);
  }
  assert.throws(() => storyAliasPairs('rogue_1', rows), /alias no longer matches/);
});

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function fixture(t, change) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-catalogue-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const revision = 'a'.repeat(40);
  const source = 'b'.repeat(40);
  const artRevision = 'c'.repeat(40);
  const group = { id:'main_9', title:'Chapter 09', category:'main', url:'https://arknights.timo.beer/story.html#main&main_9&0',
    sections:[{ index:0, path:'obt/main/level_main_9_chapter_recap', tag:'', code:'', title:'Recap',
      lines:[{ kind:'dialogue', speaker:'Speaker', text:'A sentence.' }] }] };
  const data = { version:1, package:revision, revision:source, artRevision, entries:[group] };
  const pin = { repository:'arkpedia/arkpedia-data', revision, package:revision, source, artRevision,
    archiveRevision:'d'.repeat(40), miniRevision:'e'.repeat(40), archiveChinaRevision:'f'.repeat(40),
    archiveTaiwanRevision:'1'.repeat(40),
    routes:catalogueRoutes(data.entries), languages:{} };
  change?.(group, pin, data);
  const body = JSON.stringify(data);
  const bodies = { 'importer/story-catalogue-supplement.json':body };
  for (const language of ['cn', 'jp', 'kr', 'tw']) {
    const text = JSON.stringify({ version:1, package:revision, language, revision:source, english:digest(body),
      episodes:Object.fromEntries(group.sections.map(s => [group.id + '/' + s.index, { path:s.path, rows:s.lines }])) });
    bodies['importer/story-catalogue-languages/' + language + '.json'] = text;
    pin.languages[language] = { sha256:digest(text), missing:[] };
  }
  fs.mkdirSync(path.join(root, 'config'));
  const save = () => fs.writeFileSync(path.join(root, 'config/story-catalogue-supplement.json'), JSON.stringify({ ...pin, sha256:digest(body) }));
  save();
  const fetch = (url, init) => {
    const prefix = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/' + revision + '/';
    assert.ok(url.startsWith(prefix) && Object.hasOwn(bodies, url.slice(prefix.length)));
    assert.equal(init.redirect, 'error');
    return new Response(bodies[url.slice(prefix.length)]);
  };
  return { root, fetch, revision, group, pin, save, bodies };
}

test('the TW vignette requires its original client even with a valid digest and matching row count', async t => {
  for (const replace of [false, true]) {
    const { root, pin, fetch, bodies, save } = fixture(t, (group, pin) => {
      Object.assign(group, { id:'act13mini', category:'mini', archiveRevision:pin.miniRevision,
        url:'https://arknights.timo.beer/story.html#mini&act13mini&0' });
      group.sections[0].path = 'activities/act13mini/level_act13mini_st01';
      pin.routes = catalogueRoutes([group]);
    });
    for (const [locale, revision] of Object.entries({ jp:pin.miniRevision, kr:pin.miniRevision,
      cn:pin.archiveChinaRevision, tw:replace ? pin.archiveChinaRevision : pin.archiveTaiwanRevision })) {
      const key = 'importer/story-catalogue-languages/' + locale + '.json';
      const body = JSON.parse(bodies[key]);
      body.episodes['act13mini/0'].archiveRevision = revision;
      bodies[key] = JSON.stringify(body);
      pin.languages[locale].sha256 = digest(bodies[key]);
    }
    save();
    if (replace) {
      await assert.rejects(pullStoryCatalogue(root, fetch), /Mismatched Story text tw/);
      assert.ok(!fs.existsSync(path.join(root, 'public')));
    } else await pullStoryCatalogue(root, fetch);
  }
});

test('the final locale must also match the primary or the chapter aliases never ship', async t => {
  const { root, fetch, pin, save, bodies } = fixture(t, (group,pin) => {
    group.id = 'act17d7';
    group.category = 'extra';
    group.url = 'https://arknights.timo.beer/story.html#extra&act17d7&0';
    group.sections.push({ ...group.sections[0], index:1, title:'Other name' });
    pin.routes = catalogueRoutes([group]);
  });
  const key = 'importer/story-catalogue-languages/tw.json';
  const data = JSON.parse(bodies[key]);
  data.episodes['act17d7/1'].rows[0].text = 'Different story';
  bodies[key] = JSON.stringify(data);
  pin.languages.tw.sha256 = digest(bodies[key]);
  save();
  await assert.rejects(pullStoryCatalogue(root, fetch), /Regional Story alias no longer matches tw/);
  assert.equal(fs.existsSync(path.join(root, '.cache')), false);
  assert.equal(fs.existsSync(path.join(root, 'public')), false);
});

test('pinned records split into chapter metadata and on-demand text without touching the live data or other package', async t => {
  const { root, fetch, revision, group } = fixture(t);
  await pullStoryCatalogue(root, fetch);
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const output = 'public/story-reader-supplement/' + revision + '/';
  assert.deepEqual(read(output + 'main_9/0.json'), group.sections[0].lines);
  const chapter = read(output + 'main_9.json');
  assert.equal(chapter.minutes, 1);
  assert.deepEqual(read('.cache/story-supplement/catalogue-words.json'), {
    package:revision, revision, counts:{ main_9:[0,2] },
  });
  assert.equal(chapter.sections[0].lines, undefined);
  assert.deepEqual(chapter.cast, []);
  for (const language of ['cn', 'jp', 'kr', 'tw']) {
    const files = fs.readdirSync(path.join(root, output, language));
    assert.equal(files.length, 1);
    const translated = read(path.join(output, language, files[0]));
    assert.equal(translated.language, language);
    assert.deepEqual(translated.episodes['main_9/0'].rows, group.sections[0].lines);
  }
  assert.deepEqual(read('.cache/story-supplement/catalogue.json'), { added:[], labels:{ main_9:{ 0:'Recap' } } });
  assert.ok(!fs.existsSync(path.join(root, 'data')) && !fs.existsSync(path.join(root, 'public/story-reader')));
  await pullStoryCatalogue(root, () => assert.fail('verified cache should need no download'));
  fs.writeFileSync(path.join(root, '.cache/story-supplement', revision, 'importer/story-catalogue-supplement.json'), 'old');
  await assert.rejects(pullStoryCatalogue(root, () => new Response('wrong bytes')), /checksum/);
  assert.deepEqual(read(output + 'main_9/0.json'), group.sections[0].lines);
});

test('regional source, route, structure, digest and size failures cannot leave a partial public catalogue', async t => {
  for (const change of [
    data => { data.language = 'kr'; },
    data => { data.english = '0'.repeat(64); },
    data => { data.episodes = {}; },
    data => { data.episodes['main_9/0'].archiveRevision = 'd'.repeat(40); },
    data => { data.episodes['main_9/0'].rows[0].kind = 'choice'; },
    data => { data.episodes['main_9/0'].rows[0].cues = []; },
    data => { data.episodes['main_9/0'].rows[0].text = 'x'.repeat(512 * 1024); },
    data => { data.episodes['main_9/0'].rows[0].text = 'x'.repeat(5 * 1024 * 1024); },
    null,
  ]) {
    const { root, fetch, pin, save, bodies } = fixture(t);
    const key = 'importer/story-catalogue-languages/tw.json';
    const data = JSON.parse(bodies[key]);
    change?.(data);
    bodies[key] = JSON.stringify(data);
    pin.languages.tw.sha256 = change ? digest(bodies[key]) : '0'.repeat(64);
    save();
    await assert.rejects(pullStoryCatalogue(root, fetch), /Mismatched|too large/);
    assert.ok(!fs.existsSync(path.join(root, '.cache')) && !fs.existsSync(path.join(root, 'public')));
  }
});

test('reject a conflicting package, unknown route, unsafe path or unreviewed archive before any write', async t => {
  for (const change of [
    (_, pin) => { pin.package = 'f'.repeat(40); },
    (_, pin) => { pin.archiveTaiwanRevision = 'master'; },
    group => { group.sections[0].index = 1; },
    group => { group.id = '../main_9'; },
    group => { group.sections[0].path = 'obt/../other'; },
    group => { group.archiveRevision = 'd'.repeat(40); },
    group => { group.sections[0].lines = []; },
    group => { group.url = 'https://example.invalid/'; },
  ]) {
    const { root, fetch } = fixture(t, change);
    await assert.rejects(pullStoryCatalogue(root, fetch), /Invalid|Mismatched/);
    assert.ok(!fs.existsSync(path.join(root, '.cache')) && !fs.existsSync(path.join(root, 'public')));
  }
});
