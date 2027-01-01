import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipLevel, laneLevel, storyAudioFrames } from '../../lib/story/storyAudioState';
import { pinnedStoryCues } from '../../lib/story/storyAudioCorrections';
import type { StoryLine, StoryCue } from '../../lib/story/nativeStory';

function line(...cues: StoryCue[]): StoryLine { return { text: 'test', kind: 'dialogue', cues }; }

test('script gain, user levels and explicit stop caps have separate bounds', () => {
  const values = [NaN, Infinity, -1, 0, .8, 1.1, 2, 5, 7, 100];
  assert.deepEqual(values.map(v => clipLevel(v)), [1,1,0,0,.8,1.1,2,5,7,7]);
  assert.deepEqual(values.map(laneLevel), [0,0,0,0,.8,1,1,1,1,1]);
  const [frame] = storyAudioFrames([line(
    { kind:'music', key:'score', volume:7 },
    { kind:'sound', key:'bell', channel:'a', volume:5 },
    { kind:'sound', key:'bell', channel:'a', volume:3 },
    { kind:'stopSound', channel:'a', fade:.7 },
    { kind:'sound', key:'strike', channel:'b', volume:7 },
    { kind:'stopSound', channel:'b', volume:2, fade:.3 },
    { kind:'sound', key:'other', volume:2, channel:'c' },
    { kind:'soundVolume', channel:'c', volume:0, fade:2 },
  )]);
  assert.deepEqual(frame.shots.map(c => [c.volume, c.fadeOut, c.startVolume]), [
    [5,.7,undefined], [3,.7,undefined], [2,.3,undefined], [0,undefined,2],
  ]);
  assert.equal(frame.tracks.get('music')?.volume, 1);
});

test('the inferred bgs assignment covers one Asbestos shot only', () => {
  const original:StoryCue[] = [{ kind:'sound', key:'d_gen_runsand' },
    { kind:'soundVolume', channel:'bgs', volume:2, fade:.2 }];
  const corrected = pinnedStoryCues('story_asbest_set_1/0:68', original);
  const [unchanged, ramp, next] = storyAudioFrames([line(...original), line(
    { kind:'music', key:'score', volume:.4 }, { kind:'sound', key:'wind', channel:'other', volume:.5 },
    ...corrected,
  ), line()]);
  assert.equal(unchanged.shots[0].volume, 1);
  assert.equal(unchanged.shots[0].startVolume, undefined);
  assert.deepEqual(ramp.shots.map(c => [c.channel, c.startVolume, c.volume, c.fade, c.loop]), [
    ['fx:other',undefined,.5,0,false], ['fx:bgs',1,2,.2,false],
  ]);
  assert.deepEqual([...next.tracks.keys()], ['music']);
  assert.equal(next.tracks.get('music')?.volume, .4);
  assert.equal(pinnedStoryCues('story_asbest_set_1/0:69', original), original);
  assert.throws(() => pinnedStoryCues('story_asbest_set_1/0:68', [{ kind:'sound', key:'wind' }]), /Unexpected original/);
});

test('reviewed two-second fades only unmute the matching rain and kitchen loops', () => {
  for (const [row, key, channel, volume] of [
    ['act38side/16:35','d_avg_rainheavy_loop','bgs',.7], ['act40side/2:58','d_avg_makesoup','a',.5],
  ] as const) {
    const authored:StoryCue[] = [{ kind:'stopMusic', fade:2 },
      { kind:'sound', key, channel, volume:0, loop:true, at:1 },
      { kind:'sound', key:'other', channel:'c', volume:.3, at:1 }];
    const [frame, seek] = storyAudioFrames([line(...pinnedStoryCues(row, authored)), line()]);
    assert.deepEqual(frame.timeline.map(t => t.at), [0,1]);
    const clip = frame.tracks.get('fx:' + channel)!;
    assert.deepEqual([clip.key, clip.loop, clip.startVolume, clip.volume, clip.fade], [key,true,0,volume,2]);
    assert.equal(frame.shots[0].volume, .3);
    assert.equal(seek.tracks.get(clip.channel), clip);
    assert.equal(pinnedStoryCues(row + '.end', authored), authored);
  }
});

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
  assert.equal(frames[1].shots[0].volume, 7);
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

