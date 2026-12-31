import { audioLibrary } from '../../lib/story/storyReviewAudio';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StoryAudioPlayer, audioSettings } from '../../lib/story/storyAudioPlayer';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';

const row = (...cues: StoryCue[]): StoryLine => ({ kind:'narration', text:'Line', cues });
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('WebKit activation and early audio decoding', async t => {
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const document = Object.assign(new EventTarget(), { hidden:false });
  const timers = new Map<() => void, number>();
  const window = Object.assign(new EventTarget(), {
    setTimeout(fn: () => void, ms: number) { timers.set(fn, ms); return fn; },
    clearTimeout(fn: () => void) { timers.delete(fn); },
  });
  const fire = (delay: number) => {
    const timer = [...timers].find(([, ms]) => ms === delay)?.[0];
    assert.ok(timer, 'scheduled ' + delay + 'ms timeout');
    timers.delete(timer);
    timer();
  };

  let unlock!: () => void, deny!: () => void;
  let decodes = 0;
  const starts: boolean[] = [];
  class Context {
    state = 'suspended';
    resume() {
      return new Promise<void>((resolve, reject) => {
        unlock = () => { this.state = 'running'; resolve(); };
        deny = () => reject(new DOMException('Denied', 'NotAllowedError'));
      });
    }
    async suspend() { this.state = 'suspended'; }
    async decodeAudioData() { decodes++; return { length:12, numberOfChannels:1 }; }
    createGain() {
      return { context:this, connect() {}, disconnect() {},
        gain:{ cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } };
    }
    createBufferSource() {
      return {
        loop:false, connect() {}, disconnect() {}, stop() {},
        start() { starts.push(this.loop); },
      };
    }
  }
  Object.defineProperties(globalThis, {
    window:{ configurable:true, value:window },
    document:{ configurable:true, value:document },
    AudioContext:{ configurable:true, value:Context },
  });
  const errors: string[] = [];
  const player = new StoryAudioPlayer(issue => { if (issue) errors.push(issue); });
  const detach = player.attach();
  const off = audioSettings();
  const on = { ...off, effects:true };
  t.mock.method(audioLibrary, 'effect', () => 'rain');
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array([0, 1])));
  const loop = { kind:'sound', key:'rain', loop:true } as const;
  const frames = storyAudioFrames([row(loop), row(), row(), row({ kind:'stopSound' })]);
  t.after(() => {
    player.change(off);
    detach();
    for (const key of ['window','document','AudioContext']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  await t.test('an inherited loop decodes before resume and starts once, without asking for a retry', async () => {
    player.step(frames, 1, []);
    player.change(on);
    await flush();
    assert.equal(decodes, 1);
    assert.deepEqual(starts, []);
    assert.deepEqual(errors, []);
    player.step(frames, 2, []);
    unlock();
    await flush();
    assert.deepEqual(starts, [true]);
    assert.deepEqual(errors, []);
    player.change(off);
  });

  await t.test('mute, leaving the loop and a hidden page cancel waiting voices', async () => {
    for (const action of ['mute','seek','hidden']) {
      player.step(frames, 2, []);
      player.change(on);
      await flush();
      if (action === 'mute') player.change(off);
      if (action === 'seek') player.step(frames, 3, []);
      if (action === 'hidden') {
        document.hidden = true;
        document.dispatchEvent(new Event('visibilitychange'));
      }
      unlock();
      await flush();
      player.change(off);
      document.hidden = false;
      assert.deepEqual(starts, [true]);
      assert.deepEqual(errors, []);
    }
  });

  await t.test('a rejected or stalled activation still offers a retry', async () => {
    for (const action of [() => deny(), () => fire(5000)]) {
      player.step(frames, 1, []);
      player.change(on);
      await flush();
      action();
      await flush();
      assert.deepEqual(errors.splice(0), ['blocked']);
      assert.deepEqual(starts, [true]);
      player.change(off);
    }
  });

  await t.test('a silent row resumes lookahead if unlocking took longer than the timer', async () => {
    const before = decodes;
    player.step(storyAudioFrames([row(), row(loop)]), 0, []);
    player.change(on);
    fire(160);
    await flush();
    assert.equal(decodes, before);
    unlock();
    await flush();
    fire(160);
    await flush();
    assert.equal(decodes, before + 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(starts, [true]);
  });

  await t.test('changing a level preserves the current voice without adding another', async () => {
    player.step(storyAudioFrames([row(), row(loop)]), 1, []);
    await flush();
    assert.deepEqual(starts, [true, true]);
    player.change({ ...on, volume: { ...on.volume, effects:.8 } });
    await flush();
    assert.deepEqual(starts, [true, true]);
    assert.deepEqual(errors, []);
  });
});
