import type { AudioLane } from './storyAudioState';

export interface StoryAudioPreferences {
  music: boolean;
  effects: boolean;
  muted: boolean;
  /** Existing profiles without a master level play at the saved lane levels. */
  master?: number;
  volume: Record<AudioLane, number>;
}

export function validStoryAudio(value: unknown): value is StoryAudioPreferences {
  const v = value as Partial<StoryAudioPreferences> | null;
  return !!v && Object.keys(v).length === (v.master === undefined ? 4 : 5) && !Array.isArray(v) && !!v.volume
    && (v.master === undefined || typeof v.master === 'number' && v.master >= 0 && v.master <= 1)
    && Object.keys(v.volume).length === 2 && !Array.isArray(v.volume)
    && typeof v.music === 'boolean' && typeof v.effects === 'boolean' && typeof v.muted === 'boolean'
    && [v.volume?.music, v.volume?.effects].every(n => typeof n === 'number' && n >= 0 && n <= 1);
}

/** Scale playback only. Stored lane levels and mute choices stay independent. */
export function storyPlaybackVolume({ volume, master = 1 }:StoryAudioPreferences) {
  return { music:volume.music * master, effects:volume.effects * master };
}

export function storyFilmVolume(options:StoryAudioPreferences) {
  const level = storyPlaybackVolume(options);
  return Math.max(options.music ? level.music : 0, options.effects ? level.effects : 0);
}

// Only the soundtrack opt-in carries over. Queue autoplay governs the next
// song in a personal queue, not whether a page may start playing sound.
export function inheritedStoryAudio(events: boolean, consent: boolean, volume: number, busy: boolean): StoryAudioPreferences {
  const enabled = events && consent && volume > 0 && !busy;
  const level = volume > 0 ? Math.min(volume / 100, 1) : .5;
  return { music: enabled, effects: enabled, muted: false, volume: { music: level, effects: level } };
}

export function toggleStoryMute(prefs: StoryAudioPreferences): StoryAudioPreferences {
  if (!prefs.music && !prefs.effects) return { ...prefs, music: true, effects: true, muted: false };
  return { ...prefs, muted: !prefs.muted };
}
