/** Rebuild the original review set from EN, before normalization.
 * The report contains source lines, the reader package never does. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { StoryCue, StoryFrame, StoryLine } from '../../lib/story/nativeStory';
import type { StoryTextCue } from '../../lib/story/storyText';
import { storyChoicePath, inferStoryAnswers } from '../../lib/story/storyChoices';
import { storyAudioWithOutro } from '../../lib/story/storyAudioOutro';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import type { readDirective } from './story-command-coverage';

type Directive = ReturnType<typeof readDirective>;
type Counts = Record<string,number>;
export type Disposition = 'metadata' | 'mapped' | 'inferred' | 'partial' | 'unsupported' | 'ignored' | 'gated' | 'substitute';
export type Place = { lane:'turn'|'branch'|'outro'; index:number; projected:StoryCue; start:number };
type ScheduledAudio = {
  target:'shot'|'loop'|'trackLevel'|'shotLevel'|'channelOnly'; channel:string; at:number; key?:string;
  intro?:string; volume:number; rampTo?:number; startVolume?:number; fade?:number; inherited?:number; simultaneous?:number;
};

// These are the original flags, independent of the current player.
// A repeated key can have two valid but conflicting values.
export function originalIssues({ cmd, fields, group, empty, conflict, duplicates }:Directive) {
  const reasons:string[] = [];
  const values:Record<string,string[]> = {};
  const omission = group === 'unsupported' ? 'orphan'
    : cmd === 'delay' && (fields.time == null || +fields.time < 0) ? 'unspecifiedWait'
    : cmd === 'soundvolume' && fields.volume == null ? 'unspecifiedVolume' : undefined;
  if (omission) reasons.push(omission);
  if (omission === 'unspecifiedWait') values.time = fields.time == null ? [] : [fields.time];
  if (omission === 'unspecifiedVolume') values.volume = [];
  if (cmd === 'video') reasons.push('filmRequiresMedia');
  if (cmd === 'avgdisplay' && fields.style === 'animekv') reasons.push('keyArtRequiresMedia');
  if (cmd === 'tutorial') reasons.push('clientAction.tutorial');
  if (cmd === 'startbattle') reasons.push('clientAction.battle');
  if (cmd === 'gotopage') reasons.push('clientAction.home');
  if (cmd === 'imagetween' && fields.image === 'lungmen') reasons.push('previousImageFallback');
  for (const field of empty) {
    reasons.push('blank.' + cmd + '.' + field);
    values[field] = duplicates[field] ?? [''];
  }
  for (const field of conflict) {
    reasons.push('conflict.' + cmd + '.' + field);
    values[field] = duplicates[field];
  }
  if (['playmusic','playsound'].includes(cmd) && fields.block === 'true') reasons.push('unknownClipHold.' + cmd);
  if (group === 'audio' && +fields.volume > 1) reasons.push('limitedLevel.' + cmd);
  if (!reasons.length) return;
  return { disposition:omission ? 'unsupported' as const : 'partial' as const, reasons,
    ...(Object.keys(values).length && { values }) };
}

/** Match the exact cue on a reachable reader turn, including closing
 * scenes. A named envelope may have no live voice. */
