import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { StoryAudioCue, StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { checkProjection, readDirective } from '../audits/story-command-coverage';
import { summarizeDefaults, timingDefault } from '../audits/story-command-defaults';
import { playerEvidence } from '../audits/story-command-evidence';
import { finalFields, keepFinalFields, panelTarget, playClock, reviewPlayback, verifyBlank, verifyNoOp } from '../audits/story-command-playback';
import { audioEvidence, originalIssues, reconcile, type Occurrence, type Place } from '../audits/story-command-reconciliation';

const sounds = new Map([['hit','hit'],['score','score']]);
const line = (...cues:StoryCue[]):StoryLine => ({ kind:'narration', text:'Test', cues });
const place = (projected:StoryCue, start = 0):Place => ({ lane:'turn', index:0, projected, start });
const after = (cue:StoryCue):Occurrence['after'] => ({ disposition:'mapped', reasons:[], index:0, projection:'cue', cue });

test('a visual duration and a script hold are independent, including the closing trigger lane', () => {
  const fade = { kind:'fade', duration:40, opacity:1, block:false } as const;
  const next = { kind:'panel', group:'trigger', trigger:'home', id:'1', target:'home' } as const;
  const probe = (command:string, action:StoryCue) => {
    const turn = { ...line(), endCues:[action,next] };
    return timingDefault('fixture/0:1', readDirective(command), { ...place(action), lane:'outro' }, [turn]);
  };
  const unblocked = probe('[Blocker(fadetime=40)]', fade)!;
  assert.equal(unblocked.expected.wait, 0);
  assert.equal(unblocked.duration, 40);
  assert.throws(() => probe('[Blocker(fadetime=40)]', { ...fade, block:true }), /hold/);
  const implicit = { kind:'fade', duration:.4, opacity:1 } as const;
  const blocked = probe('[Blocker(block=true)]', implicit)!;
  assert.equal(blocked.expected.wait, .4);
  assert.throws(() => probe('[Blocker(block=true)]', { ...implicit, block:false }), /hold/);
  assert.throws(() => probe('[Blocker(block=true)]', { ...implicit, duration:0 }), /duration/);
  assert.throws(() => probe('[Blocker(block=true)]', { ...implicit, opacity:0 }), /opacity/);
  assert.equal(probe('[Blocker(fadetime=0,block=true)]', { ...implicit, duration:0 }), undefined);
  assert.equal(probe('[Blocker(fadetime=,block=true)]', implicit), undefined);
  const reveal = { kind:'fade', opacity:0, duration:0 } as const;
  verifyBlank('instantReveal', after(reveal), [line(reveal)]);
  const omitted = { kind:'fade', opacity:0 } as const;
  assert.throws(() => verifyBlank('instantReveal', after(omitted), [line(omitted)]), /explicit instant reveal/);
});

test('focus and pan settle immediately while curtain and camera transitions retain distinct clocks', () => {
  const probe = (command:string, action:StoryCue) => timingDefault('fixture/0:1',
    readDirective(command), place(action), [line(action)])!;
  const focus = { kind:'focus', target:'bg', amount:1, duration:0 } as const;
  assert.equal(probe('[Focusout(type="bg",to=1,block=true)]', focus).duration, 0);
  assert.throws(() => probe('[Focusout(to=1)]', { ...focus, duration:undefined }), /duration/);
  for (const command of ['[ImageTween(block=true)]','[BackgroundTween]']) {
    assert.equal(probe(command, { kind:'pan', duration:0 }).expected.wait, 0);
    assert.throws(() => probe(command, { kind:'pan' }), /duration/);
  }
  const curtain = { kind:'curtain', duration:.4 } as const;
  assert.equal(probe('[Curtain]', curtain).expected.wait, 0);
  assert.throws(() => probe('[Curtain]', { ...curtain, block:true }), /hold/);
  const grayscale = probe('[CameraEffect(effect="Grayscale")]', { kind:'filter', effect:'grayscale' });
  const inverted = probe('[CameraEffect(effect="Colorinverse",keep=true)]', { kind:'filter', effect:'colorinverse', amount:1 });
  assert.deepEqual([inverted.expected.sec, inverted.duration, inverted.hold, inverted.visual?.duration], [0,0,0,0]);
  assert.throws(() => probe('[CameraEffect(effect="Colorinverse")]', { kind:'filter', effect:'grayscale' }), /filter/);
  const summary = summarizeDefaults([grayscale, inverted]);
  assert.deepEqual([summary.matched, summary.reviewed, summary.instant], [2,2,['fixture/0:1']]);
  assert.equal(summary.referenceDigest, summary.readerDigest);
});

test('rapid inversion eases only the tint track and a full second separates instant changes', () => {
  const on = { kind:'filter', effect:'colorinverse', at:2, amount:1 } as const;
  const off = { ...on, at:2.03, amount:0 } as const;
  const enter = readDirective('[CameraEffect(effect="Colorinverse",keep=true)]');
  const exit = readDirective('[CameraEffect(effect="Colorinverse",keep=false)]');
  const lines = [line(on,off)];
  const first = timingDefault('fixture/0:1', enter, place(on, on.at), lines)!;
  const second = timingDefault('fixture/0:2', exit, place(off, off.at), lines)!;
  assert.deepEqual([first.duration, second.duration, first.hold, second.hold], [0,0,0,0]);
  assert.deepEqual([first.visual?.duration, second.visual?.duration], [.4,.4]);
  assert(second.visual && second.visual.from > 0 && second.visual.from < .2 && second.visual.to === 0);
  const summary = summarizeDefaults([first,second]);
  assert.deepEqual(summary.smoothed, ['fixture/0:1','fixture/0:2']);
  assert.equal(summary.readerDigest, summary.referenceDigest);
  const slow = { ...off, at:3 };
  const later = timingDefault('fixture/0:2', exit, place(slow, slow.at), [line(on,slow)])!;
  assert.deepEqual(later.visual, { loc:'fixture/0:2', start:3, duration:0, from:1, to:0 });
  const wrong = { ...on, duration:.4 };
  assert.throws(() => timingDefault('fixture/0:1', enter, place(wrong,2), [line(wrong)]), /command duration/);
  assert.throws(() => timingDefault('fixture/0:1', exit, place(on,2), lines), /tint transition/);
  assert.throws(() => timingDefault('fixture/0:1', enter, place(on,2.4), lines), /tint transition/);
});

test('a late shot leaves a following visual, blocking stop and dialogue on their own clocks', () => {
  const shot:StoryAudioCue = { kind:'sound', key:'hit', delay:2, volume:.4, channel:'r', at:1 };
  const duplicate = { ...shot };
  const row = line({ kind:'fade', duration:.5 }, shot, duplicate,
    { kind:'shake', duration:.2, at:1 }, { kind:'stopSound', channel:'wind', fade:.75, at:1.5, block:true });
  const point = place(shot, 3.5);
  const audio = audioEvidence([row], point);
  const command = '[PlaySound(key="$hit",channel="R",volume=0.4,delay=2,block=true)]';
  const source = readDirective(command);
  assert.equal(audio.simultaneous, 2);
  assert.deepEqual(playClock(source, [row], point, audio, sounds),
    { next:{ kind:'shake', at:1.5 }, showAt:2.75, following:3 });
  const occurrence:Occurrence = { location:'fixture/1:2', path:'fixture', line:command,
    before:originalIssues(source)!, after:{ ...after(shot), audio } };
  const review = reviewPlayback(occurrence, source, undefined, [row], point, sounds, raw => {
    assert.equal(raw, '[PlaySound(key="$hit",channel="R",volume=0.4,delay=2)]');
  });
  assert.equal(review.basis, 'unusedPlayBlock');
  for (const change of [{ block:true as const }, { key:'other' }, { delay:0 }, { volume:.5 }, { loop:true }, { channel:'l' }]) {
    const changed = { ...shot, ...change };
    assert.throws(() => playClock(source, [line(changed)], place(changed), audio, sounds), /differs from its source/);
  }
  for (const change of [{ at:1.5 }, { target:'loop' as const }, { volume:0 }, { key:'other' }]) {
    assert.throws(() => playClock(source, [row], point, { ...audio, ...change }, sounds), /scheduled play/);
  }
  assert.throws(() => playClock(source, [row], point, audio, new Map()), /audio alias/);
  assert.throws(() => reviewPlayback(occurrence, source, undefined, [row], point, sounds, () => {
    throw Error('Raw replay inserted a wait');
  }), /inserted a wait/);
});

test('one music loop can precede immediate text and a closing hit can precede a later cut', () => {
  const score = { kind:'music', key:'score', loop:true, volume:.6 } as const;
  const rows = [line(score), line()];
  const source = readDirective('[PlayMusic(key="$score",volume=0.6,block=true)]');
  const audio = audioEvidence(rows, place(score));
  assert.equal(audio.target, 'loop');
  assert.deepEqual(playClock(source, rows, place(score), audio, sounds).next, { kind:'text', at:0 });
  const hit = { kind:'sound', key:'hit' } as const;
  const closing:StoryLine[] = [{ ...line(), endCues:[hit,{ kind:'shake', x:4, duration:.5, at:2 }] }];
  const point = { ...place(hit), lane:'outro' } as const;
  const check = () => playClock(readDirective('[PlaySound(key="$hit",block=true)]'), closing, point,
    audioEvidence(closing, point), sounds);
  assert.deepEqual(check(), { next:{ kind:'shake', at:2 }, showAt:undefined, following:1 });
  closing.push(line());
  assert.throws(check, /closing cue/);
});

test('the 183-case baseline excludes earlier gain corrections and contextual inferences', () => {
  const shot = { kind:'sound', key:'hit' } as const;
  const audio = audioEvidence([line(shot)], place(shot));
  const command = '[PlaySound(key="$hit",block=true)]';
  const row:Occurrence = { location:'fixture/1:2', path:'fixture', line:command,
    before:originalIssues(readDirective(command))!, after:{ ...after(shot), audio, lane:'turn', start:0 } };
  row.review = reviewPlayback(row, readDirective(command), undefined, [line(shot)], place(shot), sounds, () => {});
  const review = reconcile([row]).secondPass;
  assert.deepEqual(review.prior, { partial:1 });
  assert.deepEqual(review.follows, { text:1 });
  row.review.readerId++;
  assert.notEqual(reconcile([row]).secondPass.sourceDigest, review.sourceDigest);
  row.location = 'act16d5/8:378';
  assert.throws(() => reconcile([row]), /Misidentified prior case/);
  row.location = 'fixture/1:2';
  row.before.reasons = ['limitedLevel.playsound'];
  assert.throws(() => reconcile([row]), /Misidentified prior case/);
});

test('only final duplicate values reach the printed subtitle, actor and music lane', () => {
  const raw = '[Subtitle(text="x=20, y=19", x=1,y=5, x=3, y=2, size=24)]';
  const source = readDirective(raw);
  assert.equal(keepFinalFields(raw, source), '[Subtitle(text="x=20, y=19", x=3, y=2, size=24)]');
  const overlay = { kind:'subtitle', x:3, y:2 } as const;
  const print:Occurrence['after'] = { disposition:'mapped', reasons:[], projection:'text', index:0, overlay };
  assert.deepEqual(finalFields(source, print, [{ ...line(), stageText:[overlay] }], sounds), { x:'3', y:'2' });
  assert.throws(() => finalFields(source, print, [{ ...line(), stageText:[{ ...overlay, x:1 }] }], sounds), /subtitle/);
  const actor = { kind:'actor', duration:0 } as const;
  const duration = readDirective('[CharSlot(slot="m",duration=1,duration=0)]');
  assert.deepEqual(finalFields(duration, after(actor), [line(actor)], sounds), { duration:'0' });
  const first = { ...actor, duration:1 };
  assert.throws(() => finalFields(duration, after(first), [line(first)], sounds), /final duration/);
  const command = '[PlayMusic(key="$intro", key="$score",volume=0.6)]';
  const music = readDirective(command);
  assert.equal(keepFinalFields(command, music), '[PlayMusic( key="$score",volume=0.6)]');
  const score = { kind:'music', key:'score', loop:true, volume:.6 } as const;
  const audio = audioEvidence([line(score)], place(score));
  finalFields(music, { ...after(score), audio }, [line(score)], sounds);
  assert.throws(() => finalFields(music, { ...after(score), audio:{ ...audio, intro:'intro' } }, [line(score)], sounds), /invented intro/);
});

test('an ignored instruction can neither emit a cue nor erase the neighboring shield shake', () => {
  const command = '[CameraShake(duration=,xstrength=0,ystrength=0,vibrato=0,randomness=0,block=false)]';
  const source = readDirective(command);
  const item = { command, repair:'emptyShake', ignored:true };
  const location = 'act15d0/15:357';
  assert.equal(checkProjection(source, item, false, undefined, location), 'ignored');
  assert.throws(() => checkProjection(source, item, false, undefined, 'act15d0/15:358'), /ignored command/);
  assert.throws(() => checkProjection(source, { ...item, at:1 }, false, undefined, location), /ignored command/);
  assert.throws(() => checkProjection(source, { ...item, cue:{ kind:'shake' } }, false, undefined, location), /ignored command/);
  const ignored:Occurrence['after'] = { index:0, disposition:'ignored', projection:'ignored', reasons:[] };
  const shield = { kind:'shake', duration:.5, x:50, y:50 } as const;
  const inspect = (row:StoryLine) => verifyNoOp(location, item.repair, source, ignored, [row]);
  assert.deepEqual(inspect(line(shield)), { contextOnly:true, showAt:0 });
  assert.throws(() => inspect(line(shield, { kind:'shake', x:0, y:0 })), /masked/);
  assert.throws(() => inspect(line()), /masked/);
  const wait = { ...ignored, projection:'delay', command:'[delay(time=0)]' };
  const expected = readDirective('[Delay(time=-0.5)]');
  const blocking = line({ kind:'fade', duration:1 });
  assert.equal(verifyNoOp('fixture', 'negativeDelay', expected, wait, [blocking]).showAt, 1);
  assert.throws(() => verifyNoOp('fixture', 'bareDelay', expected, wait, [blocking]), /zero wait/);
  assert.throws(() => verifyNoOp('fixture', 'negativeDelay', expected, { ...wait, command:'[delay(time=1)]' }, [blocking]), /zero wait/);
});

test('an inferred horizontal move preserves its authored x and leaves the vertical axis alone', () => {
  const move = { kind:'actor', action:'move', relative:true, x:100 } as const;
  verifyBlank('horizontalMove', after(move), [line(move)]);
  const changed = { ...move, y:0 };
  assert.throws(() => verifyBlank('horizontalMove', after(changed), [line(changed)]), /vertical/);
  assert.throws(() => verifyBlank('generic', after(move), [line(move)]), /Unreviewed/);
});

test('combined battle and tutorial require both targets on the last reachable line', () => {
  const battle = { kind:'panel', group:'trigger', id:'1', trigger:'battle', target:'guide_01' } as const;
  const tutorial = { ...battle, trigger:'tutorial', target:'battle_start' } as const;
  const ending = { ...line(), endCues:[battle, tutorial] };
  const point = { ...place(battle), lane:'outro' } as const;
  assert.deepEqual(panelTarget([ending], point), { kind:'action', target:'guide_01' });
  assert.throws(() => panelTarget([{ ...ending, endCues:[battle] }], point), /group/);
  assert.throws(() => panelTarget([ending,line()], point), /Unreachable/);
  assert.throws(() => panelTarget([ending], { ...point, start:1 }), /Unreachable/);
});

test('player proof must match each source location, browser and delivery mode and its underlying artifact', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-evidence-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const file = path.join(dir,'playback.json');
  const line = '[Video(res="video/01.mp4")]';
  const occurrence:Occurrence = { location:'main_8/36:342', path:'fixture', line, before:originalIssues(readDirective(line))!,
    after:{ disposition:'gated', reasons:[], projection:'cue', index:120, lane:'turn', start:1 },
    review:{ prior:'partial', readerId:120, playback:'gated', basis:'privateMedia', panel:{ kind:'film', target:'01' } } };
  const review = reconcile([occurrence]);
  assert.equal(playerEvidence(review).verified, false);
  const rows = ['chromium','webkit'].flatMap(engine => ['standard','local'].map(mode => ({
    engine, mode, location:occurrence.location, section:'main_8/36', index:120, kind:'film',
    passed:true, target:'01', observation:'Observed film or fallback', evidence:engine + '-' + mode + '.json',
  })));
  const artifacts = rows.map(row => ({
    ...row, path:'fixture', start:1, lane:'turn', behavior:row.mode === 'local' ? 'video' : 'caption',
    measurement:{ at:1, ms:1050, phase:'turn', ...(row.mode === 'local'
      ? { width:1280, height:720, duration:12, paused:true, muted:true, controls:true, advanced:true, resumed:1.5 }
      : { text:'A pause', rect:{ width:120, height:25 } }) },
  }));
  function inspect(entries = rows, sourceDigest = review.sourceDigest, standardRequests = 0) {
    fs.writeFileSync(file, JSON.stringify({ schema:1, rows:entries, sourceDigest }));
    for (const artifact of artifacts) {
      const { engine, mode, evidence } = artifact;
      fs.writeFileSync(path.join(dir,evidence), JSON.stringify({ schema:1, sourceDigest, engine, mode,
        privateRequests:mode === 'local' ? 1 : standardRequests, rows:[artifact] }));
    }
    return playerEvidence(review, file);
  }
  assert.equal(inspect().verified, true);
  // The same locations and source digest are insufficient once these
  // commands ship. A localhost picker cannot prove package playback.
  const approved = structuredClone(occurrence);
  approved.after.disposition = 'mapped';
  approved.review!.basis = 'approvedMedia';
  approved.review!.playback = 'scheduled';
  const packaged = reconcile([approved]);
  assert.equal(packaged.sourceDigest,review.sourceDigest);
  assert.throws(() => playerEvidence(packaged,file), /Unverified player case/);
  const mapped = rows.map(row => ({ ...row, mode:row.mode === 'local' ? 'package' : 'missing' }));
  fs.writeFileSync(file, JSON.stringify({ schema:1, rows:mapped, sourceDigest:review.sourceDigest }));
  assert.throws(() => playerEvidence(packaged,file), /motion revision/);
  assert.throws(() => inspect(rows,'stale'), /revision/);
  assert.throws(() => inspect(rows,review.sourceDigest,1), /media access/);
  assert.throws(() => inspect(rows.slice(1)), /Missing player case/);
  assert.throws(() => inspect([...rows, rows[0]]), /Duplicate/);
  assert.throws(() => inspect([{ ...rows[0], index:121 }]), /target/);
  assert.throws(() => inspect([{ ...rows[0], target:'02' }]), /target/);
  assert.throws(() => inspect([{ ...rows[0], engine:'other' }]), /Unverified/);
  const film = artifacts[1].measurement;
  assert('advanced' in film);
  film.advanced = false;
  assert.throws(() => inspect(), /failed playback/);
  film.advanced = true;
  film.ms = 500;
  assert.throws(() => inspect(), /Incorrect film timing/);
  film.ms = 1050;
  artifacts[0].lane = 'outro';
  assert.throws(() => inspect(), /inconsistent browser/);
  artifacts[0].lane = 'turn';
  artifacts[0].behavior = 'video';
  assert.throws(() => inspect(), /Wrong delivery/);
  artifacts[0].passed = false;
  assert.throws(() => inspect(), /inconsistent browser/);
});
