import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmarkPick } from '../../lib/story/terraLandmarkPick';
import { homeOrbit, magnify, rotate, unpackModel } from '../../lib/story/terraOrbit';
import { TERRA_REVIEW_ROOT } from '../../lib/story/terraReview';

function find(x: number, y: number) {
  return { label: '', image: '', title: '', lore: '', stage: '', x, y };
}

// Rectangles face the initial camera. An optional rear panel is hidden
// at home but faces the camera after a half turn at low elevation.
function panel(rear: boolean) {
  const vertices: number[] = [], tags: number[] = [];
  function add(left: number, right: number, depth: number, tag: number) {
    for (const [x, y] of [[left, -.5], [left, .5], [right, -.5], [right, -.5], [left, .5], [right, .5]]) {
      vertices.push(x, .6 * y + .8 * depth, -.8 * y + .6 * depth, 0, 0, 1, 1, 1, 1, 0);
      tags.push(tag, 0);
    }
  }
  add(-.5, 0, .15, 0);
  add(0, .5, .15, 2);
  if (rear) add(-.6, .6, -.15, 0);
  return { center: [0, 0, 0], radius: 1, vertices: new Float32Array(vertices),
    motion: new Uint8Array(tags), stacks: [], effects: '', fps: 0 };
}

test('landmark picks require a local surface, excluding water, empty space and off-lens positions', () => {
  const model = createLandmarkPick(panel(false), [find(.48, .5), find(.9, .5)]);
  assert.deepEqual(Object.keys(model.project(homeOrbit)), ['0']);
  const at = (x: number, y = 0) => model.hit(homeOrbit, { x, y }, 0);
  assert.equal(at(-.12), '0');
  assert.equal(at(.015), undefined);
  assert.equal(at(-.44), undefined);
  assert.equal(at(.7), undefined);
  assert.equal(model.hit(homeOrbit, { x: -1.01, y: 0 }, 2), undefined);
  const pool = createLandmarkPick(panel(false), [find(.52, .5)]);
  assert.equal(pool.hit(homeOrbit, { x: .1, y: 0 }, 0), '0');
  assert.equal(pool.hit(homeOrbit, { x: -.01, y: 0 }, 0), undefined);
});

test('the nearest surface hides a landmark anchor after rotation and restores it on reset', () => {
  const model = createLandmarkPick(panel(true), [find(.4, .5)]);
  const rear = rotate(homeOrbit, Math.PI, -1);
  assert.deepEqual(model.project(rear), {});
  assert.equal(model.hit(rear, { x: .2, y: -.09 }, .03), undefined);
  const anchor = model.project(homeOrbit)[0]!;
  assert.ok(Math.hypot(anchor.x + .2, anchor.y) < .0001);
  assert.equal(model.hit(magnify(homeOrbit, 5, anchor), anchor, 0), '0');
});

test('home picks on the Lungmen helipad, tower and boat survive zoom, rotation and reset',
  { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' }, () => {
    const bytes = new Uint8Array(readFileSync('public' + TERRA_REVIEW_ROOT + '/models3d-v16/lungmen.bin'));
    const model = createLandmarkPick(unpackModel(bytes.buffer), [find(.35, .51), find(.5, .24), find(.48, .84)]);
    const pins = model.project(homeOrbit);
    assert.equal(Object.keys(pins).length, 3);
    for (const [key, p] of Object.entries(pins)) {
      assert.ok(p);
      assert.equal(model.hit(magnify(homeOrbit, 4, p), p, 0), key);
    }
    for (let i = 1; i < 12; i++) {
      const view = rotate(homeOrbit, i * Math.PI / 6, .2);
      for (const [key, point] of Object.entries(model.project(view))) {
        assert.ok(point);
        assert.equal(model.hit(view, point, .15), key);
      }
    }
    assert.deepEqual(model.project(homeOrbit), pins);
  });