test('named volume changes affect the matching crowd, with no fallback to the score', () => {
  const [start, changed, stop, missing] = storyAudioFrames([
    line({ kind:'music', key:'score', volume:.6 }, { kind:'sound', key:'crowd', channel:'a', loop:true, volume:.3 }),
    line({ kind:'musicVolume', channel:'a', volume:.5, fade:2 }),
    line({ kind:'stopSound', channel:'a', volume:0 }),
    line({ kind:'musicVolume', channel:'a', volume:1, fade:2 }),
  ]);
  assert.equal(changed.tracks.get('fx:a')?.volume, .5);
  assert.equal(changed.tracks.get('fx:a')?.fade, 2);
  assert.equal(changed.tracks.get('music'), start.tracks.get('music'));
  assert.equal(stop.timeline[0].stopLevels?.get('fx:a'), 0);
  assert.equal(stop.stops.get('fx:a'), 0);
  assert.equal(stop.tracks.has('fx:a'), false);
  assert.equal(missing.tracks.get('music'), start.tracks.get('music'));
});

test('named shots can fade after playback, at entry or with their own delayed start', () => {
  const [grass, walk, rain, next] = storyAudioFrames([
    line({ kind:'sound', key:'grass', channel:'grass', volume:.5 },
      { kind:'soundVolume', channel:'grass', volume:0, fade:.6, at:.5 }),
    line({ kind:'sound', key:'step', channel:'r', volume:1, delay:.2 },
      { kind:'soundVolume', channel:'r', volume:0, fade:.2 }),
    line({ kind:'sound', key:'rain', loop:true, channel:'r', volume:0, delay:2 },
      { kind:'soundVolume', channel:'r', volume:.7, fade:2.5 }),
    line(),
  ]);
  assert.equal(grass.shots[0].volume, .5);
  assert.deepEqual(grass.timeline[1].shotLevels?.get('fx:grass'), { volume:0, fade:.6 });
  assert.deepEqual(walk.timeline.map(b => b.at), [0,.2]);
  assert.equal(walk.shots[0].startVolume, 1);
  assert.equal(walk.shots[0].volume, 0);
  assert.equal(walk.shots[0].fade, .2);
  assert.equal(rain.timeline[0].tracks.size, 0);
  assert.equal(rain.tracks.get('fx:r')?.startVolume, 0);
  assert.equal(rain.tracks.get('fx:r')?.volume, .7);
  assert.equal(rain.tracks.get('fx:r')?.fade, 2.5);
  assert.equal(next.timeline[0].shotLevels, undefined);
});

test('distinct entry and outgoing ramps, long volume changes and explicit stop levels survive the timeline', () => {
  const [start, rain, volume, stop] = storyAudioFrames([
    line({ kind:'music', key:'score', crossTime:5 }, { kind:'sound', key:'wind', channel:'bg', loop:true }),
    line({ kind:'sound', key:'rain', channel:'bg', loop:true, fade:6, crossTime:2 }),
    line({ kind:'soundVolume', channel:'bg', volume:2, fade:20 }, { kind:'musicVolume', volume:0, fade:60 },
      { kind:'soundVolume', channel:'bg', volume:.5, fade:50, at:2 }),
    line({ kind:'stopSound', channel:'bg', fade:15 }, { kind:'stopSound', channel:'hb', volume:.8 }),
  ]);
  assert.equal(start.tracks.get('music')?.fade, 5);
  assert.equal(rain.tracks.get('fx:bg')?.fade, 6);
  assert.equal(rain.stops.get('fx:bg'), 2);
  assert.equal(volume.timeline[0].tracks.get('fx:bg')?.fade, 20);
  assert.equal(volume.timeline[0].tracks.get('fx:bg')?.volume, 2);
  assert.equal(volume.tracks.get('fx:bg')?.fade, 50);
  assert.equal(volume.tracks.get('music')?.fade, 60);
  assert.equal(stop.stops.get('fx:bg'), 15);
  assert.equal(stop.timeline[0].stopLevels?.get('fx:hb'), .8);
  assert.equal(stop.stops.get('fx:hb'), 0);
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
  assert.equal(scene.timeline.at(-1)?.at, 17);
  assert.equal(scene.shots.at(-1)?.delay, 17);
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
