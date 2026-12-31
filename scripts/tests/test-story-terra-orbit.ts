import assert from 'node:assert/strict';
import test from 'node:test';
import { homeOrbit, magnify, modelLens, rotate, unpackModel } from '../../lib/story/terraOrbit';

test('Terra orbit allows a full turn, clamps tilt and anchors close-ups to the selected detail', () => {
  const rear = rotate(homeOrbit, Math.PI, 0);
  assert.equal(rotate(rear, Math.PI, 0).yaw, 0);
  assert.equal(rotate(rear, 0, 4).pitch, Math.PI / 2);
  assert.ok(rotate(rear, 0, -4).pitch >= 0);
  const detail = { x: .64, y: -.4 };
  const near = magnify(rear, 10, detail);
  assert.equal(near.zoom, 8);
  assert.ok(Math.abs(near.x + near.zoom * detail.x - detail.x) < .0001);
  assert.ok(Math.abs(near.y + near.zoom * detail.y - detail.y) < .0001);
  const pan = magnify(near, 1, homeOrbit, { x: 100, y: -100 });
  assert.equal(pan.x, 7);
  assert.equal(pan.y, -7);
  assert.deepEqual(magnify(pan, .1), rear);
});

test('Terra TSM1 faces retain vertex order, material, signed coordinates and the camera fit sphere', () => {
  const bytes = new ArrayBuffer(32);
  new Uint8Array(bytes).set([84, 83, 77, 49, 1, 0, 0, 0]);
  const data = new DataView(bytes);
  [-512, 0, 0, 512, 0, 0, 0, 1024, 0].forEach((v, i) => data.setInt16(8 + 2 * i, v, true));
  new Uint8Array(bytes, 26).set([255, 0, 0, 255]);
  const { vertices, center, radius } = unpackModel(bytes);
  // This triangle's tight sphere is centred at (0, .75, 0) with r = 1.25.
  assert.ok(radius >= 1.25 && radius < 1.26);
  for (let i = 0; i < vertices.length; i += 10) {
    const distance = Math.hypot(...center.map((value, dim) => vertices[i + dim] - value));
    assert.ok(distance <= radius + 1e-6);
  }
  assert.deepEqual([...vertices.subarray(0, 10)], [-1, 0, 0, 0, 0, 1, 1, 0, 0, 1]);
  assert.equal(vertices.length, 30);
  assert.throws(() => unpackModel(bytes.slice(0, 31)));
  data.setUint8(3, 50);
  assert.throws(() => unpackModel(bytes));
});


test('the local lens uses the space between the controls, country and reference art', () => {
  for (const [width, height, previous] of [[320, 390, 196], [390, 660, 312], [568, 178, 166],
    [720, 370, 258], [886, 423, 266], [1360, 690, 512], [1920, 918, 604]]) {
    const { x, y, radius } = modelLens({ width, height }, width >= 886);
    assert.ok(radius * 2 > previous, 'enlarged at ' + width);
    assert.ok(Math.abs(x) + radius < width / 2);
    assert.ok(Math.abs(y) + radius < height / 2);
  }
});

test('surface motion and chimney anchors never alter the solid geometry or its camera fit', () => {
  const bytes = new ArrayBuffer(44), data = new DataView(bytes);
  new Uint8Array(bytes).set([84, 83, 77, 49, 1, 0, 0, 0]);
  [-512, 0, 0, 512, 0, 0, 0, 1024, 0].forEach((v, i) => data.setInt16(8 + 2 * i, v, true));
  const still = unpackModel(bytes.slice(0, 32));
  assert.equal(still.fps, 0);
  for (const [tag, fps] of [[1, 12], [2, 8], [3, 8], [4, 5], [6, 8], [7, 5], [8, 12], [9, 12]]) {
    data.setUint8(30, tag);
    data.setUint8(31, 72);
    const surface = unpackModel(bytes.slice(0, 32));
    assert.equal(surface.fps, fps);
    assert.deepEqual([...surface.motion], [tag, 72, tag, 72, tag, 72]);
  }
  [-256, 0, 15360, 256, 3584].forEach((v, i) => data.setInt16(32 + 2 * i, v, true));
  data.setUint8(42, 64);
  data.setUint8(43, 1);
  const steam = unpackModel(bytes);
  assert.equal(steam.fps, 12);
  assert.deepEqual(steam.stacks, [{ x: -.5, y: 0, z: 30, radius: .5, rise: 7, phase: .25, steam: true }]);
  assert.deepEqual(steam.vertices, still.vertices);
  assert.deepEqual(steam.center, still.center);
  assert.equal(steam.radius, still.radius);
  assert.throws(() => unpackModel(bytes.slice(0, 43)));
  data.setUint8(30, 10);
  assert.throws(() => unpackModel(bytes));
});

test('cloth shares phase and corner weights across triangle seams without moving its pinned edge', () => {
  const bytes = new ArrayBuffer(56), data = new DataView(bytes);
  new Uint8Array(bytes).set([84, 83, 77, 49, 2, 0, 0, 0]);
  [0, 0, 0, 512, 0, 0, 512, 0, 512].forEach((v, i) => data.setInt16(8 + 2 * i, v, true));
  [512, 0, 512, 0, 0, 512, 0, 0, 0].forEach((v, i) => data.setInt16(32 + 2 * i, v, true));
  const still = unpackModel(bytes);
  data.setUint8(30, 5);
  data.setUint8(31, 0b10_11_10_00);
  data.setUint8(54, 5);
  data.setUint8(55, 0b10_00_00_11);
  const cloth = unpackModel(bytes);
  assert.equal(cloth.effects, 'cloth');
  assert.equal(cloth.fps, 8);
  assert.deepEqual([...cloth.motion], [5, 128, 5, 130, 5, 131, 5, 131, 5, 128, 5, 128]);
  assert.deepEqual(cloth.vertices, still.vertices);
  assert.deepEqual(cloth.center, still.center);
  assert.equal(cloth.radius, still.radius);
});

test('moving lights preserve their original phase and reject invalid material combinations', () => {
  const bytes = new ArrayBuffer(68), data = new DataView(bytes);
  new Uint8Array(bytes).set([84, 83, 77, 49, 1, 0, 0, 0]);
  data.setInt16(14, 512, true);
  data.setInt16(22, 512, true);
  data.setUint32(32, 0x52494731);
  data.setFloat32(36, .6, true);
  data.setFloat32(64, 1, true);
  data.setUint8(31, 172);
  for (const [tag, light] of [[3, 'flicker'], [4, 'glow'], [6, 'ribbon'], [7, 'glint']] as const) {
    data.setUint8(30, 16 + tag);
    const mesh = unpackModel(bytes);
    assert.ok(mesh.part);
    assert.deepEqual(mesh.effects.split(' '), ['rigid', light]);
    assert.deepEqual([...mesh.motion], [16 + tag, 172, 16 + tag, 172, 16 + tag, 172]);
    assert.throws(() => unpackModel(bytes.slice(0, 32)));
  }
  for (const tag of [16, 17, 18, 21, 24, 255]) {
    data.setUint8(30, tag);
    assert.throws(() => unpackModel(bytes));
  }
});
