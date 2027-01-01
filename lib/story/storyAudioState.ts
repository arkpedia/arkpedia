import { cueTime } from './storyCueTiming';
import type { StoryAudioCue, StoryLine } from './nativeStory';

export type AudioLane = 'music' | 'effects';
export interface AudioClip {
  key: string;
  intro?: string;
  lane: AudioLane;
  channel: string;
  volume: number;
  startVolume?: number;
  loop: boolean;
  started: number;
  delay: number;
  fade: number;
  crossTime?: number;
  fadeOut?: number;
}
export interface AudioStep {
  outro?: boolean;
  at: number;
  tracks: ReadonlyMap<string, AudioClip>;
  stops: ReadonlyMap<string, number>;
  stopLevels?: ReadonlyMap<string, number>;
  shotLevels?: ReadonlyMap<string, Pick<AudioClip,'volume' | 'fade'>>;
  shots: readonly AudioClip[];
}
export interface AudioFrame extends AudioStep {
  timeline: readonly AudioStep[];
}
const limit = (v: number | undefined, fallback: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : fallback;

// The EN script uses gains as high as 7 on effects. Keep that envelope
// separate from the user's 0–100% control downstream of the mix.
export const MAX_EFFECT_GAIN = 7;
export const clipLevel = (v?:number, fallback = 1) => limit(v, fallback, MAX_EFFECT_GAIN);
export const laneLevel = (v:number) => limit(v, 0, 1);
// The longest EN volume change is the minute-long fade in act16side/0.
const span = (v?:number, fallback = 0) => limit(v, fallback, 60);

interface Beat {
  at:number;
  tracks:Map<string, AudioClip>;
  stops:Map<string, number>;
  stopLevels?:Map<string,number>;
  shotLevels?:Map<string, Pick<AudioClip,'volume' | 'fade'>>;
  shots:AudioClip[];
}

function applyCue(cue: StoryAudioCue, index: number, step:Beat) {
  const { tracks, stops, shots } = step;
  // The only channel-specific MusicVolume names the active courtroom
  // crowd loop ("a"), which the next StopSound also targets.
  const music = cue.kind === 'music' || cue.kind === 'stopMusic' || cue.kind === 'musicVolume' && !cue.channel;
  const channel = music ? 'music' : 'fx:' + (cue.channel || cue.key || '');
  const volume = music ? limit(cue.volume, 1, 1) : clipLevel(cue.volume);
  const crossTime = cue.crossTime == null ? undefined : span(cue.crossTime);
  const fade = span(cue.fade, crossTime ?? (music ? .3 : 0));
  if (cue.kind === 'music' || cue.kind === 'sound') {
    if (!cue.key) return;
    const clip: AudioClip = { key: cue.key, intro: cue.intro, channel, started: index, lane: music ? 'music' : 'effects',
      loop: cue.loop ?? music, volume, delay: Math.max(0, cue.delay ?? 0), fade,
      ...(crossTime != null && { crossTime }) };
    if (music || cue.loop) {
      if (crossTime != null && tracks.has(channel) && !stops.has(channel)) stops.set(channel, crossTime);
      tracks.set(channel, clip);
    }
    else shots.push(clip);
    return;
  }
  const allEffects = !music && !cue.channel && !cue.key;
  const matches = (key: string) => allEffects ? key !== 'music' : channel === key;
  if (cue.kind === 'stopMusic' || cue.kind === 'stopSound') {
    const target = allEffects ? 'fx:*' : channel;
    if (!music) stops.set(target, fade);
    if (!music && cue.volume != null) (step.stopLevels ??= new Map()).set(target, clipLevel(cue.volume));
    const tail = (clip:AudioClip) => ({ ...clip, fadeOut:fade,
      volume:Math.min(clip.volume, clipLevel(cue.volume, MAX_EFFECT_GAIN)) });
    // A same-beat PlaySound + StopSound(fadetime) is an audible
    // decrescendo. Keep even a loop as a bounded shot on this beat only.
    if (!music) for (let i = shots.length - 1; i >= 0; i--) {
      if (!matches(shots[i].channel)) continue;
      if (fade) shots[i] = tail(shots[i]);
      else shots.splice(i, 1);
    }
    for (const [key, clip] of tracks) if (matches(key)) {
      if (!music && fade && clip.started === index && clip.delay === cue.delay) {
        shots.push(tail(clip));
      }
      tracks.delete(key);
      stops.set(key, fade);
    }
  } else if (cue.kind === 'musicVolume' || cue.kind === 'soundVolume') {
    if (!Number.isFinite(cue.volume)) return;
    const level = { volume, fade };
    const adjust = (current:AudioClip) => {
      // Play(0.6) followed by Volume(0) without a Delay is audible.
      // Start its fade at the authored level.
      const startVolume = current.started === index && current.delay === step.at && fade
        ? current.startVolume ?? current.volume : undefined;
      return { ...current, ...level, startVolume };
    };
    if (!music && cue.channel) (step.shotLevels ??= new Map()).set(channel, level);
    for (let i = 0; i < shots.length; i++) {
      if (matches(shots[i].channel) && !shots[i].fadeOut) shots[i] = adjust(shots[i]);
    }
    for (const [key, current] of tracks) if (matches(key)) tracks.set(key, adjust(current));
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
      let at = cueTime(line, cue);
      // Two delayed sounds are immediately followed by their named
      // volume envelope. Attach it at the scheduled play time. The
      // act21mini rain would otherwise stay silent for the whole scene.
      const previous = cues[position - 1];
      if (cue.kind === 'soundVolume' && cue.channel && previous?.kind === 'sound' &&
          previous.channel === cue.channel && previous.delay) at = Math.max(at, cueTime(line, previous));
      const group = times.get(at) ?? [];
      group.push({ ...cue, delay: at });
      times.set(at, group);
    }
    const timeline: AudioStep[] = times.has(0) ? [] : [entry];
    const shots: AudioClip[] = [];
    const stops = new Map<string, number>();
    for (const [at, group] of [...times].sort(([a], [b]) => a - b)) {
      tracks = new Map(tracks);
      const step:Beat = { at, tracks, stops:new Map(), shots:[] };
      for (const cue of group) applyCue(cue, index, step);
      for (const [key, fade] of step.stops) stops.set(key, fade);
      timeline.push(step);
      shots.push(...step.shots);
    }
    return { at: 0, tracks, shots, stops, timeline };
  });
}
