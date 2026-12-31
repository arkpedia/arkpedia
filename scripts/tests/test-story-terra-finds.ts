import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { modelDetails } from '../../components/story/terraModelDetails';
import { navisId } from '../../components/story/terraNavisDetails';
import { findsA } from '../../lib/story/terraFindsA';
import { findsB } from '../../lib/story/terraFindsB';
import { findsC } from '../../lib/story/terraFindsC';
import { createLandmarkPick } from '../../lib/story/terraLandmarkPick';
import { homeOrbit, unpackModel } from '../../lib/story/terraOrbit';
import previews from '../../lib/story/terraPreviews.json';
import { TERRA_REVIEW_ROOT } from '../../lib/story/terraReview';
import sites from '../../lib/story/terraSites.json';

const local = { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' };
const root = 'public' + TERRA_REVIEW_ROOT;

test('all 97 sites have one catalogue entry and distinct, named details', () => {
  const ids = [navisId, ...[findsA, findsB, findsC].flatMap(data => Object.keys(data))];
  assert.equal(sites.length, 97);
  assert.deepEqual(ids.sort(), sites.map(site => site.key).sort());
  for (const { key } of sites) {
    const model = modelDetails(key);
    assert.ok(model, key);
    const { parts, notes, initial, finds } = model;
    assert.ok(parts.includes(initial), key);
    assert.ok(parts.length >= 2 && parts.length <= 4, key);
    assert.equal(new Set(parts.map(id => notes[id].label)).size, parts.length, key);
    assert.equal(new Set(parts.map(id => notes[id].title)).size, parts.length, key);
    for (const id of parts) {
      const { title, label, stage, lore, image } = notes[id];
      for (const value of [title, label, stage, lore, image]) {
        assert.ok(value.trim() && value === value.trim(), key + ' ' + id);
      }
    }
    if (key === navisId) continue;
    assert.equal(finds?.length, parts.length, key);
    for (const { x, y } of finds!) assert.ok(x > 0 && x < 1 && y > 0 && y < 1, key);
  }
});

type Image = { filename: string; kind: string; full: string };

test('each detail points to an intact artwork in the corresponding story gallery', local, () => {
  for (const { key, story } of sites) {
    const scene = JSON.parse(readFileSync(root + '/references/' + key + '.json', 'utf8'));
    assert.equal(scene.key, key);
    assert.equal(scene.story, story, key);
    assert.equal(scene.revision, previews.revision, key);
    const { parts, notes } = modelDetails(key)!;
    for (const id of parts) {
      const name = notes[id].image;
      // This illustration is a separate, pinned asset revealed only by the lantern.
      if (key === navisId && id === 'lantern') {
        assert.equal(name, '27_i31.png');
        continue;
      }
      const matches = (scene.images as Image[]).filter(i => i.filename === name);
      assert.equal(matches.length, 1, key + ' ' + name);
      const [{ full, kind }] = matches;
      assert.notEqual(kind, 'Miniature', key);
      assert.match(full, /^art\/[^/]+\.webp\?v=[0-9a-f]{20}$/);
      const [file, hash] = full.split('?v=');
      const data = readFileSync(root + '/references/' + file);
      assert.equal(createHash('sha256').update(data).digest('hex').slice(0, 20), hash, file);
    }
  }
});

test('all added details are visible and independently pickable in the initial orbit', local, () => {
  for (const { key } of sites) {
    if (key === navisId) continue;
    const { parts, finds } = modelDetails(key)!;
    const bytes = new Uint8Array(readFileSync(root + '/models3d-v16/' + key + '.bin'));
    const mesh = createLandmarkPick(unpackModel(bytes.buffer), finds!);
    const pins = mesh.project(homeOrbit);
    assert.deepEqual(Object.keys(pins), parts, key);
    for (const id of parts) assert.equal(mesh.hit(homeOrbit, pins[id]!, .1), id, key);
  }
});
