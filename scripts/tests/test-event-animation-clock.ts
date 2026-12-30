import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnimationClock } from '../../lib/events/animationClock';

test('a hidden stage cancels every frame and resumes its own remaining reaction and roaming times', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  Object.assign(globalThis, {
    window: { setTimeout, clearTimeout },
    requestAnimationFrame: (draw: FrameRequestCallback) => { frames.set(++id, draw); return id; },
    cancelAnimationFrame: (key: number) => frames.delete(key),
  });
  t.after(() => {
    for (const key of ['window', 'requestAnimationFrame', 'cancelAnimationFrame']) Reflect.deleteProperty(globalThis, key);
  });
  const scene = createAnimationClock();
  const drawn: string[] = [];
  const stopRoom = scene.onFrame(() => drawn.push('room'));
  const stopChibi = scene.onFrame(() => drawn.push('chibi'));
  const stopWalk = scene.repeat(() => drawn.push('walk'), 4000);
  scene.setTimeout(() => drawn.push('reaction'), 1500);
  assert.equal(frames.size, 0);
  scene.setRunning(true);
  scene.setRunning(true);
  assert.equal(frames.size, 1, 'one frame drives the room and all chibi textures');
  const [key, frame] = [...frames][0];
  frames.delete(key);
  frame(100);
  assert.deepEqual(drawn, ['room', 'chibi']);
  t.mock.timers.tick(1000);
  scene.setRunning(false);
  assert.equal(frames.size, 0);
  stopRoom();
  stopChibi();
  const late = scene.setTimeout(() => drawn.push('cancelled'), 1);
  scene.clearTimeout(late);
  const stopLate = scene.onFrame(() => drawn.push('late load'));
  assert.equal(frames.size, 0, 'loading finishes while away');
  t.mock.timers.tick(60000);
  scene.setRunning(true);
  assert.equal(frames.size, 1);
  t.mock.timers.tick(499);
  assert.deepEqual(drawn, ['room', 'chibi']);
  t.mock.timers.tick(1);
  assert.equal(drawn.at(-1), 'reaction');
  t.mock.timers.tick(2500);
  assert.equal(drawn.at(-1), 'walk');
  stopWalk();
  stopLate();
  t.mock.timers.tick(60000);
  assert.equal(frames.size, 0);
  assert.deepEqual(drawn, ['room', 'chibi', 'reaction', 'walk']);
});
