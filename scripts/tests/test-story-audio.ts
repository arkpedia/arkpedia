import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import type { StoryLine, StoryCue } from '../../lib/story/nativeStory';

function line(...cues: StoryCue[]): StoryLine { return { text: 'test', kind: 'dialogue', cues }; }

test('music, ambient channels, volume and independent stops stay seekable across lines', () => {
  const frames = storyAudioFrames([
    line({ kind: 'music', key: 'hush', intro: 'intro', fade: .6 },
      { kind: 'sound', key: 'breeze', channel: 'wind', loop: true, volume: .4 }),
    line({ kind: 'sound', key: 'chime', delay: .7, volume: 7 }),
    line({ kind: 'soundVolume', channel: 'wind', volume: .2 }, { kind: 'musicVolume', volume: .7, fade: 1.5 }),
    line({ kind: 'stopSound', channel: 'wind', fade: 1 }),
    line({ kind: 'music', key: 'reset', loop: false }, { kind: 'shake', times: 2 }),
    line({ kind: 'stopMusic', fade: .8 }),
  ]);
  assert.equal(frames[0].tracks.get('music')?.intro, 'intro');
  assert.equal(frames[0].tracks.get('fx:wind')?.volume, .4);
  assert.deepEqual(frames.map(f => f.shots.length), [0, 1, 0, 0, 0, 0]);
  assert.equal(frames[1].shots[0].volume, 1);
  assert.equal(frames[1].shots[0].delay, .7);
  assert.equal(frames[2].tracks.get('fx:wind')?.volume, .2);
  assert.equal(frames[2].tracks.get('music')?.fade, 1.5);
  assert.equal(frames[2].tracks.get('music')?.started, 0);
  assert.equal(frames[3].tracks.has('fx:wind'), false);
  assert.equal(frames[3].stops.get('fx:wind'), 1);
  assert.equal(frames[4].tracks.get('music')?.loop, false);
  assert.equal(frames[5].tracks.size, 0);
  assert.equal(frames[5].stops.get('music'), .8);
});

test('outro commands do not cut off the final line, and stopping a sound suppresses delayed cues', () => {
  const frames = storyAudioFrames([
    line({kind:'sound', key:'tone', channel:'a', delay:.8}, {kind:'stopSound', channel:'a'}),
    { ...line({kind:'music', key:'last'}), endCues:[{kind:'stopMusic'}] },
  ]);
  assert.equal(frames[0].shots.length, 0);
  assert.equal(frames[1].tracks.get('music')?.key, 'last');
});

test('rapid effect sequences preserve repeated beats, independent stops and volume envelopes', () => {
  const [scene, next] = storyAudioFrames([line(
    { kind: 'sound', key: 'breathing', loop: true, channel: '2', at: 1.5 },
    { kind: 'sound', key: 'door', channel: 'd', at: 5 },
    { kind: 'sound', key: 'rain', loop: true, channel: 'r', volume: 0, at: 8 },
    { kind: 'soundVolume', channel: 'r', volume: 1, fade: 2, at: 9 },
    { kind: 'sound', key: 'door', channel: 'd', at: 14 },
    { kind: 'stopSound', channel: '2', at: 16.5 },
    { kind: 'sound', key: 'step', at: 17 },
  ), line()]);
  assert.deepEqual(scene.shots.map(c => c.key), ['door', 'door', 'step']);
  assert.equal(scene.timeline[1].tracks.get('fx:2')?.key, 'breathing');
  assert.equal(scene.timeline[3].tracks.get('fx:r')?.volume, 0);
  assert.equal(scene.timeline[4].tracks.get('fx:r')?.volume, 1);
  assert.equal(scene.timeline[4].tracks.get('fx:r')?.fade, 2);
  assert.equal(scene.timeline.at(-1)?.at, 3);
  assert.deepEqual([...next.tracks.keys()], ['fx:r']);
  assert.equal(next.shots.length, 0);
});

test('crossbow, bolt hit and fall match successive script beats without arbitrary substitutes', () => {
  const [sequence] = storyAudioFrames([line(
    { kind: 'sound', key: 'd_avg_crossbowbolts_fire' },
    { kind: 'sound', key: 'd_avg_crossbow_hit', at: .5 },
    { kind: 'sound', key: 'd_avg_bodyhitwall', at: .7 },
  )]);
  assert.deepEqual(sequence.timeline.map(beat => [beat.at, beat.shots[0].key]),
    [[0, 'd_avg_crossbowbolts_fire'], [.5, 'd_avg_crossbow_hit'], [.7, 'd_avg_bodyhitwall']]);
});

test('same-beat stop fades play both one-shot and loop tails without leaking onto the next line', () => {
  const [scene, next] = storyAudioFrames([line(
    { kind: 'sound', key: 'd_avg_groundcrack_tree', channel:'crack1', at: 1 },
    { kind: 'stopSound', channel:'crack1', fade: 2, at: 1 },
    { kind: 'sound', key: 'd_avg_churchfire', loop: true, channel: 'f', volume: 0, at: 1 },
    { kind: 'soundVolume', channel:'f', volume:.2, fade: 2, at: 1 },
    { kind: 'stopSound', channel:'f', fade: 2, at: 1 },
  ), line()]);
  assert.deepEqual(scene.timeline[1].shots.map(c => [c.channel, c.volume, c.loop, c.fadeOut]), [
    ['fx:crack1', 1, false, 2],
    ['fx:f', .2, true, 2],
  ]);
  assert.equal(scene.tracks.size, 0);
  assert.equal(next.tracks.size, 0);
  assert.equal(next.shots.length, 0);
});
