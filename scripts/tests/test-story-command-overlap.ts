import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import { checkProjection, readDirective } from '../audits/story-command-coverage';
import { checkOverlap, referenceClock, restoreHolds, sectionClocks, type Overlap } from '../audits/story-command-overlap';
import type { Occurrence } from '../audits/story-command-reconciliation';

const character = '[Character(name="actor",fadetime=1,block=true)]';
const full:Overlap = { basis:'full', field:'fadetime', seconds:1, wait:1, clear:false };
const scene:StoryCue = { kind:'scene', plane:'cast', duration:1, frame:{ m:'actor.png' } };
const speech = (cues:StoryCue[], textAt=1):StoryLine => ({ kind:'dialogue', text:'here', cues, textAt });
function check(command:string, overlap:Overlap, line:StoryLine, next='[Delay(time=1)]', following='', n=0) {
  const cue = line.cues![n];
  return checkOverlap('test/0:1',readDirective(command),overlap,
    { index:0, lane:'turn', projected:cue, start:cueTime(line,cue) },[line],next,following,readDirective);
}

test('overlap preserves the duration and explicit wait, including simultaneous audio and cast', () => {
  const portrait:StoryCue = { kind:'tableau', at:0, duration:1, m:'actor.png' };
  const sound:StoryCue = { kind:'sound', key:'hit', at:1, delay:.2, volume:1.5 };
  const row = speech([scene,portrait,sound]);
  const motion = check(character,full,row);
  const { prior, shifts } = restoreHolds(row,[motion]);
  assert.deepEqual(shifts,[{ n:2, kind:'sound', before:2.2, after:1.2, audio:true }]);
  assert.equal(dialogueTiming(prior)?.showAt,2);
  assert.equal(dialogueTiming(row)?.showAt,1);
  assert.deepEqual(row.cues,[scene,portrait,sound]);
  assert.throws(() => restoreHolds(row,[motion,motion]),/Duplicate/);
  assert.throws(() => check(character,full,speech([{ ...scene, block:true }])),/duration or hold/);
  assert.throws(() => check(character,full,speech([{ ...scene, duration:.5 }])),/duration or hold/);
  assert.throws(() => check(character,full,speech([scene],.8)),/lost the explicit wait/);
  assert.throws(() => check(character,full,row,'// pause','[Delay(time=1)]'),/adjacent/);
  assert.throws(() => check(character,full,speech([{ kind:'actor', duration:2 },scene]),undefined,'',1),/prior actor/);
});

test('partial waits require a named speaker and actor, isolated sounds must be immediate', () => {
  const partial:Overlap = { ...full, basis:'speaking', wait:.5 };
  const delay = '[Delay(time=.5)]', line = '[name="Speaker"]here';
  assert.equal(check(character,partial,speech([scene],.5),delay,line).basis,'speaking');
  assert.throws(() => check(character,partial,speech([scene],.5),delay,'[Character()]'),/speech/);
  assert.throws(() => check(character,partial,speech([{ ...scene, frame:{} }]),delay,line),/speech/);
  assert.throws(() => check(character,{ ...full, wait:.5 },speech([scene]),delay,line),/cover motion/);
  const sound:StoryCue = { kind:'sound', key:'hit' };
  const shot = (cue:StoryCue, text='[PlaySound(key="hit")]') =>
    check(character,{ ...full, basis:'audio' },speech([scene,cue]),text,'[Delay(time=1)]');
  assert.equal(shot(sound).basis,'audio');
  assert.throws(() => shot({ ...sound, delay:.1 }),/concurrent sound/);
  assert.throws(() => shot({ ...sound, loop:true }),/concurrent sound/);
  assert.throws(() => shot(sound,'[PlaySound(key="hit",fadeTime=.4)]'),/concurrent sound/);
});