export function audioEvidence(lines:StoryLine[], place:Place):ScheduledAudio {
  const cue = place.projected;
  assert(cue.kind === 'soundVolume' || cue.kind === 'music' || cue.kind === 'sound', 'Unreviewed audio case');
  const path = storyChoicePath(lines, inferStoryAnswers(lines, place.index));
  const visible = path.indices.indexOf(place.index);
  const outro = place.lane === 'outro';
  const turn = path.lines[visible];
  const cues = outro ? turn?.endCues : turn?.cues;
  assert(cues && cues.includes(cue), 'Audio cue did not reach a visible turn');
  const frames = storyAudioWithOutro(path.lines);
  if (outro) assert.equal(visible, path.lines.length - 1, 'Unexpected closing cue location');
  const index = outro ? frames.length - 1 : visible;
  const timeline = frames[index].timeline;
  // An audio-only ending shares the last turn, following a reading pause.
  const offset = outro && index === visible ? timeline.find(s => s.outro)?.at : 0;
  assert(offset != null, 'Missing folded audio ending');
  const source = { ...turn, cues };
  const at = offset + cueTime(source, cue);
  if (cue.delay) {
    // Keep the cue in the same position among simultaneous blocking events.
    const immediate = { ...cue, delay:0 };
    const row = { ...turn, cues:cues.map(c => c === cue ? immediate : c) };
    assert.equal(at, offset + Math.round((cueTime(row, immediate) + cue.delay) * 1000) / 1000,
      'Incorrect local audio delay');
  }
  const step = timeline.find(s => s.at === at);
  assert(step, 'No scheduled audio step');
  const channel = cue.kind === 'music' ? 'music' : 'fx:' + (cue.channel ?? cue.key);
  const track = step.tracks.get(channel);
  if (cue.kind === 'soundVolume') {
    const level = step.shotLevels?.get(channel);
    assert(level && level.fade === cue.fade, 'Missing channel envelope');
    const shot = step.shots.find(s => s.channel === channel);
    const active = track ?? shot;
    if (active) assert(active.volume === level.volume && active.fade === level.fade, 'Lost clip envelope');
    return { target:track ? 'trackLevel' : shot ? 'shotLevel' : 'channelOnly', channel, at,
      key:active?.key, startVolume:active?.startVolume, ...level };
  }
  const shots = step.shots.filter(c => c.channel === channel && c.key === cue.key);
  // Two identical commands at one beat still own distinct shot entries.
  const siblings = cues.filter(c => c.kind === 'sound' && !c.loop && c.key === cue.key &&
    c.channel === cue.channel && offset + cueTime(source, c) === at);
  if (!cue.loop) assert.equal(shots.length, siblings.length, 'Lost a simultaneous shot');
  const clip = cue.loop ? track : shots[siblings.indexOf(cue)];
  assert(clip && clip.key === cue.key && clip.intro === cue.intro && clip.started === index && clip.delay === at &&
    clip.loop === !!cue.loop && clip.channel === channel && clip.lane === (cue.kind === 'music' ? 'music' : 'effects'),
    'Wrong scheduled clip');
  const gain = clip.startVolume ?? clip.volume;
  assert.equal(gain, cue.volume ?? 1, 'Scheduled clip lost its authored gain');
  let inherited = 0;
  if (cue.loop && gain > 1) {
    // At a late seek the player uses settled tracks, not the entry step.
    for (const frame of frames.slice(index + 1)) {
      const current = frame.tracks.get(channel);
      if (current?.started !== index || current.key !== clip.key || current.delay !== at) break;
      assert.equal(current.volume, gain, 'Lost boosted loop on seek');
      inherited++;
    }
    assert(inherited > 0, 'No inherited boosted loop');
  }
  return { target:cue.loop ? 'loop' : 'shot', channel, at, key:clip.key, intro:clip.intro, volume:gain,
    ...(inherited > 0 && { inherited }), ...(shots.length > 1 && { simultaneous:shots.length }),
    ...(clip.startVolume != null && { rampTo:clip.volume, fade:clip.fade }) };
}

// A source wait moves the following action and speech. Explicit script
// offsets and effective reader times differ by previous blocking holds.
export function waitEvidence(lines:StoryLine[], index:number, elapsed:number | undefined, next:Place | undefined) {
  const line = lines[index];
  assert(next && next.index === index && next.lane === 'turn' && elapsed != null &&
    next.projected.at === elapsed && line?.cues?.includes(next.projected), 'Lost following action after inferred wait');
  const showAt = dialogueTiming(line)?.showAt;
  assert(line.textAt && line.textAt >= elapsed && showAt && showAt >= next.start, 'Lost speech after inferred wait');
  const audio = next.projected.kind === 'sound' ? audioEvidence(lines, next) : undefined;
  if (audio) assert.equal(audio.at, next.start, 'Shifted entrance sound');
  return { elapsed, textAt:line.textAt, showAt, next:next.projected, start:next.start, audio };
}

export type Occurrence = {
  location:string; path:string; line:string;
  before:NonNullable<ReturnType<typeof originalIssues>>;
  review?:{
    prior:'partial'|'unsupported'; readerId:number; basis:string;
    playback:'scheduled'|'ignored'|'gated'|'substitute';
    clock?:{ next:{ kind:string; at:number }; following:number; showAt?:number };
    fields?:Record<string,string>; contextOnly?:boolean; showAt?:number;
    panel?:{ kind:string; target:string; fallback?:string; from?:number; to?:number };
  };
  after:{
    disposition:Disposition; reasons:string[]; command?:string; projection:string; related?:string;
    index?:number; lane?:Place['lane']; start?:number; cue?:StoryCue; stage?:StoryCue;
    focus?:StoryCue; frame?:StoryFrame; overlay?:StoryTextCue; audio?:ReturnType<typeof audioEvidence>;
    wait?:ReturnType<typeof waitEvidence>;
  };
};
const digest = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function count(totals:Counts, name:string, n=1) { totals[name] = (totals[name] ?? 0) + n; }

