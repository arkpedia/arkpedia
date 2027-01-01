import assert from 'node:assert/strict';
import test from 'node:test';
import { terraSoundLevel, terraTexture, type TerraSound } from '../../lib/story/terraSound';

test('Terra honors site and Story mutes, stays below both levels, and leaves personal playback alone', () => {
  const story = { muted: false, music: false, effects: true, volume: { music: 0, effects: .3 } };
  assert.equal(terraSoundLevel(50, false, null).level, .5);
  assert.equal(terraSoundLevel(50, false, story).level, .3);
  assert.equal(terraSoundLevel(12, false, story).level, .12);
  assert.equal(terraSoundLevel(0, false, story).level, 0);
  assert.equal(terraSoundLevel(50, true, story).level, 0);
  for (const change of [{ effects: false }, { muted: true }, { volume: { music: 1, effects: 0 } }]) {
    assert.equal(terraSoundLevel(50, false, { ...story, ...change }).level, 0);
  }
});

// Capture the real Web Audio automation without a device or wall clock.
function texture(kind: TerraSound) {
  const levels: number[] = [], filters: number[] = [], starts: number[] = [], stops: number[] = [];
  function parameter(list: number[]) {
    const index = list.push(0) - 1;
    return { value: 0, setTargetAtTime(value: number) { list[index] = value; } };
  }
  const node = { connect: (next: unknown) => next, disconnect() {} };
  const context = {
    currentTime: 0, destination: node,
    createBuffer: (_channels: number, size: number) => ({ getChannelData: () => new Float32Array(size) }),
    createBufferSource: () => ({ ...node, start: (_at: number, _offset: number, duration: number) => starts.push(duration),
      stop: (at: number) => stops.push(at) }),
    createBiquadFilter: () => ({ ...node, Q: {}, frequency: parameter(filters) }),
    createGain: () => ({ ...node, gain: parameter(levels) }),
  };
  return { ...terraTexture(context as unknown as BaseAudioContext, kind), levels, filters, starts, stops };
}

test('the foreground scan reverses at the painted height and finishes with a softer cursor return', () => {
  const voice = texture('scan');
  voice.frame(.31, 0, .5);
  const early = [...voice.filters];
  voice.frame(.7, 0, .5);
  const peak = Math.max(...voice.levels);
  assert.ok(voice.filters.every((hz, index) => hz > early[index]));
  voice.frame(.31, 0, .5);
  assert.deepEqual(voice.filters, early);
  voice.frame(1, .4, .5);
  assert.ok(Math.max(...voice.levels) > 0 && Math.max(...voice.levels) < peak);
  voice.frame(1, 1, .5);
  assert.equal(Math.max(...voice.levels), 0);
  assert.equal(voice.starts.length, 1);
});

test('intro swells on terrain, city and settling frames, with silent endpoints and bounded interruption', () => {
  const voice = texture('intro');
  for (const phase of [0, .12, .48, .8, 1]) {
    voice.frame(phase, 0, .5);
    assert.equal(voice.levels.some(value => value > 0), phase > 0 && phase < 1);
  }
  voice.stop(1.25);
  assert.equal(voice.starts.length, 1);
  assert.ok(voice.starts[0] >= 5.75 && voice.starts[0] <= 6);
  assert.ok(voice.stops[0] > 1.25 && voice.stops[0] <= 1.27);
});
