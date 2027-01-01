/** A release of a legacy hold changes the script clock, never the length
 * of the action. Validate the reason against EN and measure both clocks
 * using the reader. The reference player is not needed to run this audit. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { isStoryAudio } from '../../lib/story/storyAudioCorrections';
import { inferStoryAnswers, storyChoicePath } from '../../lib/story/storyChoices';
import { cueDuration, cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import type { readDirective } from './story-command-coverage';
import type { Occurrence, Place } from './story-command-reconciliation';

export type Overlap = {
  basis:'full'|'speaking'|'audio'|'opaque'|'slot';
  field:'duration'|'fadetime'; seconds:number; wait:number; clear?:boolean;
};
type Directive = ReturnType<typeof readDirective>;
const reviewedFields:Record<string,string[]> = {
  character:'name name2 focus enter enter2 blackstart blackend fadetime block'.split(' '),
  characteraction:'name type xpos ypos power times scale direction fadetime duration block'.split(' '),
  charslot:'slot name posfrom posto duration afrom ato isblock end'.split(' '),
  dialog:['fadetime','block'],
};
const digest = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ms = (seconds:number) => Math.round(1000 * seconds);
const elapsed = (row:StoryLine) => dialogueTiming(row)?.showAt ?? 0;
function laneFor(line:StoryLine, lane:string):StoryLine {
  if (lane !== 'outro') return line;
  // A closing has no speech. Position a synthetic text marker at the
  // last explicit offset, including endings without any blocking action.
  const cues = line.endCues ?? [];
  return { kind:'narration', text:'', cues, textAt:Math.max(0, ...cues.map(c => c.at ?? 0)) };
}
const waitTime = (line:string) => Number(/^\[delay\(\s*time\s*=\s*([\d.]+)\s*\)\s*\]$/i.exec(line)?.[1]);

/** Require a specific, independently visible reason to share this wait.
 * Adjacency here means physical source rows, including comments and gaps. */