// Keep the first pass fixed independently of today's normalization and
// playback classification. 65 gain fixes and 19 contextual corrections
// are checked byte-for-byte, including the shot that also gained a channel.
const earlierInferences = new Set([
  'act16d5/8:378','act17side/9:315','act17side/23:306','act21side/14:455','act31side/5:634',
  'act38side/16:91','act40side/2:167','act42side/15:318','act43side/0:391','act43side/0:392',
  'act50side/6:139','main_17/1:481','main_17/24:552','main_4/5:81','main_6/16:158','main_6/16:185',
  'story_asbest_set_1/0:236','story_breeze_set_1/0:47','story_glady_set_1/0:350',
]);
export function needsReview(location:string, before:Occurrence['before']) {
  return !earlierInferences.has(location) && !before.reasons.every(reason => reason.startsWith('limitedLevel.'));
}

function secondPass(occurrences:Occurrence[]) {
  const prior:Counts = {}, outcomes:Counts = {}, basis:Counts = {}, playback:Counts = {}, follows:Counts = {};
  const baseline:unknown[] = [];
  const positions = new Set<string>(), sections = new Set<string>(), chapters = new Set<string>();
  const previous:Occurrence[] = [];
  for (const row of occurrences) {
    const { location, path, line, after, before, review } = row;
    if (!review) { previous.push(row); continue; }
    assert(needsReview(location, before) && review.prior === before.disposition, 'Misidentified prior case ' + location);
    const section = location.split(':')[0];
    baseline.push([location,path,line,review.prior,after.index,review.readerId]);
    positions.add(section + ':' + review.readerId);
    sections.add(section);
    chapters.add(section.split('/')[0]);
    count(prior, review.prior);
    count(outcomes, after.disposition);
    count(basis, review.basis);
    count(playback, review.playback);
    if (review.clock) count(follows, review.clock.next.kind);
  }
  return { prior, outcomes, basis, playback, follows, positions:positions.size, sections:sections.size,
    chapters:chapters.size, sourceDigest:digest(baseline), earlierResultDigest:digest(previous) };
}

export function reconcile(occurrences:Occurrence[]) {
  const seen = new Set<string>();
  const before:Counts = {}, after:Counts = {}, byIssue:Record<string,Counts> = {};
  const gains:Counts = {}, overlaps:string[] = [], simultaneous:string[] = [];
  const holds:Counts = {}, clips = new Set<string>(), turns = new Set<string>();
  const starts = new Map<string,string[]>();
  const originalReasons:Counts = {}, activeReasons:Counts = {};
  for (const row of occurrences) {
    assert(!seen.has(row.location), 'Duplicate source location ' + row.location);
    seen.add(row.location);
    count(before, row.before.disposition);
    count(after, row.after.disposition);
    for (const reason of row.before.reasons) count(originalReasons, reason);
    for (const reason of row.after.reasons) count(activeReasons, reason);
    // Count each location once per issue, even for an x/y pair.
    const groups = new Set(row.before.reasons.map(reason => reason.split('.')[0]));
    for (const group of groups) count(byIssue[group] ??= {}, row.after.disposition);
    if (row.before.reasons.length > 1) overlaps.push(row.location);
    const audio = row.after.audio;
    if (audio?.simultaneous) simultaneous.push(row.location);
    if (groups.has('unknownClipHold')) {
      const { cue, index, lane, start } = row.after;
      assert(audio?.key && (audio.target === 'shot' || audio.target === 'loop') &&
        cue && (cue.kind === 'sound' || cue.kind === 'music') && !cue.block &&
        index != null && lane && audio.at === start, 'Unreviewed blocking audio schedule at ' + row.location);
      count(holds, audio.target);
      if (cue.delay) count(holds, 'delayed');
      if (lane === 'outro') count(holds, 'outro');
      const turn = row.location.split(':')[0] + ':' + index + ':' + lane;
      const beat = turn + ':' + start;
      clips.add(audio.key);
      turns.add(turn);
      starts.set(beat, [...starts.get(beat) ?? [], row.location]);
    }
    if (groups.has('limitedLevel')) {
      assert(audio, 'Missing gain evidence');
      count(gains, audio.target);
      if (audio.inherited) count(gains, 'laterSeekRows', audio.inherited);
    }
  }
  return {
    before, after, byIssue, originalReasons, activeReasons, overlaps, gains, simultaneous,
    secondPass:secondPass(occurrences),
    playCommands:{ ...holds, clips:clips.size, turns:turns.size, starts:starts.size,
      sharedStarts:[...starts.values()].filter(locations => locations.length > 1) },
    sourceDigest:digest(occurrences.map(({location,path,line,before:b}) => [location,path,line,b.disposition,b.reasons])),
    resultDigest:digest(occurrences),
    scope:'One entry per originally flagged EN line. The second pass keeps source interpretation separate from reader behavior. Scheduled cues and unchanged reveal times describe this reader. Native timing is unverified. Separate browser evidence is required for media and client substitutes.',
    occurrences,
  };
}
