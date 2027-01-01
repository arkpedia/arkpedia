import assert from 'node:assert/strict';
import test from 'node:test';
import { storyAudioChannel } from '../../lib/story/storyAudioMix';
import { storyAudioFrames } from '../../lib/story/storyAudioState';

// Inspect the graph and transfer curve numerically. No recordings or live
// audio destination are involved.
function context(unsupported = false) {
  const links = new Map<object, object>();
  const node = () => ({
    connect(output:object) { links.set(this, output); },
    disconnect() { links.delete(this); },
  });
  const guard = { ...node(), curve:new Float32Array() };
  const ctx = {
    destination:{},
    createGain:() => ({ ...node(), gain:{ value:1 } }),
    createWaveShaper() {
      if (unsupported) throw Error('Unavailable');
      return guard;
    },
  } as unknown as AudioContext;
  return { ctx, guard, links };
}

test('soft limiting happens after mixing effects and before the independent listener level', () => {
  const { ctx, guard, links } = context();
  const effects = storyAudioChannel(ctx, 'effects', .32);
  const music = storyAudioChannel(ctx, 'music', .7);
  assert.equal(links.get(effects.input), guard);
  assert.equal(links.get(guard), effects.level);
  assert.equal(links.get(effects.level), ctx.destination);
  assert.equal(links.get(music.input), ctx.destination);
  assert.equal(effects.balance, undefined);
  const grid = (guard.curve.length - 1) / 2;
  const gain = (sample:number) => guard.curve[Math.max(0, Math.min(2 * grid,
    Math.round(grid * (1 + sample * effects.input.gain.value))))] * effects.level.gain.value;
  for (const boost of [.5, 1, 2, 3, 5, 7]) assert.equal(gain(boost / 16), boost / 16 * .32);
  assert.equal(gain(0), 0);
  assert.equal(gain(-7), -gain(7));
  assert.ok(gain(1) > gain(.875) && gain(1) < gain(7));
  for (const x of [-70, -7, -1, 0, 1, 7, 70]) assert.ok(Math.abs(gain(x)) <= .32);
  effects.level.gain.value = 0;
  assert.equal(gain(70), 0);
  assert.equal(music.level.gain.value, .7);
  effects.disconnect();
  music.disconnect();
  assert.equal(links.size, 0);
});

test('fallback retains relative levels on seek and bounds concurrent effects without touching music', () => {
  const { ctx, links } = context(true);
  const effects = storyAudioChannel(ctx, 'effects', 7);
  assert.equal(links.get(effects.input), effects.level);
  assert.equal(effects.level.gain.value, 1);
  const frames = storyAudioFrames([
    { kind:'narration', text:'Start', cues:[{ kind:'sound', key:'hit', volume:.5 }] },
    { kind:'narration', text:'Peak', cues:[
      { kind:'sound', key:'hit', volume:7 },
      { kind:'sound', key:'hit', volume:5 },
      { kind:'music', key:'score' },
    ] },
  ]);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  effects.balance!(frames, [{ clip:frames[0].shots[0], gain }]);
  assert.equal(effects.input.gain.value, 1 / 7);
  const voices = [...frames[1].shots, frames[1].tracks.get('music')!].map(clip => ({ clip, gain }));
  effects.balance!(frames, voices);
  assert.equal(effects.input.gain.value, 1 / 12);
  effects.balance!(frames, voices.slice(1));
  assert.equal(effects.input.gain.value, 1 / 7);
  effects.balance!([frames[0]], []);
  assert.equal(effects.input.gain.value, 1);
  effects.disconnect();
  assert.equal(links.size, 0);
});
