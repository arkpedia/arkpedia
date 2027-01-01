import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { StoryCue, StoryLine } from '../../lib/story/nativeStory';
import { inferStoryAnswers, storyChoicePath } from '../../lib/story/storyChoices';
import { cueDuration, cueTime } from '../../lib/story/storyCueTiming';
import { storyPictures } from '../../lib/story/storyPicture';
import type { readDirective } from './story-command-coverage';
import type { Place } from './story-command-reconciliation';

const families = new Set(['blocker','curtain','focusout','imagetween','backgroundtween','cameraeffect']);

// Measure the actual tint track on a reachable turn. A rapid reversal
// can interrupt a ramp before it reaches its full target. Keep the sampled
// starting value as well as the intended endpoint in the regression check.
function inversionSpan(loc:string, lines:StoryLine[], { index, lane, projected, start }:Place, amount:number) {
  const path = storyChoicePath(lines, inferStoryAnswers(lines, index));
  const visible = path.indices.indexOf(index);
  const turn = path.lines[visible];
  assert(lane === 'turn' && turn?.cues && turn.cues.includes(projected), 'Unreachable inversion at ' + loc);
  const filters = turn.cues.filter(c => c.kind === 'filter' && c.effect)
    .sort((a,b) => cueTime(turn, a) - cueTime(turn, b));
  const tint = storyPictures(path.lines)[visible].tint;
  const span = tint?.spans[filters.indexOf(projected)];
  assert(span && span.start === start && span.to.colorinverse === amount, 'Missing tint transition at ' + loc);
  const rapid = filters.some(c => c !== projected && c.kind === 'filter' && c.effect === 'colorinverse' &&
    Math.round(Math.abs(cueTime(turn, c) - start) * 1000) < 1000);
  assert.equal(span.duration, rapid ? .4 : 0, 'Wrong inversion transition at ' + loc);
  return { loc, start:span.start, duration:span.duration, from:+span.from.colorinverse.toFixed(6), to:span.to.colorinverse };
}

/** Reconstruct the isolated Myrtle probe input from the source. A blank
 * assignment is malformed and follows the per-line repair path instead.
 * The reference digest below fixes the observations independently of the
 * reader defaults. The result also checks the actual packaged cue in situ. */
export function timingDefault(loc:string, source:ReturnType<typeof readDirective>, place:Place | undefined, lines:StoryLine[]) {
  const { cmd:kind, fields:f } = source;
  if (!families.has(kind) || source.empty.length) return;
  const authored = f.duration ?? f.fadetime;
  const flag = f.block ?? f.isblock ?? null;
  if (authored != null && !(kind === 'blocker' && flag == null && +authored > 0)) return;
  assert(place, 'Missing timed action at ' + loc);
  const { projected:cue, index, lane, start } = place;
  assert((cue.kind === 'fade' || cue.kind === 'curtain' || cue.kind === 'focus' ||
    cue.kind === 'pan' || cue.kind === 'filter') && cue.kind === source.target, 'Wrong timing target at ' + loc);
  const inversion = kind === 'cameraeffect' && f.effect === 'colorinverse';
  const sec = authored != null ? +authored :
    kind === 'blocker' || kind === 'curtain' || kind === 'cameraeffect' && !inversion ? .4 : 0;
  const wait = flag === 'true' || flag === '1' ? sec : 0;
  const expected = { loc, kind, basis:authored == null ? 'duration' : 'waitFlag', flag, sec, wait,
    ...(kind === 'blocker' && { alpha:+(f.a ?? 1) }) };
  if (kind === 'blocker') assert.equal(cue.opacity, expected.alpha, 'Changed opacity at ' + loc);
  if (kind === 'cameraeffect') assert.equal(cue.effect, f.effect, 'Changed filter at ' + loc);
  const duration = cueDuration(cue);
  assert.equal(duration, sec, 'Wrong command duration at ' + loc);
  const visual = inversion ? inversionSpan(loc, lines, place, +(f.amount ?? (f.keep === 'true' ? 1 : 0))) : undefined;

  // Measure the wait on the real lane by removing just this action. The
  // end marker exercises the clock even for a final cue with no successor.
  const turn = lines[index];
  const cues = lane === 'outro' ? turn.endCues : turn.cues;
  assert(cues && cues.includes(cue), 'Missing packaged action at ' + loc);
  const end:StoryCue = { kind:'dialog', duration:0, at:Math.max(...cues.map(c => c.at ?? 0)) };
  const row = { ...turn, cues:[...cues, end] };
  const without = { ...turn, cues:row.cues.filter(c => c !== cue) };
  assert.equal(cueTime(row, cue), start, 'Changed action start at ' + loc);
  for (const later of row.cues.slice(cues.indexOf(cue) + 1)) {
    const advance = Math.round((cueTime(row, later) - cueTime(without, later)) * 1000);
    assert.equal(advance, (later.at ?? 0) >= (cue.at ?? 0) ? Math.round(wait * 1000) : 0,
      'Incorrect following action hold at ' + loc);
  }
  const hold = Math.round((cueTime(row, end) - cueTime(without, end)) * 1000) / 1000;
  return { expected, duration, hold, visual };
}

export function summarizeDefaults(rows:NonNullable<ReturnType<typeof timingDefault>>[]) {
  const digest = (values:unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
  const reference = rows.map(r => r.expected);
  const observed = rows.map(r => ({ ...r.expected, sec:r.duration, wait:r.hold }));
  const matched = rows.filter(r => r.duration === r.expected.sec && r.hold === r.expected.wait).length;
  const inversions = rows.flatMap(r => r.visual ? [r.visual] : []);
  const smoothed = inversions.filter(r => r.duration > 0).map(r => r.loc);
  const instant = inversions.filter(r => r.duration === 0).map(r => r.loc);
  return { reviewed:rows.length, matched, holds:rows.filter(r => r.hold > 0).length,
    smoothed, instant, inversions, referenceDigest:digest(reference), readerDigest:digest(observed),
    scope:'EN command durations and waits compared with isolated Myrtle probes at f4a9a572. The visual track alone softens rapid color inversions. Native client timing is unverified.' };
}
