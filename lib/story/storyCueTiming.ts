import type { StoryCue, StoryLine } from './nativeStory';

const seconds = (cue: StoryCue) => Math.max(0, cue.at ?? 0) + Math.max(0, cue.delay ?? 0);

/** Preserve overlaps and relative timing of long cinematic passages within a
 * reader-controlled turn. Timing is shared by sound and picture, in seconds. */
export function cueTime(line: StoryLine, cue: StoryCue) {
  const end = line.cues?.reduce((last, item) => Math.max(last, seconds(item)), 0) ?? 0;
  return seconds(cue) * (end > 3 ? 3 / end : 1);
}
