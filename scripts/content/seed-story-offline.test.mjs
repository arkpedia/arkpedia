import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { localStorySource, seedStoryOffline } from './seed-story-offline.mjs';
import { seedStoryData, storyPins } from './seed-story-data.mjs';

test('offline Story loader refuses mutable refs, other repositories, credentials and non-text files', async () => {
  assert.throws(() => localStorySource(''));
  const read = localStorySource('.');
  const prefix = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/';
  const source = prefix + 'e'.repeat(40) + '/importer/story-battle/jp.json';
  for (const url of [source.replace('e'.repeat(40), 'main'), source.replace('arkpedia/', 'elsewhere/'),
    source.replace('https://', 'https://owner@'), source.replace('jp.json', 'jp.ogg'),
    source.replace('battle/jp', 'catalogue-languages/en'), source.replace('battle/jp', 'supplement/sandbox_2/7'),
    source.replace('jp.json', '../story-battle/jp.json'), source + '?query', source.replace('jp.json', 'hidden.json')]) {
    await assert.rejects(read(url), /Unexpected offline Story source/);
  }
});

// Optional because a clean app checkout does not include arkpedia-data.
// Always start with empty cache and public directories. An offline rerun
// verifies the output without depending on either Git or a network fetch.
if (process.env.STORY_LOCAL_DATA_ROOT) test('the frozen Story data commits build cold and warm without network access', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-cold-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  fs.mkdirSync(path.join(root, 'config'));
  const pins = Object.keys(storyPins).map(name => {
    const file = 'config/' + name + '.json';
    fs.copyFileSync(file, path.join(root, file));
    return [name, JSON.parse(fs.readFileSync(file, 'utf8'))];
  });
  await seedStoryOffline(root, process.env.STORY_LOCAL_DATA_ROOT);
  const stats = () => Object.fromEntries(pins.map(([name, pin]) => {
    const dir = path.join(root, 'public/story-reader-supplement', pin.revision);
    const files = fs.readdirSync(dir, { recursive:true }).filter(name => name.endsWith('.json')).sort();
    const sizes = files.map(name => fs.statSync(path.join(dir, name)).size);
    return [name, { files:files.length, bytes:sizes.reduce((n, size) => n + size, 0), largest:Math.max(...sizes) }];
  }));
  const cold = stats();
  const { aliases, package:revision } = JSON.parse(fs.readFileSync(path.join(root, '.cache/story-supplement/aliases.json')));
  assert.equal(revision, pins.find(([key]) => key === 'story-catalogue-supplement')[1].package);
  assert.equal(Object.keys(aliases).length, 8);
  assert.equal(Object.values(aliases).flat().length, 12);
  const limits = {
    'story-supplement':[8,128],
    'story-catalogue-supplement':[1760,512],
    'story-battle':[80,128],
    'story-lore':[49,1024],
    'story-related':[5,1024],
    'story-guide':[5,16],
    'story-language-titles':[4,384],
    'story-language-synopses':[65,96],
    'story-writings':[40,512],
    'story-tutorials':[5,32],
  };
  assert.deepEqual(Object.keys(cold).sort(), Object.keys(limits).sort());
  for (const [name,[files, kib]] of Object.entries(limits)) {
    assert.equal(cold[name].files, files, name);
    assert.ok(cold[name].largest <= kib * 1024, name);
  }
  assert.equal(fs.existsSync(path.join(root, 'data')), false);
  assert.equal(fs.existsSync(path.join(root, 'public/story-reader')), false);
  const offline = () => assert.fail('Verified files must not require a fetch');
  await seedStoryData({ root, fetchImpl:offline });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.cache/story-supplement/stage-links.json'))), {});
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.cache/story-supplement/stage-modes.json'))), []);
  assert.deepEqual(stats(), cold);
  console.log('Cold and warm Story outputs', cold);
});
