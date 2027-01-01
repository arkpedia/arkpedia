import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pullStorySupplement } from './pull-story-supplement.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');
const revision = 'a'.repeat(40);
const folder = 'importer/story-supplement/';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-supplement-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), JSON.stringify(value));
  };
  const input = {
    [folder + 'story-release-dates.json']: '{"2026-01-01":["sandbox_2"]}',
    [folder + 'story-manga-dates.json']: '{"comic":"2025-01-01"}',
  };
  const sections = Array.from({ length: 7 }, (_, index) => {
    input[folder + 'sandbox_2/' + index + '.json'] = JSON.stringify([{ text: String(index) }]);
    return { index, path: 'obt/sandboxperm/sandbox_2/sandbox_2_' + index, cast: [] };
  });
  input[folder + 'sandbox_2.json'] = JSON.stringify({ sections, cast: [], revision, artRevision: revision });
  const files = Object.fromEntries(Object.entries(input).filter(([name]) => name.startsWith(folder + 'sandbox_2'))
    .map(([name, text]) => [name.slice(folder.length), hash(text)]));
  const manifest = { version: 1, package: revision, revision, artRevision: revision, files };
  input[folder + 'manifest.json'] = JSON.stringify(manifest);
  const pin = { repository: 'arkpedia/arkpedia-data', revision, package: revision,
    manifest: hash(input[folder + 'manifest.json']),
    dates: { 'story-release-dates.json': hash(input[folder + 'story-release-dates.json']),
      'story-manga-dates.json': hash(input[folder + 'story-manga-dates.json']) } };
  write('config/story-supplement.json', pin);
  const requested = [];
  const fetch = async (url, options) => {
    const prefix = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data/' + revision + '/';
    assert.ok(url.startsWith(prefix));
    assert.equal(options.redirect, 'error');
    const file = url.slice(prefix.length);
    requested.push(file);
    return file in input ? new Response(input[file]) : new Response(null, { status: 404 });
  };
  return { root, write, input, fetch, requested, pin, manifest };
}

test('older live and browser sources keep their own records while the Story package gains exactly eight static files', async t => {
  const { root, input, fetch, requested, write } = fixture(t);
  await pullStorySupplement(root, fetch);
  assert.deepEqual(requested.sort(), Object.keys(input).sort());
  assert.ok(!fs.existsSync(path.join(root, 'data')));
  const output = path.join(root, 'public/story-reader-supplement', revision);
  assert.deepEqual(fs.readdirSync(output).sort(), ['sandbox_2', 'sandbox_2.json']);
  assert.equal(fs.readdirSync(path.join(output, 'sandbox_2')).length, 7);
  const dates = () => JSON.parse(fs.readFileSync(path.join(root, '.cache/story-supplement/dates.json'), 'utf8'));
  assert.deepEqual(dates().releases, { '2026-01-01': ['sandbox_2'] });
  write('data/story-release-dates.json', { '2026-01-02': ['different'] });
  write('data/story-manga-dates.json', {});
  write('data/story-reader/index.json', { ids: ['newer'] });
  await pullStorySupplement(root, () => assert.fail('cached records must be verified locally'));
  assert.deepEqual(dates(), { releases: { '2026-01-02': ['different'] }, manga: {} });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/story-reader/index.json'), 'utf8')), { ids: ['newer'] });
});

test('native date tables are used without fetching either fallback', async t => {
  const { root, fetch, requested, write } = fixture(t);
  write('data/story-release-dates.json', {});
  write('data/story-manga-dates.json', {});
  await pullStorySupplement(root, fetch);
  assert.equal(requested.length, 9);
  assert.ok(requested.every(name => name.startsWith(folder) && !name.endsWith('-dates.json')));
});

test('a transient raw GitHub 404 retries the same immutable data record', async t => {
  const { root, fetch } = fixture(t);
  let attempts = 0;
  await pullStorySupplement(root, (url, options) => {
    const target = decodeURIComponent(url);
    if (target.endsWith('/sandbox_2/2.json') && ++attempts === 1) return new Response(null, { status: 404 });
    return fetch(target, options);
  });
  assert.equal(attempts, 2);
});

test('a missing, tampered or misrouted part prevents writing any supplement', async t => {
  for (const failure of ['missing', 'tampered', 'wrong-path']) {
    const { root, input, fetch, requested, pin, manifest, write } = fixture(t);
    const file = 'sandbox_2/6.json';
    if (failure === 'missing') delete input[folder + file];
    if (failure === 'tampered') input[folder + file] = '[]';
    if (failure === 'wrong-path') {
      manifest.files['../escape.json'] = manifest.files[file];
      delete manifest.files[file];
      input[folder + 'manifest.json'] = JSON.stringify(manifest);
      write('config/story-supplement.json', { ...pin, manifest: hash(input[folder + 'manifest.json']) });
    }
    await assert.rejects(pullStorySupplement(root, fetch), /HTTP 404|Mismatched Story record|Missing Story checksum/);
    assert.ok(requested.every(name => !name.includes('escape')));
    assert.ok(!fs.existsSync(path.join(root, 'public')));
    assert.ok(!fs.existsSync(path.join(root, '.cache')));
  }
});
