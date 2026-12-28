import { audioLibrary } from '../../lib/story/storyReviewAudio';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { canWarmEffects, upcomingEffects } from '../../lib/story/storyEffectLookahead';
import { AudioLookahead } from '../../lib/story/storyAudioLookahead';

const row = (...cues: StoryCue[]): StoryLine => ({ text:'Line', kind:'narration', cues });
const sound = (key: string, at = 0): StoryCue => ({ kind:'sound', key, at });

test('only two distinct pending effects within three lines, ignoring music, carried loops, cached, oversized or missing files', t => {
  const frames = storyAudioFrames([
    row({ kind:'sound', key:'active', loop:true }, sound('paper', .3)),
    row({ kind:'music', key:'score' }, sound('paper'), sound('absent'), sound('huge')),
    row({ kind:'soundVolume', key:'active', volume:.2 }, sound('cancel'), { kind:'stopSound', key:'cancel' }),
    row({ kind:'sound', key:'rain', loop:true }, sound('door', 1)),
    row(sound('late')),
  ]);
  t.mock.method(audioLibrary, 'effect', ({ key }: {key: string}) => key === 'absent' ? undefined : key + '.wav');
  t.mock.method(audioLibrary, 'size', (asset: string) => ({ bytes:asset === 'huge.wav' ? 524289 : 16, pcm:16 }));
  const candidates = (line: number, at: number, ...cached: string[]) =>
    upcomingEffects(frames, line, at, file => cached.some(key => file === key + '.wav'));
  assert.deepEqual(candidates(0, 0), ['paper.wav','rain.wav']);
  assert.deepEqual(candidates(0, 0, 'paper'), ['rain.wav','door.wav']);
  assert.deepEqual(candidates(0, Infinity, 'paper','rain','door'), []);
  assert.deepEqual(candidates(1, 0), ['rain.wav','door.wav']);
  assert.deepEqual(candidates(3, 0), ['door.wav','late.wav']);
  assert.deepEqual(candidates(3, 1), ['late.wav']);
  assert.deepEqual(upcomingEffects(frames, 0, 0, () => true), []);
});

test('slow or metered connections disable speculative effect loading', () => {
  for (const effectiveType of ['slow-2g','2g']) assert.equal(canWarmEffects({ effectiveType }), false);
  assert.equal(canWarmEffects({ effectiveType:'3g' }), true);
  assert.equal(canWarmEffects({ effectiveType:'4g', saveData:true }), false);
  assert.equal(canWarmEffects({ downlink:.6 }), false);
  assert.equal(canWarmEffects({ downlink:2 }), true);
  assert.equal(canWarmEffects(), true);
});

test('rapid seeks and hidden tabs do not start reads, mute aborts pending reads and playback owns a claimed request', async t => {
  let next: (() => void) | undefined;
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const document = { hidden:false };
  Object.defineProperties(globalThis, {
    window:{ configurable:true, value:{
      setTimeout(fn: () => void) { next = fn; return 1; },
      clearTimeout() { next = undefined; },
    } },
    document:{ configurable:true, value:document },
  });
  t.after(() => {
    for (const key of ['window','document']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const calls: string[] = [];
  let signal!: AbortSignal, finish!: (bytes: ArrayBuffer) => void;
  const warm = new AudioLookahead<string>((asset, controller) => {
    calls.push(asset);
    signal = controller;
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Error('Aborted')));
      finish = resolve;
    });
  }, 4096);
  const buffer = { length:100, numberOfChannels:1 } as AudioBuffer;
  const ctx = { state:'running', decodeAudioData:async () => buffer } as unknown as AudioContext;
  warm.update(['old'], ctx);
  warm.pause();
  next?.();
  document.hidden = true;
  warm.update(['hidden'], ctx);
  next?.();
  document.hidden = false;
  warm.update(['pending'], ctx);
  next?.();
  warm.clear();
  assert.equal(signal.aborted, true);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['pending']);
  warm.update(['claimed'], ctx);
  next?.();
  const claim = warm.take('claimed');
  warm.clear();
  assert.equal(signal.aborted, false);
  finish(new ArrayBuffer(8));
  assert.equal(await claim, buffer);
  assert.deepEqual(calls, ['pending','claimed']);
});
