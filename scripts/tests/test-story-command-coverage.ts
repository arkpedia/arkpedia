import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProjection, readDirective, verifyCoverage, verifyOmission, verifyPackage, verifySandboxSections } from '../audits/story-command-coverage';
import { summarizeDefaults } from '../audits/story-command-defaults';
import { summarizeClocks } from '../audits/story-command-overlap';
import { audioEvidence, originalIssues, reconcile, waitEvidence, type Occurrence } from '../audits/story-command-reconciliation';
import { pinnedStoryCues, restoreStoryCues, verifyStoryAudio } from '../../lib/story/storyAudioCorrections';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import { parseNativeStory, type StoryCue, type StoryLine } from '../../lib/story/nativeStory';
import type { VisualCues } from '../../lib/story/storyRowKey';
import { castFocusWindows, dimPortrait, endingSeconds, storyEnding, storyPictures } from '../../lib/story/storyPicture';

function projection(command:string, cue?:StoryCue) {
  return checkProjection(readDirective(command), { command, cue });
}

test('the offline audit distinguishes metadata, script, and unknown fields including bare and nested values', () => {
  assert.equal(projection('[HEADER(key="test, foo=bar", is_skippable=true)]'), 'metadata');
  assert.equal(projection('[name="Narrator"] [unknown] speaker = "caption"'), 'text');
  assert.equal(projection("[name='Narrator'] hello"), 'restoredDialogue');
  assert.equal(projection('[name="Narrator",delay=0.1] hello'), 'restoredDialogue');
  assert.equal(projection('[Dialog]'), 'metadata');
  assert.equal(projection('[Delay(time=1.5)]'), 'delay');
  assert.equal(projection('[Delay(time=-1)]'), 'unspecifiedWait');
  assert.equal(projection('[SoundVolume(channel="rain",fadetime=2)]'), 'unspecifiedVolume');
  assert.equal(projection('[CharSlot(focus="r")]'), 'focusState');
  assert.equal(projection('[Decision(options="first, later=0;last", values="1;2")]'), 'branch');
  assert.throws(() => projection('[Unreviewed]'), /Unreviewed command/);
  assert.throws(() => projection('[Delay(time=1, typo=2)]'), /Unreviewed field/);
  assert.throws(() => projection('[Delay(time:1)]'), /Unparsed/);
  assert.throws(() => projection('[Delay(time="2]'), /Unclosed/);
  assert.throws(() => projection('[__proto__]'), /Unreviewed/);
  assert.deepEqual(readDirective('[Delay(time=1,time=2)]').conflict, ['time']);
  assert.deepEqual(readDirective('[Blocker(a=,fadetime=)]').empty, ['a','fadetime']);
  assert.doesNotThrow(() => verifyOmission('unspecifiedVolume', 'act38side/16:91'));
  assert.throws(() => verifyOmission('unspecifiedVolume', 'act38side/16:92'), /New ignored/);
  assert.throws(() => verifyOmission('unreviewed', 'act38side/16:91'), /New ignored/);
});

test('a change in ignored locations fails the gate even when all section and media counts still match', () => {
  const result = { sections:1981, rows:411500, pinnedRows:411478, directives:1020182, dispositionDigest:'unreviewed',
    chapters:471, commands:{}, totals:{}, scriptDigest:'unreviewed', reconciliation:reconcile([]), repairs:[], defaults:summarizeDefaults([]),
    legacyTiming:summarizeClocks([]),
    media:{ illustrations:15, entryRanges:13, geometryChanges:2, inlineVideos:5, warp:7, battle:1, tutorial:1, home:1 } };
  assert.throws(() => verifyCoverage(result), /changed command dispositions/);
});

