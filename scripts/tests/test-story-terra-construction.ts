import assert from 'node:assert/strict';
import test from 'node:test';
import { TERRA_SITES } from '../../lib/story/terraAtlas';
import { localGrid } from '../../lib/story/terraPreviews.json';
import { constructionFrame, constructionHeight, constructionLift, constructionOrbit, constructionProgress, constructionStep, constructionTiming, returnDuration } from '../../lib/story/terraConstruction';

test('a zoom reversal retraces the same clock with bounded steps after a hitch', () => {
  let time = 0;
  for (let i = 0; i < 24; i++) time = constructionStep(time, true, 21);
  assert.ok(Math.abs(time - .5) < 1e-10);
  assert.ok(constructionStep(time, false, 1000) > .4);
  for (let i = 0; i < 25; i++) time = constructionStep(time, false, 21);
  assert.equal(time, 0);
  assert.equal(constructionStep(.99, true, 20), 1);
});

test('site delays, scan durations and reverse starts vary independently and stay stable on a pan', () => {
  const ids = localGrid.keys;
  const sites = ids.map(constructionTiming);
  assert.deepEqual([...ids].reverse().map(constructionTiming).reverse(), sites);
  const starts = sites.map(t => t.delay);
  const spans = sites.map(t => t.span);
  const ends = sites.map(t => t.delay + t.span);
  for (const values of [starts, spans, ends]) {
    assert.ok(new Set(values).size >= ids.length * .95);
    assert.ok(Math.max(...values) - Math.min(...values) > 150);
  }
  assert.ok(Math.max(...starts) - Math.min(...starts) > 230);
  // Both early and late arrivals should include fast and slow scans.
  for (const group of [sites.filter(t => t.delay < 80), sites.filter(t => t.delay > 180)]) {
    assert.ok(group.some(t => t.span < 600) && group.some(t => t.span > 696));
  }
  for (const site of sites) {
    assert.ok(site.delay >= 0 && site.delay <= 252);
    assert.ok(site.span >= 540 && site.span <= 756);
    assert.equal(constructionProgress(0, site), 0);
    assert.equal(constructionProgress(1, site), 1);
    const at = (offset: number) => constructionProgress((site.delay + offset) / 1008, site);
    assert.equal(at(-1), 0);
    assert.ok(Math.abs(at(site.span / 2) - .5) < 1e-10);
    assert.equal(at(site.span + 1), 1);
  }
});

test('reversing before a delayed start never flashes that site, and crossing either endpoint retraces it', () => {
  const sites = localGrid.keys.map(constructionTiming).sort((a, b) => a.delay - b.delay);
  const early = sites[0], late = sites.at(-1)!;
  let time = 0;
  for (let i = 0; i < 3; i++) time = constructionStep(time, true, 40);
  assert.ok(constructionProgress(time, early) > 0);
  assert.equal(constructionProgress(time, late), 0);
  time = constructionStep(time, false, 60);
  assert.equal(constructionProgress(time, late), 0);
  const frames = Array.from({ length: 20 }, () => {
    const values = sites.map(t => constructionProgress(time, t));
    time = constructionStep(time, true, 45);
    return values;
  });
  assert.ok(frames.at(-1)!.some(v => v === 1) && frames.at(-1)!.some(v => v < 1));
  for (const values of frames.reverse()) {
    time = constructionStep(time, false, 45);
    sites.forEach((site, i) => assert.ok(Math.abs(constructionProgress(time, site) - values[i]) < 1e-10));
  }
});

