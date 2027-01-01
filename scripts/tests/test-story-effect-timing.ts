import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { storyAudioWithOutro } from '../../lib/story/storyAudioOutro';
import { cueTime } from '../../lib/story/storyCueTiming';
import { particleTiming } from '../../lib/story/storyMotifs';
import { castJumpFrames } from '../../lib/story/storyMotionFrames';
import { endingSeconds, storyEnding, storyPictures } from '../../lib/story/storyPicture';

const row = (...cues:StoryCue[]):StoryLine => ({ kind:'narration', text:'Test', cues });
const last = (...endCues:StoryCue[]):StoryLine => ({ ...row(), endCues });

test('blocking defaults, explicit nonblocking fades and local delays share the sound and picture clock', () => {
  const turn = row(
    { kind:'fade', duration:3, block:false, delay:2 },
    { kind:'curtain', direction:0, block:true }, { kind:'focus', target:'bg', block:true },
    { kind:'panel', group:'display', id:'0', block:true, blockTime:7, delay:.5 },
    { kind:'sound', key:'shot', delay:.2, at:5 }, { kind:'impact', motif:'spark_01_mid', delay:.2, at:5 },
  );
  const [picture] = storyPictures([turn]);
  const [audio] = storyAudioWithOutro([turn]);
  assert.equal(picture.hits[0].cue.start, 13.9);
  assert.equal(audio.shots[0].delay, picture.hits[0].cue.start);
  assert.equal(cueTime(turn, turn.cues![0]), 2);
});

test('temporary cast changes start with their own fade and only hold following cues', () => {
  const turn = row(
    { kind:'scene', plane:'m', frame:{ m:'one.png' }, duration:2, at:1, block:true },
    { kind:'tableau', m:'one.png', duration:2, at:1 },
    { kind:'sound', key:'bell', at:3 },
  );
  assert.equal(cueTime(turn, turn.cues![1]), 1);
  assert.equal(cueTime(turn, turn.cues![2]), 5);
});

test('non-looping systems finish, looping layers survive seeks and each travel has its own end point', () => {
  assert.deepEqual(particleTiming('impact','fist_hit_01'), { duration:.7333, loop:false, delay:.1333, lifetime:.6 });
  const [start, still, clear] = storyPictures([
    row({ kind:'ambient', motif:'sheepshow', layer:1 },
      { kind:'ambient', motif:'darkcloud_thunder', layer:2, y:140, yTo:-140, moveTime:25 }),
    row(), row({ kind:'ambient', layer:2, at:2, duration:.7 }),
  ]);
  assert.equal(start.passing[0].cue.motif, 'sheepshow');
  assert.equal(still.ambient.length, 1);
  assert.equal(still.passing.length, 0);
  assert.equal(still.ambient[0].cue.moveTime, 25);
  assert.equal(still.ambient[0].cue.yTo, -140);
  assert.equal(clear.ambient.length, 0);
  assert.equal(clear.passing[0].fadeOut, .7);
  assert.equal(clear.passing[0].until, 2.7);
});

test('a paired relative whole-cast jump holds its displacement before returning to rest', () => {
  const [stage] = storyPictures([row(
    { kind:'actor', action:'jump', groupJump:true, y:-75, power:0, duration:.1, block:true },
    { kind:'fade', duration:.1, opacity:.3 },
    { kind:'actor', action:'jump', groupJump:true, y:75, power:5, duration:.5, block:true },
  )]);
  const { duration, frames } = castJumpFrames(stage.groupJumps);
  assert.equal(duration, .7);
  assert.equal(frames[2].translate, frames[3].translate);
  assert.equal(frames.at(-1)?.translate, '0% 0%');
});

test('curtain opacity, gradient, and a delayed reset are animated but no edge is restored on a seek', () => {
  const [first, next] = storyPictures([row(
    { kind:'curtain', direction:2, amount:.3, opacity:.5, gradient:false, duration:0 },
    { kind:'curtain', direction:2, amount:.6, opacity:1, duration:3, at:2 },
    { kind:'curtain', at:6, duration:.5 },
  ), row()]);
  assert.equal(first.edges[0].until, 2);
  assert.equal(first.edges[1].opacityFrom, .5);
  assert.equal(first.edges[1].gradient, false);
  assert.equal(first.edges[2].amountFrom, .6);
  assert.deepEqual(first.curtains, []);
  assert.deepEqual(next.edges, []);
});

test('visual endings enter one independent audio frame and leave plain cuts or cleanup immediately', () => {
  const close:StoryCue = { kind:'fade', opacity:1, duration:2, at:2 };
  const cues:StoryCue[] = [
    { kind:'actor', action:'move', slot:'m', x:180, duration:1 },
    { kind:'actor', action:'jump', slot:'l', duration:.3 },
    { kind:'scene', plane:'cast', frame:{ m:'one.png' }, duration:2 },
    { kind:'tableau', m:'one.png', at:1, duration:1 }, { kind:'pan', duration:40, zoom:1.3 },
    { kind:'curtain', direction:0, amount:.4, duration:.7 },
    { kind:'filter', effect:'grayscale', amount:1, duration:2 },
    { kind:'focus', target:'char', amount:1, duration:2 },
    { kind:'panel', group:'imgeffect', id:'0', motif:'rain' },
    { kind:'fade', opacity:1, duration:1, color:'#ffffff' },
  ];
  for (const action of cues) {
    const line = last(action, { kind:'sound', key:'shot', at:1 }, close);
    const ending = storyEnding(line);
    assert.ok(ending, action.kind);
    const audio = storyAudioWithOutro([line]);
    assert.equal(audio.length, 2);
    assert.equal(audio[0].shots.length, 0);
    assert.equal(audio[1].shots.length, 1);
    assert.equal(audio[1].shots[0].delay, cueTime(ending, ending.cues![1]));
  }
  assert.equal(endingSeconds(storyEnding(last(cues[4], close))!), 4);
  assert.equal(storyEnding(last(close, { kind:'scene', plane:'cast', frame:{} },
    { kind:'filter', effect:'grayscale', amount:0, duration:0, at:2 },
    { kind:'shake', duration:0, at:2 }, { kind:'panel', group:'imgeffect', id:'*', clear:true })), undefined);
});

test('impacts drawn after blackout play to the measured tail, muted sound alone cannot add a wait', () => {
  const ending = storyEnding(last(
    { kind:'fade', opacity:1, duration:.2 },
    { kind:'impact', motif:'spark_01_mid', delay:.28 },
    { kind:'sound', key:'ring', at:2 },
    { kind:'stopMusic', fade:10, at:2 },
  ))!;
  assert.equal(endingSeconds(ending), 1.48);
  assert.equal(endingSeconds(ending, new Map([['ring',1.25]])), 3.45);
});
