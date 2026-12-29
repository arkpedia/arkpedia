import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_STATE, type MsrEngineEvents } from '../../lib/music/playbackEngine';
import { createStandalonePlayback } from '../../lib/music/standalonePlayback';
import type { MusicCatalogueSong } from '../../lib/music/musicCatalogue';
import type { StandaloneState } from '../../lib/music/standaloneProtocol';

const catalogue: MusicCatalogueSong[] = [
  { id: 'msr:1', title: 'A', cid: '1' },
  { id: 'abcdefghijk', title: 'Video only' },
  { id: 'msr:2', title: 'B', cid: '2', copyright: true },
  { id: 'msr:3', title: 'C', cid: '3' },
  { id: 'abcdefghijl', title: 'D', cid: '4' },
  { id: 'endfield001', title: 'Valley', game: 'endfield' },
  { id: 'endfield002', title: 'Harbor', game: 'endfield' },
  { id: 'endfield003', title: 'Hill', game: 'endfield', copyright: true },
];

function fixture(tracks = catalogue.map(song => song.id)) {
  const settings = { shuffle: false, volume: 50, streamSafe: false, repeat: 'off' as const };
  const state: StandaloneState = { ...settings, id: tracks[0], index: 0, length: tracks.length,
    playing: false, position: 0, duration: 0, status: 'ready' };
  let events!: MsrEngineEvents;
  let videoEvents!: MsrEngineEvents;
  const loads: string[] = [];
  const sound = { volume: 0, position: 0 };
  const player = createStandalonePlayback({ ...settings, tracks }, state, catalogue,
    { 'msr:3': 'blocked', 'msr:2': 'cleared' }, handlers => {
      events = handlers;
      return {
        playVideo: () => handlers.onState(PLAYER_STATE.PLAYING),
        pauseVideo: () => handlers.onState(PLAYER_STATE.PAUSED),
        loadVideoById(arg) {
          assert.ok(typeof arg === 'object' && arg.cid);
          loads.push(arg.cid);
          handlers.onState(PLAYER_STATE.PLAYING);
        },
        setVolume: v => { sound.volume = v; },
        seekTo: t => { sound.position = t; },
        getCurrentTime: () => sound.position,
        getDuration: () => 120,
        stop: () => { sound.position = 0; },
      };
    }, handlers => {
      videoEvents = handlers;
      return {
        playVideo: () => handlers.onState(PLAYER_STATE.PLAYING),
        pauseVideo: () => handlers.onState(PLAYER_STATE.PAUSED),
        loadVideoById(arg) {
          assert.ok(typeof arg === 'object' && !arg.cid);
          loads.push(arg.videoId);
          handlers.onState(PLAYER_STATE.PLAYING);
        },
        setVolume: v => { sound.volume = v; },
        seekTo: t => { sound.position = t; },
        getCurrentTime: () => sound.position,
        getDuration: () => 180,
        stop: () => { sound.position = 0; },
        destroy() {},
      };
    });
  return { ...player, events, loads, sound, videoEvents: () => videoEvents };
}

test('Endfield opt-in keeps queue slots, Stream-safe, shuffle, repeat and engine events scoped', () => {
  const p = fixture(['msr:1', 'endfield001', 'endfield002', 'endfield003', 'abcdefghijk']);
  p.command({ type: 'play' });
  p.command({ type: 'track', value: 1 });
  assert.deepEqual(p.loads, ['1']);
  assert.equal(p.snapshot().games, 'arknights');
  p.command({ type: 'streamSafe', value: true });
  p.command({ type: 'games', value: 'endfield' });
  p.command({ type: 'track', value: 3 });
  p.command({ type: 'track', value: 0 });
  p.events.onState(PLAYER_STATE.ENDED);
  assert.deepEqual(p.loads, ['1', 'endfield001']);
  p.command({ type: 'repeat', value: 'one' });
  p.videoEvents().onState(PLAYER_STATE.ENDED);
  p.command({ type: 'shuffle', value: true });
  p.command({ type: 'next' });
  assert.deepEqual(p.loads.slice(-2), ['endfield001', 'endfield002']);
  p.videoEvents().onAutoplayBlocked();
  assert.equal(p.snapshot().status, 'blocked');
  p.command({ type: 'play' });
  assert.equal(p.snapshot().playing, true);
  p.command({ type: 'games', value: 'all' });
  p.command({ type: 'shuffle', value: false });
  p.command({ type: 'repeat', value: 'all' });
  p.videoEvents().onState(PLAYER_STATE.ENDED);
  p.videoEvents().onState(PLAYER_STATE.PAUSED);
  assert.equal(p.snapshot().id, 'msr:1');
  assert.equal(p.snapshot().playing, true);
  p.command({ type: 'next' });
  assert.equal(p.snapshot().id, 'endfield001');
  p.command({ type: 'games', value: 'arknights' });
  assert.equal(p.snapshot().id, 'msr:1');
});