test('the fresh archive accepts only the seven direct, enabled sandbox scripts in source order', () => {
  const root = 'Obt/SandboxPerm/sandbox_2/';
  const ids = ['entry','ending_1','ending_2','ending_3','ending_4','xb2smy','xb2amy']
    .map(name => root + 'sandbox_2_' + name);
  const sections = ids.map((id,index) => ({ index, path:id.toLowerCase() }));
  const table = Object.fromEntries(ids.map(id => [id, { id, disabled:false, trigger:{ type:'CUSTOM_OPERATION' } }]));
  const guide = root + 'UIAVG/guide';
  table[guide] = { id:guide, disabled:false, trigger:{ type:'GUIDE' } };
  assert.doesNotThrow(() => verifySandboxSections(sections, table));
  assert.throws(() => verifySandboxSections(sections.slice(0,6), table), /sandbox section/);
  assert.throws(() => verifySandboxSections([...sections.slice(0,6), { index:6, path:guide.toLowerCase() }], table),
    /sandbox section/);
  const swapped = sections.map(s => ({ ...s }));
  [swapped[5].path, swapped[6].path] = [sections[6].path, sections[5].path];
  assert.throws(() => verifySandboxSections(swapped, table), /sandbox section/);
  table[ids[0]].trigger.type = 'GUIDE';
  assert.throws(() => verifySandboxSections(sections, table), /Unreviewed sandbox entry/);
  table[ids[0]].trigger.type = 'CUSTOM_OPERATION';
  table[ids[0]].disabled = true;
  assert.throws(() => verifySandboxSections(sections, table), /Unreviewed sandbox entry/);
  delete table[ids[0]];
  assert.throws(() => verifySandboxSections(sections.slice(1), table), /sandbox source inventory/);
});

test('one before-and-after record survives two conflicting fields and a normalization', () => {
  const line = '[Image(image="test",x=5,y=2,X=7,Y=-3)]';
  const before = originalIssues(readDirective(line))!;
  assert.deepEqual(before, { disposition:'partial', reasons:['conflict.image.x','conflict.image.y'],
    values:{ x:['5','7'], y:['2','-3'] } });
  assert.equal(originalIssues(readDirective('[Image(image="test",x=5,x=5)]')), undefined);
  assert.deepEqual(readDirective('[Blocker(a=, a=1,a=0)]').duplicates.a, ['','1','0']);
  const row:Occurrence = { location:'fixture/1:2', path:'fixture', line, before,
    after:{ disposition:'inferred', reasons:['repair.crop'], projection:'stage',
      command:'[Image(image="test",x=7,y=-3)]', cue:{ kind:'scene', plane:'backdrop' } } };
  const report = reconcile([row]);
  assert.deepEqual(report.before, { partial:1 });
  assert.deepEqual(report.after, { inferred:1 });
  assert.deepEqual(report.byIssue, { conflict:{ inferred:1 } });
  assert.deepEqual(report.overlaps, ['fixture/1:2']);
  assert.throws(() => reconcile([row,row]), /Duplicate source/);
  const modified = reconcile([{ ...row, line:line.replace('x=5','x=4') }]);
  assert.notEqual(modified.sourceDigest, report.sourceDigest);
  const moved = reconcile([{ ...row, after:{ ...row.after, index:10 } }]);
  assert.equal(moved.sourceDigest, report.sourceDigest);
  assert.notEqual(moved.resultDigest, report.resultDigest);
});

