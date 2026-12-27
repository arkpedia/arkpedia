import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { inventoryReferences } from '../../lib/is-planner/visionInventoryReferences';
import { readInventory, readMapCollectibles, readMapEquipment } from '../../lib/is-planner/visionInventory';
import { readCharges, readStars } from '../../lib/is-planner/visionInventoryCharges';
import type { Frame } from '../../lib/is-planner/mapCapture';

function blank(width = 960, height = 540): Frame {
  const frame = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  frame.data.fill(32);
  return frame;
}

function pixel(frame: Frame, x: number, y: number, value: number) {
  frame.data.set([value, value, value, 255], (x + frame.width * y) * 4);
}

function stamp(frame: Frame, id: string, x: number, y: number, unit: number) {
  const raw = Buffer.from(inventoryReferences.find(([ids]) => ids.includes(id))![2], 'base64');
  for (let i = 0; i < 144; i++) {
    const rg = raw[2 * i], ba = raw[2 * i + 1], alpha = (ba & 15) / 15;
    const rgb = [rg >> 4, rg & 15, ba >> 4].map(v => v * 17 * alpha + 32 * (1 - alpha));
    for (let j = 0; j < unit; j++) for (let k = 0; k < unit; k++) {
      frame.data.set(rgb, ((y + Math.floor(i / 12) * unit + j) * frame.width + x + i % 12 * unit + k) * 4);
    }
  }
}

test('all movement icons are detected without inventing charges', async () => {
  const frame = blank();
  const ids = inventoryReferences.filter(([, uses]) => uses).map(([ids]) => ids[0]);
  assert.equal(ids.length, 12);
  for (const [i, id] of ids.entries()) {
    const x = 80 + (i % 6) * 130, y = 75 + Math.floor(i / 6) * 120;
    const file = join(process.env.IS7_ITEM_ICONS ?? 'public/is7-demo', id.toLowerCase() + '.webp');
    // The website checkout does not include original artwork. Use the
    // packed references in CI and exercise real WebP files when supplied.
    if (!process.env.IS7_ITEM_ICONS && !existsSync(file)) {
      stamp(frame, id, x, y, 5);
      continue;
    }
    const rgba = await sharp(file)
      .resize(64, 64, { fit: 'contain', background: '#202020' }).flatten({ background: '#202020' })
      .ensureAlpha().raw().toBuffer();
    for (let j = 0; j < 64; j++) frame.data.set(rgba.subarray(j * 256, j * 256 + 256), ((y + j) * frame.width + x) * 4);
  }
  const hits = readInventory(frame, 'movement');
  assert.deepEqual(hits.map(h => h.id).sort(), ids.sort());
  assert.ok(hits.every(hit => hit.charges === undefined));
  assert.deepEqual(readInventory(frame, 'collectible'), []);
});

test('equivalent collectible art needs a choice, and passive reads stay inside the HUD', () => {
  const frame = blank();
  const id = 'rogue_6_relic_legacy_22';
  stamp(frame, id, 210, 100, 5);
  const [hit] = readInventory(frame, 'collectible');
  assert.deepEqual(hit?.variants, [id, id + '_a', id + '_b', id + '_c']);
  assert.deepEqual(readMapCollectibles(frame), []);
  stamp(frame, 'rogue_6_relic_final_3', 220, 486, 4);
  assert.deepEqual(readMapCollectibles(frame).map(h => h.id), ['rogue_6_relic_final_3']);
  assert.equal(readMapEquipment(frame), undefined);
});

test('badge OCR rejects impossible counts and incomplete star arcs', () => {
  const frame = blank(200, 200);
  const two = ['..###..', '.#####.', '##..###', '##...##', '....###', '...###.', '..###..', '.###...', '###....', '#######', '#######'];
  two.forEach((row, j) => [...row].forEach((ink, i) => {
    if (ink === '#') pixel(frame, 103 + i, 101 + j, 255);
  }));
  assert.equal(readCharges(frame, 80, 80, 64, 3), 2);
  assert.equal(readCharges(frame, 80, 80, 64, 1), undefined);
  assert.equal(readStars(frame, 80, 80, 1), undefined);
  for (const [x, y] of [[99, 50], [106, 55], [111, 63]]) {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      pixel(frame, x + i, y + j, !i || !j ? 255 : 95);
    }
  }
  assert.equal(readStars(frame, 80, 80, 1), 3);
});

test('unrelated uniform frames, malformed frames and oversized input are ignored', () => {
  const frame = blank();
  for (const value of [0, 100, 255]) {
    frame.data.fill(value);
    assert.deepEqual(readInventory(frame), []);
    assert.equal(readMapEquipment(frame), undefined);
  }
  assert.deepEqual(readInventory({ ...frame, width: 1800 }), []);
  assert.deepEqual(readInventory(blank(1600, 900)), []);
});
