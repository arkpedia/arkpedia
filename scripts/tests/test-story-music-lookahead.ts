import { audioLibrary } from '../../lib/story/storyReviewAudio';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { MusicLookahead, STREAM_THRESHOLD, musicStarts, upcomingFiles } from '../../lib/story/storyMusicLookahead';
import { reviewEffects } from '../../lib/story/storyReviewAudio';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';

const row = (...cues: StoryCue[]): StoryLine => ({ text:'Line', kind:'narration', cues });


test('the next selected intro and loop are independent of ambience, repeated rows and volume changes', t => {
  const starts = musicStarts(storyAudioFrames([
    row({ kind:'music', key:'unselected' }),
    row({ kind:'sound', key:'breeze', loop:true }),
    row({ kind:'music', key:'a', intro:'intro', at:2 }),
    row({ kind:'musicVolume', volume:.2 }),
    row({ kind:'music', key:'cancel' }, { kind:'stopMusic' }),
    row({ kind:'music', key:'b', at:.5 }, { kind:'music', key:'c', at:.8 }),
  ]));
  assert.deepEqual(starts.map(clip => clip.key), ['unselected','a','b','c']);
  t.mock.method(audioLibrary, 'music', (key: string) => key);
  t.mock.method(audioLibrary, 'size', (key: string) => ({ bytes: key === 'c' ? STREAM_THRESHOLD + 1 : 8, pcm:16 }));
  assert.deepEqual(upcomingFiles(starts, 0, 0).decode, ['intro','a']);
  assert.deepEqual(upcomingFiles(starts, 2, 0).decode, ['intro','a']);
  assert.deepEqual(upcomingFiles(starts, 2, 2, 'a').decode, ['a','b']);
  assert.deepEqual(upcomingFiles(starts, 5, .5), {decode:[],stream:'c',packed:undefined});
  assert.deepEqual(upcomingFiles(starts, 5, Infinity).decode, []);
});

test('the review inventory only accepts safe stems and excludes score names and paths', () => {
  assert.deepEqual([...reviewEffects('not-json')], []);
  const walk = "d_avg_walk_kal'tsit_loop";
  assert.deepEqual([...reviewEffects(JSON.stringify([walk, "d_avg'evil", "x%27x"]))], [walk]);
  assert.deepEqual([...reviewEffects(JSON.stringify(['a_bat_1','a_bat_1','../evil','https://example.org','m_bgm','file.mp3',4]))], ['a_bat_1']);
});

test('speculative decodes serialize, transfer on demand, and cancel silently on clear or replacement', async t => {
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const timers = new Set<() => void>();
  Object.defineProperties(globalThis, {
    window:{ configurable:true, value:{
      setTimeout(fn:() => void) { timers.add(fn); return fn; },
      clearTimeout(fn:() => void) { timers.delete(fn); },
    } },
    document:{ configurable:true, value:{ hidden:false } },
  });
  t.after(() => {
    for (const key of ['window','document']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const tick = async () => {
    const pending = [...timers];
    timers.clear();
    pending.forEach(fn => fn());
    await new Promise<void>(resolve => setImmediate(resolve));
  };
  const lookahead = new MusicLookahead();
  const files = ['intro','loop','later'];
  let finish!: (data:ArrayBuffer) => void;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === 'delayed') return { ok:true, headers:new Headers(), arrayBuffer:() => new Promise<ArrayBuffer>(resolve => { finish = resolve; }) };
    return new Response(new Uint8Array([0,1]), { status: url === 'broken' ? 404 : 200 });
  });
  const buffer = { length:200, numberOfChannels:1 } as AudioBuffer;
  let reads = 0;
  const context = { state:'running', decodeAudioData:async () => { reads++; return buffer; } } as unknown as AudioContext;
  lookahead.update(files, context);
  assert.equal(reads, 0);
  await tick();
  assert.equal(reads, 1);
  await tick();
  assert.equal(reads, 2);
  assert.equal(await lookahead.take(files[0]), buffer);
  assert.equal(await lookahead.take(files[1]), buffer);
  assert.equal(lookahead.take(files[2]), undefined);
  lookahead.update([files[2]], context);
  lookahead.clear();
  await tick();
  assert.equal(reads, 2);
  const delayed = 'delayed';
  lookahead.update([delayed], context);
  await tick();
  lookahead.update([files[2]], context);
  finish(new ArrayBuffer(4));
  await tick();
  assert.equal(reads, 2);
  await tick();
  assert.equal(reads, 3);
  const broken = 'broken';
  lookahead.update([broken], context);
  await tick();
  assert.equal(lookahead.take(broken), undefined);
  lookahead.update([files[0]], { state:'running', decodeAudioData:async () =>
    ({ length:10_000_000, numberOfChannels:2 }) } as unknown as AudioContext);
  await tick();
  assert.equal(lookahead.take(files[0]), undefined);
});

test('when the next pair exceeds the PCM budget, transfer its compressed loop to the decoder without a second read', async t => {
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.defineProperties(globalThis, {
    window:{ configurable:true, value:{ setTimeout, clearTimeout } },
    document:{ configurable:true, value:{ hidden:false } },
  });
  t.after(() => {
    for (const key of ['window','document']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  t.mock.method(audioLibrary, 'music', (key:string) => key);
  t.mock.method(audioLibrary, 'size', (key:string) => ({
    bytes:key === 'intro' ? 297421 : 1955883, pcm:key === 'intro' ? 3560734 : 23458913,
  }));
  const reads:string[] = [];
  t.mock.method(globalThis, 'fetch', async (file:string) => {
    reads.push(file);
    return new Response(new Uint8Array([1]));
  });
  const ctx = { state:'running', decodeAudioData:async () => ({ length:100, numberOfChannels:2 }) } as unknown as AudioContext;
  const starts = musicStarts(storyAudioFrames([row(), row({kind:'music',key:'loop',intro:'intro'})]));
  const next = upcomingFiles(starts, 0, Infinity);
  assert.deepEqual(next.decode, ['intro']);
  assert.equal(next.packed, 'loop');
  const queue = new MusicLookahead();
  queue.prepare(next, ctx);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(await queue.take('intro'));
  queue.prepare(upcomingFiles(starts, 1, Infinity, 'loop'), ctx);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(await queue.take('loop'));
  assert.deepEqual(reads.sort(), ['intro','loop']);
  queue.clear();
});