test('missing waits and levels, empty values, client actions, gated assets and clip holds stay distinct', () => {
  const issue = (line:string) => originalIssues(readDirective(line));
  assert.deepEqual(issue('[Delay]')?.values, { time:[] });
  assert.deepEqual(issue('[Delay(time=-0.5)]')?.values, { time:['-0.5'] });
  assert.deepEqual(issue('[SoundVolume(channel="x")]')?.values, { volume:[] });
  assert.deepEqual(issue('[Blocker(a=)]')?.values, { a:[''] });
  assert.deepEqual(issue('[Tutorial(waitForSignal="start")]')?.reasons, ['clientAction.tutorial']);
  assert.deepEqual(issue('[Video(res="video/sample.mp4")]')?.reasons, ['filmRequiresMedia']);
  assert.deepEqual(issue('[AvgDisplay(name="art",style="animekv")]')?.reasons, ['keyArtRequiresMedia']);
  assert.deepEqual(issue('[PlaySound(key="$s",block=true,volume=2)]')?.reasons,
    ['unknownClipHold.playsound','limitedLevel.playsound']);
  assert.throws(() => projection('[Tutorial(waitForSignal="start")]',
    { kind:'panel', group:'trigger', trigger:'battle', target:'start', id:'0' }), /target/);
  assert.throws(() => projection('[Video(res="video/sample.mp4")]',
    { kind:'panel', group:'trigger', trigger:'video', target:'different', id:'0' }), /target/);
});

test('a detached duration needs its exact reviewed partner and one shared cast action', () => {
  const stage = { kind:'scene', plane:'cast', at:1, duration:1.5 } as const;
  const command = '[fadetime=1.5]', repair = 'breezeExit';
  const item = { stage, command, repair };
  const previous = { row:46, line:'[character(name="char_empty")]', stage, repair };
  const check = (where:string, partner = previous) =>
    checkProjection(readDirective(command), item, false, partner, where);
  assert.equal(check('story_breeze_set_1/0:47'), 'attachedTiming');
  assert.throws(() => check('story_breeze_set_1/0:48'), /attached timing/);
  assert.throws(() => check('story_breeze_set_1/0:47', { ...previous, stage:{ ...stage } }), /attached timing/);
  assert.equal(projection(command), 'orphan');
});

test('the audit checks each simultaneous shot, its gain, channel envelopes and a late loop seek', () => {
  const first = { kind:'sound', key:'hit', volume:1.5 } as const;
  const second = { ...first, volume:3 };
  const loop = { kind:'sound', key:'wind', channel:'wind', delay:.5, volume:2, loop:true } as const;
  const level = { kind:'soundVolume', channel:'wind', at:1, volume:2, fade:.3 } as const;
  const named = { ...first, channel:'hit' };
  const ramp = { kind:'soundVolume', channel:'hit', volume:2, fade:.2 } as const;
  const turn:StoryLine = { kind:'narration', text:'Test', cues:[first,second,loop] };
  const next:StoryLine = { kind:'narration', text:'Next' };
  const check = (cue:typeof first|typeof second|typeof loop|typeof level|typeof ramp, lines = [turn, next]) =>
    audioEvidence(lines, { index:0, lane:'turn', projected:cue, start:0 });
  assert.equal(check(first).simultaneous, 2);
  assert.equal(check(first).volume, 1.5);
  assert.equal(check(second).volume, 3);
  assert.throws(() => check({ ...first }), /visible turn/);
  assert.equal(check(loop).at, .5);
  assert.equal(check(loop).inherited, 1);
  assert.equal(check(level, [{ ...turn, cues:[loop,level] }]).target, 'trackLevel');
  assert.equal(check(ramp, [{ ...turn, cues:[ramp] }]).target, 'channelOnly');
  assert.deepEqual(check(ramp, [{ ...turn, cues:[named,ramp] }]),
    { target:'shotLevel', channel:'fx:hit', at:0, key:'hit', startVolume:1.5, volume:2, fade:.2 });
  const closing:StoryLine = { ...next, endCues:[{ kind:'fade', opacity:1, duration:1 }, first] };
  const outro = { index:0, lane:'outro', start:1, projected:first } as const;
  assert.equal(audioEvidence([closing], outro).at, 2.25);
  const visual:StoryLine = { ...next, endCues:[{ kind:'shake', x:1, y:1, duration:1, block:true }, first] };
  assert.equal(audioEvidence([visual], outro).at, 1);
});

