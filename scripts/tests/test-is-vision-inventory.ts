import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { collectHits } from '../../lib/is-planner/inventory';
import { inventoryReferences, partReferences } from '../../lib/is-planner/visionInventoryReferences';
import { reconcileView } from '../../lib/is-planner/ownedView';
import { readDrawer, readInventory, readMapCollectibles, readMapEquipment } from '../../lib/is-planner/visionInventory';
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
  const raw = Buffer.from([...inventoryReferences, ...partReferences].find(([ids]) => ids.includes(id))![2], 'base64');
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

test('expanded PC drawer includes both upper books and the dark drone below', async t => {
  const ids = ['rogue_6_relic_assign_7', 'rogue_6_relic_book_1', 'rogue_6_relic_legacy_129'];
  const files = ids.map(id => join(process.env.IS7_ITEM_ICONS ?? 'public/is7-demo', id + '.webp'));
  if (!process.env.IS7_ITEM_ICONS && !files.every(file => existsSync(file))) return t.skip('Needs IS7 WebP assets');
  const f = blank();
  f.data.fill(19);
  for (let y = 500; y <= 520; y++) for (let x = 117; x < 124; x++) pixel(f, x, y, 255);
  for (const [j, [x, y]] of [[389, 324], [653, 324], [125, 409]].entries()) {
    const rgba = await sharp(files[j]).resize(56, 56, { fit: 'contain', background: '#131313' })
      .flatten({ background: '#131313' }).ensureAlpha().raw().toBuffer();
    for (let v = 0; v < 56; v++) f.data.set(rgba.subarray(v * 224, (v + 1) * 224), 4 * ((v + y - 28) * f.width + x - 28));
    for (let u = x + 42; u < x + 103; u++) f.data.set([70, 205, 142], 4 * ((y - 24) * f.width + u));
  }
  const read = readDrawer(f);
  assert.deepEqual(read.filter(hit => !hit.similar).map(hit => hit.id).sort(), ids.sort(), JSON.stringify(read));
  const hud = blank();
  hud.data.fill(22);
  const rgba = await sharp(files[2]).resize(40, 40, { fit: 'contain', background: '#00000000' }).ensureAlpha().raw().toBuffer();
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const r = Math.hypot(y - 19.5, x - 19.5), bg = r > 16.5 && r < 19 ? 46 : 20;
    const i = 4 * (y * 40 + x), a = rgba[i + 3] / 255;
    for (let c = 0; c < 3; c++) hud.data[4 * ((490 + y) * 960 + 155 + x) + c] = a * rgba[i + c] + bg * (1 - a);
  }
  assert.equal(readMapCollectibles(hud)[0]?.id, 'rogue_6_relic_legacy_129');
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

test('a dense six-slot footer keeps separate collectibles even when their edges touch', () => {
  const frame = blank();
  const ids = inventoryReferences.filter(([, maximum]) => !maximum).slice(0, 6).map(([ids]) => ids[0]);
  for (const [i, id] of ids.entries()) stamp(frame, id, 152 + 42 * i, 487, 4);
  assert.deepEqual(readMapCollectibles(frame).map(hit => hit.id).sort(), ids.sort());
});

test('two single-use cards count separately only on the owned Receptacle screen', () => {
  const frame = blank();
  const id = 'rogue_6_scrap_M_02';
  stamp(frame, id, 259, 115, 5);
  stamp(frame, id, 550, 115, 5);
  assert.deepEqual(readDrawer(frame), []);
  for (let y = 505; y < 526; y++) for (let x = 521; x < 535; x++) pixel(frame, x, y, 255);
  for (let y = 60; y < 70; y++) for (let x = 805; x < 825; x++) {
    frame.data.set([15, 180, 240, 255], 4 * (y * frame.width + x));
  }
  assert.deepEqual(readDrawer(frame), [{ kind: 'movement', id, copies: 2, charges: 2 }]);
});

test('Air Cushion sums lit stars across Receptacle cards and rejects an obscured arc', () => {
  const frame = blank();
  const id = 'rogue_6_scrap_M_05';
  for (let y = 505; y < 526; y++) for (let x = 521; x < 535; x++) pixel(frame, x, y, 255);
  for (let y = 60; y < 70; y++) for (let x = 805; x < 825; x++) {
    frame.data.set([15, 180, 240, 255], 4 * (y * frame.width + x));
  }
  function star(cx: number, cy: number, lit: boolean) {
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const colour = !i || !j ? lit ? [255, 245, 240] : [30, 20, 24] : [170, 90, 112];
      frame.data.set(colour, ((cy + j) * frame.width + cx + i) * 4);
    }
  }
  for (const y of [143, 252]) {
    stamp(frame, id, 259, y - 30, 5);
    star(312, y - 33, true);
    star(319, y - 28, true);
  }
  assert.deepEqual(readDrawer(frame), [{ kind: 'movement', id, copies: 2, charges: 4 }]);
  star(319, 224, false);
  assert.equal(readDrawer(frame)[0]?.charges, 3);
  for (let y = 220; y < 229; y++) for (let x = 315; x <= 323; x++) pixel(frame, x, y, 32);
  assert.equal(readDrawer(frame)[0]?.charges, undefined);
});

test('scrolled Receptacle finds duplicate materials and a clipped list cannot lower their quantity', () => {
  const frame = blank();
  const id = 'rogue_6_scrap_G_08';
  assert.equal(partReferences.length, 18);
  for (let y = 505; y < 526; y++) for (let x = 521; x < 535; x++) pixel(frame, x, y, 255);
  for (let y = 60; y < 70; y++) for (let x = 805; x < 825; x++) {
    frame.data.set([15, 180, 240, 255], 4 * (y * frame.width + x));
  }
  for (const cx of [399, 690]) {
    stamp(frame, id, cx - 30, 113, 5);
    for (let y = 104; y <= 112; y++) for (let x = cx - 41; x <= cx - 25; x++) pixel(frame, x, y, 255);
  }
  const hits = reconcileView(frame, 'movement', readDrawer(frame), ['other']);
  assert.deepEqual(hits, [{ id, kind: 'movement', material: true, copies: 2, partial: true, ownedView: true }]);
  assert.equal(collectHits(hits, [{ ...hits[0], copies: 1 }])[0].copies, 2);
  assert.equal(collectHits(hits, [{ ...hits[0], partial: false, copies: 1 }])[0].copies, 1);
});

test('the visible strip can retire an old collectible only when the footer total agrees', () => {
  const frame = blank();
  const hit = { kind: 'collectible' as const, id: 'current' };
  const previous = ['old', 'current'];
  assert.deepEqual(reconcileView(frame, 'collectible', [hit], previous), [{ ...hit, ownedView: true }]);
  for (let y = 500; y <= 511; y++) {
    pixel(frame, 122, y, 250);
    pixel(frame, 123, y, 250);
  }
  pixel(frame, 120, 502, 250);
  pixel(frame, 121, 501, 250);
  assert.deepEqual(reconcileView(frame, 'collectible', [hit], previous).filter(h => h.removed).map(h => h.id), ['old']);
  assert.deepEqual(reconcileView(frame, 'collectible', [], previous), []);
  assert.equal(reconcileView(frame, 'collectible', [{ ...hit, variants: previous }], previous).length, 1);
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