export function checkOverlap(location:string, source:Directive, overlap:Overlap, place:Place | undefined,
  lines:StoryLine[], next:string, following:string, parse:typeof readDirective) {
  const { cmd, fields:f } = source;
  const { basis, field, seconds, wait, clear } = overlap;
  assert(Object.hasOwn(reviewedFields,cmd) && Object.keys(f).every(key => reviewedFields[cmd].includes(key)),
    'Unreviewed fields on shared motion');
  assert(place && place.lane !== 'branch', 'Missing overlap target');
  const { projected:cue, index, lane, start } = place;
  const row = laneFor(lines[index], lane), cues = row.cues ?? [];
  const n = cues.indexOf(cue), after = cues[n + 1];
  assert(n >= 0 && start === cueTime(row, cue), 'Missing scheduled motion');
  assert(!source.empty.length && !source.conflict.length && !f.delay &&
    !(f.duration && f.fadetime) && seconds > 0 && seconds === +f[field] && seconds === cueDuration(cue) &&
    !cue.delay && !('block' in cue), 'Wrong shared motion duration or hold');
  if (basis === 'slot') {
    const scene = cues[n - 1];
    assert(cmd === 'charslot' && f.isblock === 'true' && !f.block && f.end === 'false' && f.name &&
      ['left','middle','right'].includes(f.slot) &&
      cue.kind === 'actor' && cue.slot === f.slot[0] && cue.end === false &&
      scene?.kind === 'scene' && scene.plane === cue.slot && scene.end === false &&
      (scene.frame ?? row.frame)?.[cue.slot] && wait === 0 && clear == null, 'Unverified named slot');
  } else {
    assert(f.block === 'true' && !f.isblock && clear === (cmd === 'character' && !f.name && !f.name2) &&
      (cmd === 'character' && cue.kind === 'scene' && cue.plane === 'cast' ||
       cmd === 'characteraction' && cue.kind === 'actor' && ['left','middle','right'].includes(f.name) &&
         cue.slot === f.name[0] && cue.action === f.type ||
       cmd === 'dialog' && cue.kind === 'dialog' && basis === 'full'), 'Wrong shared motion target');
    assert(Number.isFinite(wait) && wait > 0, 'Invalid shared wait');
    if (cmd === 'character') {
      assert(!cues.slice(0,n).some(c => c.kind === 'actor' && !c.block && (c.at ?? 0) === (cue.at ?? 0) &&
        cueDuration(c) + (c.delay ?? 0) > wait), 'Shared wait cuts off a prior actor');
    }
    if (basis === 'opaque') {
      const fade = parse(next);
      assert(clear && fade.cmd === 'blocker' && +fade.fields.a === 1 && fade.fields.block === 'true' &&
        +fade.fields.fadetime === wait && wait >= seconds && after?.kind === 'fade' && after.opacity === 1 &&
        after.block !== false && cueDuration(after) === wait && cueTime(row, after) === start, 'Missing opaque cover');
    } else {
      assert(waitTime(basis === 'audio' ? following : next) === wait, 'Shared wait is not adjacent');
      if (basis === 'speaking') {
        assert(wait < seconds && cmd === 'character' && !clear && row.kind === 'dialogue' && cue.kind === 'scene' &&
          (['l','m','r'] as const).some(k => {
            const sprite = (cue.frame ?? row.frame)?.[k];
            return sprite && !sprite.endsWith('char_empty.png');
          }) &&
          /^\[name\s*=\s*"[^"]+"\]\s*\S/i.test(following), 'Missing speech during entrance');
      } else {
        assert(wait >= seconds && (basis === 'full' || basis === 'audio'), 'Wait does not cover motion');
        if (basis === 'audio') {
          const sound = parse(next);
          assert(sound.cmd === 'playsound' && sound.fields.key &&
            Object.keys(sound.fields).every(k => ['key','volume','block'].includes(k)) &&
            !cues.slice(0,n).some(isStoryAudio) && after?.kind === 'sound' && after.key &&
            !after.loop && !after.fade && !after.block && !after.delay && cueTime(row, after) === start,
          'Missing isolated concurrent sound');
        }
      }
      assert(ms(elapsed(row) - start) >= ms(wait), 'Reader lost the explicit wait');
    }
  }
  return { location, cmd, index, lane, n, start, basis, field, seconds, wait, clear };
}
type Motion = ReturnType<typeof checkOverlap>;

/** Reapply exactly the previously charged holds on a copy. Measure the
 * advance of every cue, including a tableau that shares its cast change. */
export function restoreHolds(row:StoryLine, motions:Motion[]) {
  const cues = row.cues ?? [];
  const restored = new Map(motions.map(m => [m.n,m]));
  assert.equal(restored.size, motions.length, 'Duplicate overlap target');
  const prior:StoryLine = { ...row, cues:cues.map((cue,n) => restored.has(n) ? { ...cue, block:true } : cue) };
  const removed = motions.reduce((total,m) => total + ms(m.seconds), 0);
  assert.equal(ms(elapsed(prior) - elapsed(row)), removed, 'Unexpected change to text or outro clock');
  const shifts = cues.flatMap((cue,i) => {
    const before = cueTime(prior, prior.cues![i]), after = cueTime(row, cue);
    const expected = motions.reduce((delta,m) => {
      if (m.n >= i) return delta;
      const motion = cues[m.n];
      // Capture can append a tableau with an earlier script timestamp.
      if ((motion.at ?? 0) > (cue.at ?? 0)) return delta;
      if (cue.kind === 'tableau' && motion.kind === 'scene' && (motion.at ?? 0) === (cue.at ?? 0) &&
        (['l','m','r'] as const).some(k => cue[k] && cue[k] === motion.frame?.[k])) return delta;
      return delta + ms(m.seconds);
    }, 0);
    assert.equal(ms(before - after), expected, 'Unexpected shift for ' + cue.kind);
    return expected ? [{ n:i, kind:cue.kind, before, after, audio:isStoryAudio(cue) }] : [];
  });
  return { prior, shifts, removed };
}

const blankMask = 'act17side/3:578';
/** The reference omits an empty alpha, while the reader closes to black.
 * Keep and time the real mask. Compare a second clock with only it absent. */
export function referenceClock(row:StoryLine, mask?:Occurrence) {
  if (!mask) return elapsed(row);
  const cue = mask.after.cue;
  assert(mask.location === blankMask && mask.review?.basis === 'inferredDefault' &&
    cue?.kind === 'fade' && cue.color === '#000000' && cue.opacity === 1 && cue.duration === .3 &&
    row.cues?.includes(cue), 'Missing reviewed transition');
  const without = elapsed({ ...row, cues:row.cues!.filter(c => c !== cue) });
  assert.equal(ms(elapsed(row) - without), 300, 'Missing 300 ms transition hold');
  return without;
}

export function sectionClocks(section:string, lines:StoryLine[], motions:Motion[], rows:Occurrence[]) {
  const groups = new Map<string,Motion[]>();
  for (const motion of motions) {
    const key = motion.index + ':' + motion.lane;
    const group = groups.get(key) ?? [];
    group.push(motion);
    groups.set(key, group);
  }
  const positions = new Map<string,Occurrence[]>();
  for (const row of rows) {
    const key = row.after.index + ':' + (row.after.lane ?? 'turn');
    const group = positions.get(key) ?? [];
    group.push(row);
    positions.set(key, group);
  }
  const previous = new Map<string,StoryLine>();
  const changes = [...groups].map(([key,targets]) => {
    const { index, lane } = targets[0];
    const path = storyChoicePath(lines, inferStoryAnswers(lines,index));
    const turn = path.lines[path.indices.indexOf(index)];
    assert(turn, 'Unreachable shared motion');
    const row = laneFor(turn,lane), raw = laneFor(lines[index],lane);
    // Visible turns can begin with actions folded from predicate markers.
    const visible = targets.map(target => {
      const trigger = raw.cues?.[target.n];
      assert(trigger && row.cues?.includes(trigger) && cueTime(row, trigger) === target.start,
        'Motion moved on the visible route');
      return { ...target, n:row.cues!.indexOf(trigger) };
    });
    const { prior, shifts, removed } = restoreHolds(row,visible);
    previous.set(key,prior);
    return { position:section + ':' + index, lane, before:elapsed(prior), after:elapsed(row), shifts, removed };
  });

  // Preserve the complete pre-overlap fingerprints of both the 267 and
  // the earlier 84. Only measured trigger and reveal times can differ.
  const baseline = rows.map(row => {
    const { index, lane, cue } = row.after;
    const prior = previous.get(index + ':' + (lane ?? 'turn'));
    if (!prior || index == null) return row;
    const old = structuredClone(row);
    if (old.review?.showAt != null) old.review.showAt = elapsed(prior);
    if (cue) {
      const n = prior.cues?.indexOf(cue);
      assert(n != null && n >= 0 && prior.cues?.[n], 'Lost a reviewed action');
      old.after.start = cueTime(prior,prior.cues[n]);
      if (old.after.audio) old.after.audio.at = old.after.start;
      const clock = old.review?.clock;
      if (clock) {
        const action = prior.cues.slice(n+1).find(c => !isStoryAudio(c));
        if (clock.showAt != null) clock.showAt = elapsed(prior);
        clock.next.at = action ? cueTime(prior,action) : elapsed(prior);
      }
    }
    return old;
  });
  const contexts = [...positions].flatMap(([key,entries]) => {
    const reviewed = entries.filter(row => row.review);
    if (!reviewed.length) return [];
    const { index, lane = 'turn' } = reviewed[0].after;
    assert(index != null && lane !== 'branch', 'Unresolved review position');
    const path = storyChoicePath(lines, inferStoryAnswers(lines,index));
    const active = path.lines[path.indices.indexOf(index)];
    assert(active, 'Unreachable timing context');
    const row = laneFor(active,lane), mask = reviewed.find(entry => entry.location === blankMask);
    if (lane === 'outro') {
      const cues = row.cues ?? [], last = cues.at(-1);
      assert(last, 'Missing terminal action');
      const end:StoryCue = { kind:'dialog', duration:0, at:Math.max(...cues.map(c => c.at ?? 0)) };
      assert.equal(cueTime({ ...row, cues:[...cues,end] },end), cueTime(row,last), 'Trailing hold after closing action');
      assert.equal(elapsed(row), cueTime(row,last), 'Incorrect closing clock');
    }
    return [{ position:section + ':' + index, lane, before:elapsed(previous.get(key) ?? row),
      after:elapsed(row), comparison:referenceClock(row,mask), mask:mask?.location }];
  });
  return { motions, changes, contexts, baseline };
}

export function summarizeClocks(parts:ReturnType<typeof sectionClocks>[]) {
  const motions = parts.flatMap(p => p.motions), changes = parts.flatMap(p => p.changes);
  const contexts = parts.flatMap(p => p.contexts), baseline = parts.flatMap(p => p.baseline);
  const counts = (list:string[]) => {
    const result:Record<string,number> = {};
    for (const value of list) result[value] = (result[value] ?? 0) + 1;
    return result;
  };
  const shifts = changes.flatMap(c => c.shifts);
  const clockDigest = (field:'before'|'after'|'comparison') => digest(contexts.map(c => [c.position,c.lane,c[field]]));
  return {
    actions:motions.length, commands:counts(motions.map(m => m.cmd)), reasons:counts(motions.map(m => m.basis)),
    positions:changes.length, lanes:counts(changes.map(c => c.lane)), sections:parts.filter(p => p.motions.length).length,
    removedSeconds:changes.reduce((total,c) => total + c.removed,0)/1000,
    shiftedPositions:changes.filter(c => c.shifts.length).length, shiftedCues:shifts.length,
    shiftedAudio:shifts.filter(c => c.audio).length, motionDigest:digest(motions), scheduleDigest:digest(changes),
    previousDigest:digest(baseline), earlierDigest:digest(baseline.filter(c => !c.review)),
    contextDigest:clockDigest('after'), priorContextDigest:clockDigest('before'), comparisonDigest:clockDigest('comparison'),
    contexts, scope:'Guarded scheduling of visual actions in this reader. The 183 cases use 128 selected turn or closing clocks, excluding media runtimes. Only the comparison clock omits the inferred black transition at ' + blankMask + '.',
  };
}