test('a clear under a blocking black cover, and a timed dialog with its own wait, preserve both actions', () => {
  const clear = '[Character(fadetime=1,block=true)]';
  const fade:StoryCue = { kind:'fade', opacity:1, duration:1.5 };
  const cover = (cue:StoryCue) => check(clear,{ ...full, basis:'opaque', clear:true, wait:1.5 },
    speech([{ ...scene, frame:{} },cue],0),'[Blocker(a=1,fadetime=1.5,block=true)]');
  assert.equal(cover(fade).wait,1.5);
  assert.throws(() => cover({ ...fade, opacity:.9 }),/cover/);
  assert.throws(() => cover({ ...fade, block:false }),/cover/);
  const command = '[Dialog(fadetime=1,block=true)]';
  const dialog:StoryCue = { kind:'dialog', duration:1 };
  const project = (overlap?:Overlap) => checkProjection(readDirective(command),{ command, cue:dialog, overlap });
  assert.equal(project(full),'cue');
  assert.throws(() => project(),/dialog.timing/);
  assert.throws(() => project({ ...full, wait:.5 }),/dialog.overlap/);
  assert.equal(check(command,full,speech([dialog])).basis,'full');
});

test('a named unfinished slot needs the paired scene and the source end flag', () => {
  const command = '[CharSlot(slot="left",name="actor",duration=1,isblock=true,end=false)]';
  const cast:StoryCue = { kind:'scene', plane:'l', frame:{ l:'actor.png' }, end:false };
  const move:StoryCue = { kind:'actor', slot:'l', duration:1, end:false };
  const slot = (raw:string, cue:StoryCue) => check(raw,
    { basis:'slot', field:'duration', seconds:1, wait:0 },speech([cue,move],0),'','',1);
  assert.equal(slot(command,cast).basis,'slot');
  assert.throws(() => slot(command.replace('end=false','end=true'),cast),/slot/);
  assert.throws(() => slot(command.replace('name="actor",',''),cast),/slot/);
  assert.throws(() => slot(command.replace('end=false','end=false,delay=1'),cast),/fields/);
  assert.throws(() => slot(command,{ ...cast, plane:'r' }),/slot/);
});

test('choice markers can insert cues ahead of a shared motion on the reachable route', () => {
  const answer = speech([scene,{ kind:'sound', key:'hit', at:1 }]);
  const rows:StoryLine[] = [
    { kind:'choice', text:'', decision:[{ label:'a', value:'1' },{ label:'b', value:'2' }] },
    { kind:'choice', text:'', branch:{ decision:0, values:['2'] }, cues:[{ kind:'sound', key:'before' }] },
    answer,
  ];
  const motion = { ...check(character,full,answer), index:2 };
  const result = sectionClocks('test/0', rows, [motion], []);
  assert.deepEqual(result.changes[0].shifts,[{ n:2, kind:'sound', before:2, after:1, audio:true }]);
});

test('the closing clock is independent and only the reviewed 300 ms transition can be set aside', () => {
  const mask:StoryCue = { kind:'fade', opacity:1, color:'#000000', duration:.3 };
  const row:Occurrence = { location:'act17side/3:578', path:'fixture', line:'[Blocker(a=,fadetime=.3)]',
    before:{ disposition:'partial', reasons:['blank.blocker.a'] },
    after:{ disposition:'inferred', projection:'cue', reasons:[], index:0, lane:'turn', cue:mask },
    review:{ basis:'inferredDefault', prior:'partial', playback:'scheduled', readerId:0 } };
  const spoken = speech([mask],.55);
  assert.equal(referenceClock(spoken),.85);
  assert.equal(referenceClock(spoken,row),.55);
  assert.throws(() => referenceClock(spoken,{ ...row, location:'test/0:1' }),/transition/);
  const outro:Occurrence = { ...row, location:'test/0:3', after:{ ...row.after, lane:'outro' } };
  const ending = (last:StoryCue) => sectionClocks('test/0',[{ ...spoken, endCues:[last] }],[],[outro]);
  assert.equal(ending({ kind:'scene', plane:'cast', at:5 }).contexts[0].after,5);
  assert.throws(() => ending(mask),/Trailing hold/);
});