test('startup is silent, dock addresses original slots and the source owns the live clock', () => {
  const p = fixture();
  assert.deepEqual(p.loads, []);
  assert.equal(p.sound.volume, 50);
  p.command({ type: 'play' });
  p.command({ type: 'track', value: 1 });
  p.command({ type: 'next' });
  assert.deepEqual(p.loads, ['1', '2']);
  assert.equal(p.snapshot().index, 2);
  p.command({ type: 'volume', value: 65 });
  p.command({ type: 'seek', value: 89 });
  p.command({ type: 'pause' });
  assert.deepEqual(p.sound, { volume: 65, position: 89 });
  assert.equal(p.snapshot().position, 89);
  assert.equal(p.snapshot().status, 'paused');
  p.command({ type: 'play' });
  assert.equal(p.snapshot().playing, true);
  assert.deepEqual(p.loads, ['1', '2']);
  p.command({ type: 'previous' });
  assert.equal(p.snapshot().id, 'msr:1');
});

test('Stream-safe filters even direct commands, honors verdicts and supports an empty queue', () => {
  const p = fixture(['msr:3', 'msr:2']);
  p.command({ type: 'play' });
  p.command({ type: 'streamSafe', value: true });
  p.command({ type: 'track', value: 0 });
  assert.deepEqual(p.loads, ['3', '2']);
  const only = fixture(['msr:3']);
  only.command({ type: 'streamSafe', value: true });
  only.command({ type: 'next' });
  only.command({ type: 'play' });
  assert.equal(only.snapshot().status, 'empty');
  assert.equal(only.snapshot().id, null);
  assert.deepEqual(only.loads, []);
  only.command({ type: 'streamSafe', value: false });
  assert.equal(only.snapshot().status, 'ready');
});

test('end-of-song transitions run independently from the dock, including repeat one/all and shuffle', () => {
  const p = fixture();
  const ended = () => p.events.onState(PLAYER_STATE.ENDED);
  p.command({ type: 'play' });
  p.command({ type: 'repeat', value: 'one' });
  ended();
  assert.deepEqual(p.loads, ['1', '1']);
  p.command({ type: 'repeat', value: 'all' });
  p.command({ type: 'shuffle', value: true });
  for (let n = 0; n < 4; n++) ended();
  assert.deepEqual(p.loads.slice(1, 5).sort(), ['1', '2', '3', '4']);
  assert.equal(p.snapshot().index, 0);
  p.command({ type: 'shuffle', value: false });
  p.command({ type: 'repeat', value: 'off' });
  p.command({ type: 'track', value: 4 });
  ended();
  assert.equal(p.snapshot().playing, false);
  assert.equal(p.snapshot().status, 'ready');
});

test('autoplay refusal and a stalled engine cannot masquerade as a playing track', () => {
  const p = fixture();
  p.command({ type: 'play' });
  p.events.onAutoplayBlocked();
  assert.equal(p.snapshot().status, 'blocked');
  assert.equal(p.snapshot().playing, false);
  p.command({ type: 'play' });
  p.events.onStuck();
  p.events.onState(PLAYER_STATE.PAUSED);
  assert.equal(p.snapshot().status, 'error');
  p.command({ type: 'play' });
  assert.deepEqual(p.loads, ['1', '1']);
});
