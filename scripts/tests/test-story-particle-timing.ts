import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, compact, envelope } from '../audits/story-particle-timing';
import timings from '../../lib/story/storyParticleTiming.json';

type Emitter = Parameters<typeof envelope>[0]['systems'][number];
const burst: Emitter = {
  duration: 7, delay: .125, loop: false, lifetime: [.1, .6],
  emits: true, rate: [0, 0], bursts: [[.25, 2], [.5, 1], [1, 0]],
};

test('a late burst extends the envelope without waiting out an idle cycle', () => {
  assert.deepEqual(envelope({ duration: 7, systems: [burst] }),
    { duration: 1.225, delay: .375, lifetime: .6, loop: false });
});

test('overlapping emitters preserve the earliest start and the last living particle', () => {
  const steady: Emitter = { ...burst, rate: [0, 8], bursts: [], delay: 0, duration: 1, loop: true };
  const late: Emitter = { ...burst, delay: 1, lifetime: [.1, .2] };
  const disabled: Emitter = { ...burst, emits: false, delay: 20 };
  assert.deepEqual(envelope({ duration: null, systems: [late, steady, disabled] }),
    { duration: 1.7, lifetime: .6, loop: true });
});

test('sample bounds support reversed ranges without saving the curve', () => {
  assert.deepEqual(bounds({ mode: 'range', min: 3, max: 1 }), [1, 3]);
  assert.deepEqual(bounds({ mode: 'curve', curve: [{ v: 1 }, { v: 4 }, { v: 0 }] }), [0, 4]);
  assert.deepEqual(bounds({ mode: 'rangeCurve', min: [{ v: 2 }], max: [{ v: 6 }, { v: 1 }] }), [1, 6]);
  assert.throws(() => bounds({ mode: 'const', v: NaN }));
});

test('no active emitters use a positive descriptor duration only where available', () => {
  assert.equal(envelope({ duration: null, systems: [] }), undefined);
  assert.deepEqual(envelope({ duration: 1.25, systems: [{ ...burst, bursts: [] }] }),
    { duration: 1.25, loop: false });
});

test('matching background and foreground names keep their own timings', () => {
  const blank = { status: 200, systems: [], resource: 'sample' };
  const result = compact({
    eb_sand: { ...blank, dir: 'background', duration: 2 },
    e_sand: { ...blank, dir: 'fx', duration: 1 },
    eb_signalInterference: { ...blank, dir: 'background', duration: 3 },
  });
  assert.deepEqual(result, {
    'ambient/sand': { duration: 2, loop: false },
    'impact/sand': { duration: 1, loop: false },
    signalinterference: { duration: 3, loop: false },
  });
});

test('the shipped inventory contains only normalized timing observations', () => {
  assert.equal(Object.keys(timings).length, 233);
  for (const [key, value] of Object.entries(timings)) {
    assert.match(key, /^(?:(?:impact|ambient)\/)?[a-z0-9_]+$/);
    assert.deepEqual(Object.keys(value).filter(k => !['duration', 'delay', 'loop', 'lifetime'].includes(k)), []);
    assert.equal(typeof value.loop, 'boolean');
    assert(Number.isFinite(value.duration) && value.duration > 0, key);
    if ('delay' in value) assert(value.delay > 0 && value.delay < value.duration, key);
    if ('lifetime' in value) assert(value.lifetime > 0 && value.lifetime <= value.duration, key);
  }
  assert.deepEqual(timings.sheepshow, { duration: 2.02, loop: false, lifetime: 2 });
  assert.deepEqual(timings.spark_01_mid, { duration: 1, loop: false, lifetime: 1 });
  assert.deepEqual(timings.rain, { duration: 2, loop: true, lifetime: 1 });
});
