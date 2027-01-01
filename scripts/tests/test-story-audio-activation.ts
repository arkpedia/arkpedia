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
  let time = 0;
  const starts: boolean[] = [];
  const ramps: number[][] = [];
  class Context {
    state = 'suspended';
    get currentTime() { return time; }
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
        gain:{ value:1, cancelScheduledValues() {}, setValueAtTime(value:number) { this.value = value; },
          linearRampToValueAtTime(value:number, end:number) {
            ramps.push([this.value, value, end - time]);
            this.value = value;
          } } };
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

  await t.test('a film pauses scheduled sounds and resumes the same loop without replaying it', async () => {
    const source = storyAudioFrames([row(), row(loop), row({ kind:'sound', key:'drop', at:2 })]);
    player.step(source, 2, []);
    await flush();
    const before = starts.length;
    const beat = () => [...timers].find(([,delay]) => delay > 1700 && delay <= 2000)?.[0];
    assert.ok(beat());
    player.holdForFilm(true);
    assert.equal(beat(), undefined);
    player.holdForFilm(false);
    unlock();
    await flush();
    assert.equal(starts.length, before);
    const resume = beat();
    assert.ok(resume);
    timers.delete(resume);
    resume();
    await flush();
    assert.deepEqual(starts.slice(before), [false]);
    assert.deepEqual(errors, []);
  });

  await t.test('a seek past a live boost settles its level without restarting the loop or replaying a long fade', async () => {
    player.change(off);
    const source = storyAudioFrames([row({ ...loop, volume:.2 }),
      row({ kind:'soundVolume', channel:'rain', volume:2, fade:50 }), row(), row()]);
    player.step(source, 0, []);
    player.change(on);
    unlock();
    await flush();
    const before = starts.length;
    player.step(source, 1, []);
    assert.deepEqual(ramps.at(-1), [.2,2,50]);
    player.step(source, 3, []);
    const timer = [...timers].find(([,delay]) => delay > 90 && delay <= 125);
    assert.ok(timer);
    fire(timer[1]);
    assert.deepEqual(ramps.at(-1), [2,2,0]);
    assert.equal(starts.length, before);
    assert.deepEqual(errors, []);
  });

  await t.test('a film pauses a boosted stop fade and frees its voice only after the remaining audio time', async () => {
    player.change(off);
    const source = storyAudioFrames([row({ ...loop, volume:3 }), row({ kind:'stopSound', channel:'rain', fade:2 })]);
    player.step(source, 0, []);
    player.change(on);
    unlock();
    await flush();
    player.step(source, 1, []);
    assert.deepEqual(ramps.at(-1), [3,0,2]);
    assert.ok([...timers.values()].includes(2020));
    time += .5;
    player.holdForFilm(true);
    assert.ok(![...timers.values()].includes(2020));
    player.holdForFilm(false);
    unlock();
    await flush();
    fire(1520);
    assert.deepEqual(errors, []);
  });
});
