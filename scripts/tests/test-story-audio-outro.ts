import { audioLibrary } from '../../lib/story/storyReviewAudio';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { storyAudioWithOutro } from '../../lib/story/storyAudioOutro';
import { audioSettings, StoryAudioPlayer } from '../../lib/story/storyAudioPlayer';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { musicStarts } from '../../lib/story/storyMusicLookahead';
import { upcomingEffects } from '../../lib/story/storyEffectLookahead';

const row = (...cues: StoryCue[]): StoryLine => ({ kind: 'dialogue', text: 'Line', cues });

test('stop-only endings leave the score alone and add no turn or timeout', () => {
  const lines = [{ ...row({ kind: 'music', key: 'last' }), endCues: [{ kind: 'stopMusic' } as const] }];
  assert.deepEqual(storyAudioWithOutro(lines), storyAudioFrames(lines));
  assert.deepEqual(storyAudioWithOutro([]), []);
});

test('a folded closing sound waits for the last words without adding earlier audio delays twice', () => {
  const [frame] = storyAudioWithOutro([{
    ...row({ kind:'fade', duration:2 }, { kind:'sound', key:'footstep', at:1 }), textAt:4,
    endCues:[{ kind:'sound', key:'door' }],
  }]);
  assert.deepEqual(frame.timeline.map(step => step.at), [0,3,7.25]);
  assert.equal(frame.timeline.at(-1)?.shots[0].key, 'door');
});

test('closing effects follow the final beat and keep the score, seek state and lookahead intact', t => {
  const lines: StoryLine[] = [row({ kind: 'music', key: 'reading' }), {
    ...row({ kind: 'sound', key: 'step', at: 1 }),
    endCues: [
      { kind: 'sound', key: 'glass' },
      { kind: 'sound', key: 'glass', at: .5, delay: .25 },
      { kind: 'stopMusic', fade: 1 },
    ],
  }];
  const frames = storyAudioWithOutro(lines);
  assert.equal(frames.length, lines.length);
  const final = frames[1];
  assert.deepEqual(final.shots.map(clip => clip.key), ['step']);
  assert.deepEqual(final.timeline.map(step => step.at), [0, 1, 2.25, 3]);
  const outro = final.timeline.filter(step => step.outro);
  assert.deepEqual(outro.map(step => step.shots[0].delay), [2.25, 3]);
  for (const step of outro) assert.equal(step.tracks.get('music'), frames[0].tracks.get('music'));
  t.mock.method(audioLibrary, 'effect', () => 'glass');
  assert.deepEqual(upcomingEffects(frames, 1, 1, () => false), ['glass']);
});

test('the closing score starts once, then fades independently of a same-beat loop tail', () => {
  const [frame] = storyAudioWithOutro([{
    ...row(), text: 'Long line. '.repeat(15),
    endCues: [
      { kind: 'music', key: 'ending', intro: 'opening' },
      { kind: 'sound', key: 'pulse', channel: 'a', loop: true },
      { kind: 'stopSound', channel: 'a', fade: 5 },
      { kind: 'stopMusic', fade: 1, at: 6 },
    ],
  }]);
  assert.equal(frame.tracks.size, 0);
  assert.deepEqual(frame.timeline.map(step => step.at), [0, 3, 9]);
  const starts = musicStarts([frame]);
  assert.deepEqual(starts.map(clip => [clip.intro, clip.key, clip.started, clip.delay]), [['opening', 'ending', 0, 3]]);
  assert.equal(frame.timeline[1].shots[0].fadeOut, 5);
  assert.equal(frame.timeline[2].stops.get('music'), 1);
  assert.equal(frame.timeline[2].tracks.size, 0);
});

test('unmuting waits for the outro and navigating away cancels it', t => {
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const timers = new Map<() => void, number>();
  const window = Object.assign(new EventTarget(), {
    setTimeout(fn: () => void, ms: number) { timers.set(fn, ms); return fn; },
    clearTimeout(fn: () => void) { timers.delete(fn); },
  });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: window },
    document: { configurable: true, value: new EventTarget() },
    AudioContext: { configurable: true, value: class { state = 'running'; async suspend() {} } },
  });
  const player = new StoryAudioPlayer(issue => assert.equal(issue, ''));
  const detach = player.attach();
  const off = audioSettings();
  t.after(() => {
    player.change(off);
    detach();
    for (const key of ['window', 'document', 'AudioContext']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const frames = storyAudioWithOutro([row(), { ...row(), endCues: [{ kind: 'sound', key: 'click' }] }]);
  player.step(frames, 1, []);
  player.change({ ...off, effects: true });
  const scheduled = [...timers].find(([, delay]) => delay > 1000);
  assert.ok(scheduled);
  player.step(frames, 0, []);
  assert.equal(timers.has(scheduled[0]), false);
});