test('a reviewed wait moves the walk and speech once and preserves the six earlier sounds', () => {
  const sounds:StoryCue[] = Array.from({ length:6 }, (_, i) => ({ kind:'sound', key:'hit' + i }));
  const old = { kind:'sound', key:'d_gen_walk_n', at:1 } as const;
  const before = [...sounds, old];
  const row = 'act17side/23:96';
  const cues = pinnedStoryCues(row, before);
  assert.deepEqual(cues, [...sounds, { ...old, at:3 }]);
  assert.equal(pinnedStoryCues('act17side/23:95', before), before);
  assert.throws(() => pinnedStoryCues(row, [...sounds, { ...old, at:2 }]), /Unexpected original/);
  assert.throws(() => pinnedStoryCues(row, [old, ...sounds]), /Unexpected original/);
  const turn:StoryLine = { kind:'narration', text:'Test', textAt:4,
    cues:[{ kind:'fade', at:1, duration:1 }, ...cues] };
  const place = { lane:'turn', index:0, projected:cues[6], start:4 } as const;
  const proof = waitEvidence([turn], 0, 3, place);
  assert.equal(proof.audio?.at, 4);
  assert.equal(proof.showAt, 5);
  assert.throws(() => waitEvidence([turn], 0, 1, place), /following action/);
  assert.throws(() => waitEvidence([{ ...turn, textAt:2 }], 0, 3, place), /speech/);
  assert.throws(() => waitEvidence([turn], 0, 3, { ...place, start:3 }), /entrance sound/);
});

test('two authored delays can share a start while each original play remains identifiable', () => {
  const cues = [{ kind:'sound', key:'first', delay:1 }, { kind:'sound', key:'second', delay:.5, at:.5 }] as const;
  const turn:StoryLine = { kind:'narration', text:'Test', cues:[...cues] };
  const records = cues.map((cue, i):Occurrence => {
    const line = '[PlaySound(key="$' + cue.key + '",delay=' + cue.delay + ',block=true)]';
    const before = originalIssues(readDirective(line))!;
    const place = { lane:'turn', index:0, projected:cue, start:1 } as const;
    return { location:'fixture/1:' + (i + 1), path:'fixture', line, before,
      after:{ ...before, disposition:'partial', projection:'cue', cue, index:0, lane:'turn', start:1,
        audio:audioEvidence([turn], place) } };
  });
  const report = reconcile(records);
  assert.deepEqual(report.playCommands, { shot:2, delayed:2, clips:2, turns:1, starts:1,
    sharedStarts:[['fixture/1:1','fixture/1:2']] });
  assert.deepEqual(report.simultaneous, []);
  records[1].after.start = .5;
  assert.throws(() => reconcile(records), /blocking audio schedule/);
});

test('dropped, mistyped and unresolved directives are errors even with familiar names', () => {
  assert.throws(() => projection('[Background]'), /No reviewed projection/);
  assert.throws(() => projection('[PlaySound(key="$s")]'), /playsound/);
  assert.throws(() => projection('[PlaySound(key="$s")]', { kind:'music', key:'s' }), /playsound/);
  assert.throws(() => projection('[PlaySound(key="$s",volume=0.1)]', { kind:'sound', key:'s' }), /volume/);
  assert.throws(() => projection('[StopMusic(fadetime=1)]', { kind:'stopMusic', fade:3 }), /fade/);
  assert.throws(() => projection('[PlaySound(key="$s",fadetime=6,crosstime=2)]',
    { kind:'sound', key:'s', fade:6 }), /crosstime/);
  assert.throws(() => projection('[Video(res="unsupported")]', { kind:'panel', group:'trigger', id:'0' }), /target/);
  assert.throws(() => projection('[Dialog(fadetime=2, block=true)]', { kind:'dialog', duration:2 }), /timing/);
  assert.equal(projection('[Dialog(fadetime=2, block=true)]', { kind:'dialog', duration:2, block:true }), 'cue');
  assert.throws(() => projection('[CharacterAction(type="jump")]', { kind:'actor' }), /type/);
  assert.throws(() => projection('[Effect(name="unknown")]', { kind:'impact' }), /name/);
});

