import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TERRA_REVIEW_ROOT } from '../../lib/story/terraReview';
import { TERRA_SITES } from '../../lib/story/terraAtlas';
import { requiresMapBacking, unpackMapMotion } from '../../lib/story/terraMotion';
import { homeOrbit, unpackModel } from '../../lib/story/terraOrbit';
import type { Point } from '../../lib/story/terraLayout';
import { createNavis } from '../../lib/story/terraNavis';
import { createLandmarkPick } from '../../lib/story/terraLandmarkPick';
import { modelDetails } from '../../components/story/terraModelDetails';
import { movingPart } from '../../lib/story/terraKinematics';
import preview from '../../lib/story/terraPreviews.json';

test('map-motion crops preserve the atlas projection and reject stale or oversized payloads', () => {
  const bytes = new ArrayBuffer(52);
  const view = new DataView(bytes);
  view.setUint32(0, 0x544d4131);
  [256, 6656, 28, 24, 30, 32].forEach((n, i) => view.setInt16(4 + i * 2, n, true));
  view.setUint32(16, 32, true);
  const { projection: [x, y, sx, sy], left, top, width, height } = unpackMapMotion(bytes, 96);
  const u = -7.1, v = 2, z = 17;
  assert.ok(Math.abs(left + width * (1 + x + sx * u) / 2 - (48 + .5 + u)) < 1e-5);
  assert.ok(Math.abs(top + height * (1 - y - sy * (z - .75 * v)) / 2 - (48 + 13 + .75 * v - z)) < 1e-5);
  assert.throws(() => unpackMapMotion(bytes.slice(0, 48), 96));
  view.setInt16(12, 400, true);
  assert.throws(() => unpackMapMotion(bytes, 96));
  view.setInt16(12, 30, true);
  view.setUint32(0, 0x54534d31);
  assert.throws(() => unpackMapMotion(bytes, 96));
});

test('every local map crop carries its inspection effects and moving silhouettes get a clean backing',
  { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' }, () => {
    for (const { key, x, y, size, ground } of TERRA_SITES) {
      const read = (folder: string) => new Uint8Array(readFileSync('public' + TERRA_REVIEW_ROOT + '/' + folder + '/' + key + '.bin')).buffer;
      const crop = unpackMapMotion(read('map-motion-v17'), size);
      // The mesh origin is measured relative to the projected centre of the
      // static foundation. TMA1 rounds positions to 1/512 of a unit.
      assert.ok(ground, key);
      const [dx, dy] = crop.projection;
      const u = x - size / 2 + crop.left + crop.width * (dx + 1) / 2;
      const v = y - size / 2 + crop.top + crop.height * (1 - dy) / 2;
      assert.ok(Math.abs(u - ground.x) < .002 && Math.abs(v - (ground.y + 7 - ground.z)) < .002, key);
      const center = ground.cells.reduce(([sx, sy], [cx, cy]) => [sx + cx, sy + cy], [0, 0]);
      assert.ok(Math.abs(u - center[0] / ground.cells.length) < .002, key);
      assert.ok(Math.abs(v - center[1] / ground.cells.length - 7 + ground.z) < .002, key);
      const layer = unpackModel(crop.mesh);
      const lens = unpackModel(read('models3d-v16'));
      assert.deepEqual(layer.effects.split(' ').sort(), lens.effects.split(' ').sort(), key);
      assert.equal(layer.fps, lens.fps, key);
      assert.equal(!!crop.backing, requiresMapBacking(layer.effects), key);
    }
  });

