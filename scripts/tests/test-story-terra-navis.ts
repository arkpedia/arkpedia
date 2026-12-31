import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNavis } from '../../lib/story/terraNavis';
import { homeOrbit, magnify, rotate, unpackModel } from '../../lib/story/terraOrbit';
import { TERRA_REVIEW_ROOT } from '../../lib/story/terraReview';

const local = { skip: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1' };
function loadNavis() {
  const path = 'public' + TERRA_REVIEW_ROOT + '/models3d-v16/stultifera-navis.bin';
  return createNavis(unpackModel(new Uint8Array(readFileSync(path)).buffer));
}

test('Navis picks the visible tower, lantern, hull and both glass domes without marker tolerance', local, () => {
  const model = loadNavis();
  const at = (x: number, y: number) => model.hit(homeOrbit, { x, y }, 0);
  assert.equal(at(-.59, -.2), 'eye');
  assert.equal(at(-.64, -.04), 'lantern');
  assert.equal(at(.16, .22), 'ship');
  assert.equal(at(-.43, .2), 'glass');
  assert.equal(at(.55, .02), 'glass');
  assert.equal(at(-.9, .25), undefined);
  assert.equal(at(.4, .8), undefined);
  assert.equal(model.hit(homeOrbit, { x: -1.01, y: 0 }, 1), undefined);
});

test('Navis projected anchors stay on visible geometry through a turn, tilt and anchored zoom', local, () => {
  const model = loadNavis();
  const home = model.project(homeOrbit);
  assert.deepEqual(Object.keys(home).sort(), ['eye', 'glass', 'lantern', 'ship']);
  for (const [part, point] of Object.entries(home)) {
    const close = magnify(homeOrbit, 6, point);
    assert.equal(model.hit(close, point, 0), part);
    assert.deepEqual(Object.keys(model.project(close)), [part]);
  }
  for (let step = 0; step < 16; step++) {
    for (const tilt of [-1, 0, 1]) {
      const view = rotate(homeOrbit, step * Math.PI / 8, tilt);
      const pins = model.project(view);
      assert.ok(pins.ship);
      for (const [part, point] of Object.entries(pins)) {
        // A tiny offset exercises the actual surface outside the marker.
        assert.equal(model.hit(view, { x: point.x + .000001, y: point.y }, 0), part);
      }
    }
  }
  const rear = rotate(homeOrbit, Math.PI, 0);
  assert.equal(model.project(rear).lantern, undefined);
  assert.equal(model.hit(rear, { x: .638, y: .185 }, .03), 'eye');
});

test('Navis clicks on the aft dome keep its pin there while hover leaves selection alone', local, () => {
  const model = loadNavis();
  const bow = model.project(homeOrbit).glass!;
  const aft = { x: .55, y: .02 };
  assert.ok(bow.x < 0);
  assert.equal(model.hit(homeOrbit, aft, .04), 'glass');
  assert.deepEqual(model.project(homeOrbit).glass, bow);
  assert.equal(model.hit(homeOrbit, aft, .04, true), 'glass');
  assert.ok(model.project(homeOrbit).glass!.x > .5);
  assert.ok(model.project(rotate(homeOrbit, Math.PI, 0)).glass!.x < -.5);
  assert.equal(model.hit(homeOrbit, bow, .04, true), 'glass');
  assert.deepEqual(model.project(homeOrbit).glass, bow);
});