test('the scanner follows the painted height, preserves holes and reverses through identical wire and colour', () => {
  const size = 64;
  const src = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number) => (y * size + x) * 4;
  for (let y = 12; y <= 52; y++) for (let x = 4; x <= 59; x++) {
    if (x !== 20) src.set([180, 60, 10, 255], at(x, y));
  }
  const paint = constructionFrame(src, size);
  const result = new Uint8ClampedArray(src.length);
  paint(result, .5);
  const halfway = result.slice();
  const pixel = (x: number, y: number) => Array.from(result.slice(at(x, y), at(x, y) + 4));
  assert.deepEqual(pixel(32, 12), [0, 0, 0, 0]);
  assert.deepEqual(pixel(20, 26), [0, 0, 0, 0]);
  assert.ok(pixel(32, 26)[2] > pixel(32, 26)[0]);
  assert.ok(pixel(19, 26)[1] > pixel(32, 26)[1]);
  assert.ok(pixel(32, 34)[1] > 200);
  assert.deepEqual(pixel(32, 48), [180, 60, 10, 255]);
  paint(result, 1);
  assert.deepEqual(result, src);
  paint(result, .5);
  assert.deepEqual(result, halfway);
  paint(result, 0);
  assert.ok(!result.some(Boolean));
});

test('story sweeps use individual scan durations and reverse in place before reaching either end', () => {
  for (const id of ['highbury', 'wanderer-hamlet', 'pinus-sylvestris', 'qualifiers-bar']) {
    const { span } = constructionTiming(id);
    let phase = 1;
    for (let i = 0; i < 10; i++) phase = constructionStep(phase, false, span / 20, span);
    assert.ok(Math.abs(phase - .5) < 1e-10);
    phase = constructionStep(phase, true, 42, span);
    assert.ok(Math.abs(phase - .5 - 42 / span) < 1e-10);
    assert.ok(Math.abs(constructionStep(phase, false, 42, span) - .5) < 1e-10);
  }
});

test('only the 74 local miniatures belong to the construction sheet', () => {
  const miniatures = TERRA_SITES.filter(site => site.localOnly).map(site => site.key);
  assert.equal(miniatures.length, 74);
  assert.deepEqual([...localGrid.keys].sort(), miniatures.sort());
  assert.ok(!miniatures.includes('victoria'));
  assert.ok(miniatures.includes('highbury'));
});

test('the cursor samples the current build on attach and reversal and follows the brightest row', () => {
  const clock = constructionLift('highbury');
  const observed: number[] = [];
  const draw = (p: number) => { observed.push(p); };
  const leave = clock.observe(draw);
  clock.update(.32);
  clock.update(.65);
  leave();
  clock.update(.41);
  const returned = clock.observe(draw);
  clock.update(1);
  returned();
  assert.deepEqual(observed, [0, .32, .65, .41, 1]);
  const width = 64;
  const source = new Uint8ClampedArray(width * width * 4);
  for (let i = 3; i < source.length; i += 4) source[i] = 255;
  const drawFrame = constructionFrame(source, width);
  const result = new Uint8ClampedArray(source.length);
  for (const phase of [.27, .36, .51, .68, .82]) {
    drawFrame(result, phase);
    const row = Math.round((1 - constructionHeight(phase)) * (width - 1));
    assert.ok(result[(row * width + 14) * 4 + 1] > 195, 'bright scan at phase ' + phase);
  }
  assert.equal(constructionHeight(0), 0);
  assert.equal(constructionHeight(1), 1);
});

test('the one orbit descends smoothly and transfers its spin into the ground without a jump', () => {
  assert.equal(returnDuration, 400);
  for (const span of [540, 756]) {
    let last = constructionOrbit(1, 0, span);
    assert.deepEqual(last, { height: 1, turn: 144, glow: 1 });
    const speed = (last.turn - constructionOrbit(.9999, 0, span).turn) / (.0001 * span);
    assert.ok(Math.abs((constructionOrbit(1, .0001, span).turn - last.turn) / (.0001 * returnDuration) - speed) < .001);
    for (let step = 1; step <= 100; step++) {
      const now = constructionOrbit(1, step / 100, span);
      assert.ok(now.height < last.height && last.height - now.height < .016);
      assert.ok(now.turn > last.turn && now.turn - last.turn < 1.1);
      if (step === 100) assert.ok(now.turn - last.turn < .01);
      last = now;
    }
    assert.deepEqual(last, { height: 0, turn: 180, glow: 0 });
  }
});
