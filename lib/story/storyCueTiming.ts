import type { StoryCue, StoryLine } from './nativeStory';

const seconds = (value?: number) => value && Number.isFinite(value) && value > 0 ? value : 0;

// Most commands provide seconds. Keep legacy defaults for older exports.
// An untimed color inversion cuts immediately, even when the lens softens
// a rapid sequence for display. It must never extend the command clock.
export function cueDuration(cue:StoryCue) {
  if (cue.kind === 'stopSound' && cue.block) return seconds(cue.fade);
  const fallback = cue.kind === 'pan' ? 3 : cue.kind === 'filter' && cue.effect !== 'colorinverse' ? .4 :
    cue.kind === 'curtain' || cue.kind === 'focus' ? .6 : 0;
  return seconds('duration' in cue && cue.duration != null ? cue.duration : fallback);
}

function hold(cue: StoryCue) {
  if (cue.kind === 'panel') return cue.block ? seconds(cue.blockTime ?? cue.duration) + seconds(cue.delay) : 0;
  if (!('block' in cue) && cue.kind !== 'fade') return 0;
  const blocking = 'block' in cue && cue.block != null ? cue.block : cue.kind === 'fade';
  return blocking ? cueDuration(cue) + seconds(cue.delay) : 0;
}

/** The importer records explicit Delay positions, in seconds. Blocking
 * commands additionally advance the script cursor. Local delays on a
 * nonblocking command affect that cue alone, including delayed sounds.
 * A synthetic time (a tableau end or label) has no array position, so it
 * receives holds strictly before it, never another cue at that endpoint. */
export function cueTime(line: StoryLine, cue: StoryCue) {
  const at = seconds(cue.at);
  let time = at + seconds(cue.delay);
  const listed = line.cues?.includes(cue);
  for (const previous of line.cues ?? []) {
    if (previous === cue) break;
    // A tableau records the same temporary cast as its scene command.
    // Its display starts with that command, before its blocking fade.
    if (listed && cue.kind === 'tableau' && previous.kind === 'scene' && seconds(previous.at) === at &&
        previous.frame && (cue.l && cue.l === previous.frame.l || cue.m && cue.m === previous.frame.m ||
        cue.r && cue.r === previous.frame.r)) continue;
    if (seconds(previous.at) < at || listed && seconds(previous.at) === at) time += hold(previous);
  }
  return Math.round(time * 1000) / 1000;
}

/** The next readable line follows the last authored wait and any finite
 * blocking holds. Use a single end marker so a wait that already moved a
 * picture or a sound never advances the text clock a second time. */
export function dialogueTiming(line:StoryLine) {
  // Predicate markers are folded into their next visible turn. A real
  // decision waits for its scene on the same clock as speech.
  if (line.kind === 'choice' && !line.decision?.length) return;
  const clear = line.cues?.findLast(cue => cue.kind === 'dialog');
  if (!clear && !line.textAt && !line.cues?.some(hold)) return;
  const start = clear ? cueTime(line, clear) : 0;
  const duration = clear ? cueDuration(clear) : 0;
  const at = Math.max(seconds(line.textAt), seconds(clear?.textAt), ...line.cues?.map(c => seconds(c.at)) ?? []);
  const speech:StoryCue = { kind:'dialog', at, duration:0 };
  const spoken = cueTime({ ...line, cues:[...line.cues ?? [], speech] }, speech);
  return { start, duration, showAt:Math.max(spoken, start + duration) };
}
