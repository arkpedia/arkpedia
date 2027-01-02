import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { checkSoloLinks, writingProjection } from './pull-story-writings.mjs';
import { sha256 } from './story-pinned-source.mjs';

const read = file => JSON.parse(fs.readFileSync(file));
const pin = read('config/story-writings.json');
const source = language => read(path.join('.cache/story-supplement', pin.revision, 'importer/story-writings', language + '.json'));

test('all 40 pinned files reproduce the approved chapter text and region-independent identities', () => {
  let identity;
  for (const [language, expected] of Object.entries(pin.languages)) {
    const projected = writingProjection(source(language), pin);
    identity ??= projected.identity;
    assert.deepEqual(projected.identity, identity);
    assert.deepEqual(projected.hashes, expected.hashes);
    assert.equal(Object.keys(projected.files).length, 8);
    for (const [id, body] of Object.entries(projected.files)) {
      const publicFile = path.join('public/story-reader-supplement', pin.revision, 'writings', language, id + '.json');
      assert.equal(sha256(fs.readFileSync(publicFile)), sha256(body));
    }
  }
});

test('discard missing entries, media fields, malformed hints, duplicate routes and swapped addresses', () => {
  for (const change of [
    d => d.act17side.logs.pop(),
    d => { d.act17side.logs[1].after = 'http://example.invalid'; },
    d => { d.act42side.workshop[0].audio = 'disabled'; },
    d => { d.main_14.incidents[0].options[0].title = ''; },
    d => { d.act21side.solos[0].links[0].part = 118; },
    d => { d.act21side.solos[0].links[0].path = '../unrelated'; },
  ]) {
    const data = source('en');
    change(data.chapters);
    assert.throws(() => writingProjection(data, pin), /Invalid Story writings/);
  }
  const { solos } = source('en').chapters.act21side;
  const sections = solos.flatMap(o => o.links ?? []).map(({ part, path }) => ({ index: part, path }));
  checkSoloLinks(solos, sections);
  [sections[0].path, sections[1].path] = [sections[1].path, sections[0].path];
  assert.throws(() => checkSoloLinks(solos, sections), /Mismatched solo action/);
});