test('the train stays on its track, the flywheel keeps its hub and both leave the inspection pins exposed',
  { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' }, () => {
    for (const [id, part] of [['kjerag', 'train'], ['victoria', 'gear']]) {
      const bytes = readFileSync('public' + TERRA_REVIEW_ROOT + '/models3d-v16/' + id + '.bin');
      const model = unpackModel(new Uint8Array(bytes).buffer);
      assert.ok(model.effects.includes(part));
      const { finds, parts } = modelDetails(id)!;
      const pick = createLandmarkPick(model, finds!);
      const pose = movingPart(model.effects, false)!;
      const start = pick.project(homeOrbit);
      assert.deepEqual(Object.keys(start), parts);
      const { pivot, travel } = preview.kinematics.orbit;
      const [x, y, z] = pivot;
      let min = Infinity, max = -Infinity;
      for (let i = 0; i <= 156; i++) {
        const m = pose(i / 12);
        if (part === 'train') {
          min = Math.min(min, m[12]);
          max = Math.max(max, m[12]);
          assert.ok(Math.abs(m[12] * travel[1] - m[13] * travel[0]) < .00001);
          assert.equal(m[14], 0);
        } else {
          for (let j = 0; j < 3; j++) {
            const p = m[j] * x + m[4 + j] * y + m[8 + j] * z + m[12 + j];
            assert.ok(Math.abs(p - pivot[j]) < .00001, 'Drifting hub');
          }
        }
        const pins = pick.project(homeOrbit, m);
        assert.deepEqual(pins, start, id);
        for (const key of parts) assert.equal(pick.hit(homeOrbit, pins[key]!, 0), key);
      }
      if (part === 'train') assert.ok(Math.abs(min + travel[0]) < .01 && Math.abs(max - travel[0]) < .01);
    }
  });

test('rigid parts stay in their crop and inspection details follow their surfaces for a full cycle',
  { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' }, () => {
    const modes = new Set<string>();
    let actions = 0, movingPicks = 0;
    for (const { key, size } of TERRA_SITES) {
      const bytes = (folder: string) => new Uint8Array(readFileSync('public' + TERRA_REVIEW_ROOT + '/' + folder + '/' + key + '.bin')).buffer;
      const lens = unpackModel(bytes('models3d-v16'));
      if (!lens.part) continue;
      actions++;
      const crop = unpackMapMotion(bytes('map-motion-v17'), size);
      const [u, v, sx, sy] = crop.projection;
      const map = unpackModel(crop.mesh);
      assert.ok(map.part, key);
      assert.equal(map.part.rate, lens.part.rate);
      assert.equal(map.part.amplitude, lens.part.amplitude);
      modes.add(lens.part.amplitude ? 'swing' : Math.hypot(...lens.part.axis) ? 'spin' : 'slide');
      const orbitPose = movingPart(lens.effects, false, lens.part)!;
      const mapPose = movingPart(map.effects, true, map.part)!;
      const { finds, parts } = modelDetails(key)!;
      const picker = finds ? createLandmarkPick(lens, finds) : createNavis(lens);
      const rest: Partial<Record<string, Point>> = picker.project(homeOrbit);
      const moving: number[] = [];
      for (let j = 0; j < map.vertices.length; j += 10) if (map.motion[j / 5] >= 10) moving.push(j);
      assert.ok(moving.length);
      for (let i = 0; i < 72; i++) {
        const t = Math.PI * 2 * i / 72 / lens.part.rate;
        const m = mapPose(t);
        for (const j of moving) {
          const x = map.vertices[j], y = map.vertices[j + 1], z = map.vertices[j + 2];
          const p = (a: number) => x * m[a] + y * m[a + 4] + z * m[a + 8] + m[a + 12];
          assert.ok(Math.abs(u + sx * p(0)) < 1 && Math.abs(v + sy * (p(2) - .75 * p(1))) < 1, key);
        }
        const pins: typeof rest = picker.project(homeOrbit, orbitPose(t));
        assert.deepEqual(Object.keys(pins), parts, key);
        for (const id of parts) {
          const pin = pins[id]!;
          assert.equal(picker.hit(homeOrbit, pin, .02), id, key);
          if (i === 18 && Math.hypot(pin.x - rest[id]!.x, pin.y - rest[id]!.y) > .001) movingPicks++;
        }
      }
    }
    assert.equal(actions, 90);
    assert.equal(modes.size, 3);
    assert.ok(movingPicks > 0);
  });