test('only reviewed cue corrections apply to the pinned row and matching source', () => {
  const prior:StoryCue[] = [{ kind:'sound', key:'d_avg_bodyfalldown2' }];
  const corrected = { ...prior[0], volume:.7 };
  assert.deepEqual(pinnedStoryCues('act25side/23:15', prior), [corrected]);
  assert.equal(pinnedStoryCues('act25side/23:16', prior), prior);
  assert.throws(() => pinnedStoryCues('act25side/23:15', [{ kind:'sound', key:'other' }]), /Unexpected original/);
  assert.deepEqual(restoreStoryCues('act13d0/0:169', undefined, [0]), [{ kind:'stopMusic', fade:2 }]);
  assert.throws(() => restoreStoryCues('act13d0/0:169.end', undefined, [0]), /Invalid cue/);
  assert.throws(() => restoreStoryCues('act25side/23:15', prior, []), /Unexpected audio/);
  assert.throws(() => verifyStoryAudio('elsewhere', prior, [corrected]), /Unexpected audio/);
  assert.throws(() => verifyStoryAudio('elsewhere', [], prior), /Unexpected audio/);
  const rain = {kind:'sound',key:'d_avg_lightrain_loop',channel:'bgs',loop:true,volume:1,fade:6} as const;
  assert.deepEqual(pinnedStoryCues('act12mini/5:210', [...prior, ...prior, rain]).at(-1), { ...rain, crossTime:2 });
  assert.throws(() => pinnedStoryCues('act12mini/5:210', [...prior, ...prior, { ...rain, fade:3 }]), /Unexpected original/);
});

test('reject audio injection, edits, reordered references, duplication and missing entries in supplements', () => {
  const original:StoryCue[] = [{ kind:'sound', key:'one' }, { kind:'stopMusic' }, { kind:'fade', duration:1 }];
  const restore = (edits:VisualCues) => restoreStoryCues('section/1:2', original, edits);
  assert.throws(() => restore([1,0]), /Unexpected audio/);
  assert.throws(() => restore([0,1,1]), /Unexpected audio/);
  assert.throws(() => restore([0]), /Unexpected audio/);
  assert.throws(() => restore([0,1,99]), /Invalid cue reference/);
  assert.throws(() => restore([0,1,[-1,{}]]), /Invalid cue reference/);
  assert.throws(() => restore([0,1,[2,{ kind:'sound' }]] as unknown as VisualCues), /Invalid visual/);
  assert.throws(() => restore([[0,{}],1]), /Invalid visual/);
  assert.throws(() => restore([original[0],1] as unknown as VisualCues), /Inline audio/);
  const frames = restore([0,2,2,1]);
  assert.notEqual(frames[1], frames[2]);
  const turn:StoryLine = { kind:'narration', text:'Test', cues:frames };
  assert.equal(cueTime(turn, frames[2]), 1);
});

test('verify the restored model and every legacy line without relying on a generated reader', () => {
  const before:StoryLine[] = [{ kind:'narration', text:'A' }];
  const after:StoryLine[] = [{ ...before[0], textAt:2, cues:[{ kind:'dialog', duration:1 }] }];
  assert.doesNotThrow(() => verifyPackage('fixture/0', after, [{ ...after[0], person:'later' }], before));
  assert.throws(() => verifyPackage('fixture/0', after, before, before), /drift/);
  assert.throws(() => verifyPackage('fixture/0', after, after, [{ ...before[0], text:'B' }]), /transcript/);
  assert.throws(() => verifyPackage('fixture/0', after, after, [{ ...before[0], join:2 }]), /branch/);
});

