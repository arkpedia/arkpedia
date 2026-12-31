import type { StoryLine } from './nativeStory';
import { storyAudioFrames, type AudioClip, type AudioFrame } from './storyAudioState';

/** The last turn owns its outro. Keep the regular seek state separate so
 * restoring a page or switching lanes cannot trigger future sounds early. */
export function storyAudioWithOutro(lines: StoryLine[]): AudioFrame[] {
  const last = lines.at(-1);
  const end = last?.endCues;
  if (!last || !end?.some(cue => (cue.kind === 'music' || cue.kind === 'sound') && cue.key)) {
    return storyAudioFrames(lines);
  }

  // Keep the final line's score while the reader lingers. A new closing
  // track, however, can fade out according to its own script.
  const closingMusic = end.some(cue => cue.kind === 'music' && cue.key);
  const cues = closingMusic ? end : end.filter(cue => cue.kind !== 'stopMusic' && cue.kind !== 'musicVolume');

  // Compile the outro as its own turn to preserve timing, inherited loops
  // and same-beat fades. Fold it back into the player's cancellable timeline.
  const frames = storyAudioFrames([...lines, { kind: 'narration', text: '', cues }]);
  const outro = frames.pop()!;
  const index = lines.length - 1;
  const frame = frames[index];
  const dwell = Math.min(3, Math.max(1.25, last.text.length / 24));
  const offset = frame.timeline.at(-1)!.at + dwell;
  const shift = (clip: AudioClip) => clip.started === lines.length
    ? { ...clip, started: index, delay: offset + clip.delay } : clip;
  const steps = outro.timeline.map(step => ({
    ...step,
    outro: true,
    at: offset + step.at,
    shots: step.shots.map(shift),
    tracks: new Map([...step.tracks].map(([channel, clip]) => [channel, shift(clip)] as const)),
  }));
  frames[index] = { ...frame, timeline: [...frame.timeline, ...steps] };
  return frames;
}
