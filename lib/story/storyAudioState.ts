import { cueTime } from './storyCueTiming';
import type { StoryAudioCue, StoryLine } from './nativeStory';

export type AudioLane = 'music' | 'effects';
export interface AudioClip {
  key: string;
  intro?: string;
  lane: AudioLane;
  channel: string;
  volume: number;
  loop: boolean;
  started: number;
  delay: number;
  fade: number;
  fadeOut?: number;
}
export interface AudioStep {
  outro?: boolean;
  at: number;
  tracks: ReadonlyMap<string, AudioClip>;
  stops: ReadonlyMap<string, number>;
  shots: readonly AudioClip[];
}
export interface AudioFrame extends AudioStep {
  timeline: readonly AudioStep[];
}
const limit = (v: number | undefined, fallback: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : fallback;

function applyCue(cue: StoryAudioCue, index: number, tracks: Map<string, AudioClip>, stops: Map<string, number>, shots: AudioClip[]) {
  const music = cue.kind === 'music' || cue.kind === 'stopMusic' || cue.kind === 'musicVolume';
  const channel = music ? 'music' : 'fx:' + (cue.channel || cue.key || '');
  const fade = limit(cue.fade, music ? .3 : 0, 10);
  if (cue.kind === 'music' || cue.kind === 'sound') {
    if (!cue.key) return;
    const clip: AudioClip = { key: cue.key, intro: cue.intro, channel, started: index, lane: music ? 'music' : 'effects',
      loop: cue.loop ?? music, volume: limit(cue.volume, 1, 1), delay: limit(cue.delay, 0, 15), fade };
    if (music || cue.loop) tracks.set(channel, clip);
    else shots.push(clip);
    return;
  }
  const allEffects = !music && !cue.channel && !cue.key;
  const matches = (key: string) => allEffects ? key !== 'music' : channel === key;
  if (cue.kind === 'stopMusic' || cue.kind === 'stopSound') {
    if (!music) stops.set(allEffects ? 'fx:*' : channel, fade);
    // A same-beat PlaySound + StopSound(fadetime) is an audible
    // decrescendo. Keep even a loop as a bounded shot on this beat only.
    if (!music) for (let i = shots.length - 1; i >= 0; i--) {
      if (!matches(shots[i].channel)) continue;
      if (fade) shots[i] = { ...shots[i], fadeOut: fade };
      else shots.splice(i, 1);
    }
    for (const [key, clip] of tracks) if (matches(key)) {
      if (!music && fade && clip.started === index && clip.delay === cue.delay) {
        shots.push({ ...clip, fadeOut: fade });
      }
      tracks.delete(key);
      stops.set(key, fade);
    }
  } else if (cue.kind === 'musicVolume' || cue.kind === 'soundVolume') {
    for (const [key, current] of tracks) if (matches(key)) {
      tracks.set(key, { ...current, volume: limit(cue.volume, current.volume, 1), fade });
    }
  }
}

/** Preserve changes within one click as well as the end state for seeking.
 * A loop may start silent, fade up, and stop before the next dialogue row. */
export function storyAudioFrames(lines: StoryLine[]): AudioFrame[] {
  let tracks = new Map<string, AudioClip>();
  const quiet: AudioClip[] = [];
  const uninterrupted = new Map<string, number>();
  return lines.map((line, index) => {
    const cues = line.cues?.filter((cue): cue is StoryAudioCue => (
      cue.kind === 'music' || cue.kind === 'sound' || cue.kind === 'stopMusic' || cue.kind === 'stopSound'
      || cue.kind === 'musicVolume' || cue.kind === 'soundVolume'));
    const entry = { at: 0, tracks, shots: quiet, stops: uninterrupted };
    if (!cues?.length) return { ...entry, timeline: [entry] };

    const times = new Map<number, StoryAudioCue[]>();
    for (const [position, cue] of cues.entries()) {
      // A stop after scheduling a delayed effect cancels that pending shot.
      if (cue.kind === 'sound' && cue.delay && cues.slice(position + 1).some(stop =>
        stop.kind === 'stopSound' && (!stop.channel && !stop.key || (stop.channel || stop.key) === (cue.channel || cue.key))
        && cueTime(line, stop) <= cueTime(line, cue))) continue;
      const at = limit(cueTime(line, cue), 0, 15);
      const group = times.get(at) ?? [];
      group.push({ ...cue, delay: at });
      times.set(at, group);
    }
    const timeline: AudioStep[] = times.has(0) ? [] : [entry];
    const shots: AudioClip[] = [];
    const stops = new Map<string, number>();
    for (const [at, group] of [...times].sort(([a], [b]) => a - b)) {
      tracks = new Map(tracks);
      const stepStops = new Map<string, number>(), stepShots: AudioClip[] = [];
      for (const cue of group) applyCue(cue, index, tracks, stepStops, stepShots);
      for (const [key, fade] of stepStops) stops.set(key, fade);
      timeline.push({ at, tracks, stops: stepStops, shots: stepShots });
      shots.push(...stepShots);
    }
    return { at: 0, tracks, shots, stops, timeline };
  });
}