test('waits advance spoken words once, block stops and dialog, and leave predicate markers untimed', () => {
  const [line, next] = parseNativeStory('[Delay(time=1.5)]\n[Delay(time=0.25)]\nA\nB', undefined, {
    0:[{ kind:'dialog', duration:2, block:true, textAt:1.75 }],
    2:[{ kind:'stopSound', channel:'a', block:true, fade:1, at:1.75 },
      { kind:'sound', key:'local-delay', delay:8, at:1.75 }],
  });
  assert.equal(line.textAt, 1.75);
  assert.deepEqual(dialogueTiming(line), { start:0, duration:2, showAt:4.75 });
  assert.equal(cueTime(line, line.cues![2]), 12.75);
  assert.equal(dialogueTiming({ ...line, kind:'choice' }), undefined);
  assert.equal(dialogueTiming(next), undefined);
  assert.equal(dialogueTiming({ ...next, textAt:1.5 })?.showAt, 1.5);
  assert.equal(dialogueTiming({ ...next, cues:[{ kind:'fade', duration:8, block:false }] }), undefined);
});

test('terminal dismissals stay after the final text, in source order among simultaneous holds', () => {
  const [line] = parseNativeStory('[Subtitle(text="End",duration=1)]\n[Delay(time=1)]\n[Subtitle(duration=2)]\n[Delay(time=3)]',
    undefined, { 2:[{ kind:'scene', plane:'cast', duration:.5, at:1, block:true }],
      3:[{ kind:'fade', opacity:0, duration:1, at:1 }] });
  assert.equal(line.text, 'End');
  assert.equal(line.stageText?.length, 1);
  assert.deepEqual(line.endCues?.map(c => c.kind), ['scene','textEnd','fade','textEnd']);
  const ending = storyEnding(line)!;
  assert.equal(cueTime(ending, ending.cues![1]), 1.5);
  assert.equal(endingSeconds(ending), 5.5);
  const [without] = parseNativeStory('A\n[Subtitle]');
  assert.equal(storyEnding(without), undefined);
});

test('paired focus follows earlier holds and repeated pairs share one interval', () => {
  const windows = castFocusWindows({ kind:'narration', text:'...', cues:[
    { kind:'fade', duration:.5 }, { kind:'castFocus', pair:['l','r'], at:1 },
    { kind:'castFocus', pair:['r','l'], at:2 }, { kind:'castFocus', at:3 },
  ] }, { focus:'m' });
  assert.deepEqual(windows, [
    { start:0, end:1.5, focus:{ focus:'m' } }, { start:1.5, end:3.5, focus:{ focusPair:['l','r'] } },
  ]);
  for (const slot of ['l','m','r'] as const) {
    assert.equal(dimPortrait(windows[0].focus, slot), slot !== 'm');
    assert.equal(dimPortrait(windows[1].focus, slot), slot === 'm');
    assert.equal(dimPortrait({}, slot), false);
  }
});

test('the CG plane survives geometry changes and only a live timer contributes an exit', () => {
  const clear:StoryCue = { kind:'panel', group:'timer', id:'*', clear:true, duration:2, at:1, opacityFrom:1, opacity:0 };
  const [,exit,after] = storyPictures([
    { kind:'narration', text:'A', cues:[
      { kind:'panel', group:'display', id:'1', plane:'cgover', layer:3, animeKv:'act47side_01', entryFrom:0, entryTo:2 },
      { kind:'panel', group:'timer', id:'1', at:.5 },
    ] },
    { kind:'narration', text:'B', cues:[{ kind:'panel', group:'display', id:'1', zoom:1.2 }, clear] },
    { kind:'narration', text:'C', cues:[clear] },
  ]);
  assert.equal(exit.panels[0].plane, 'cgover');
  assert.equal(exit.panels[0].layer, 3);
  assert.equal(exit.panels[0].zoom, 1.2);
  assert.deepEqual(exit.fleeting[0].timerExit, { line:0, start:.5, at:1, duration:2, from:1, to:0 });
  assert.equal(after.fleeting.length, 0);
});
