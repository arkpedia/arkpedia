import type { AudioLane } from './storyAudioState';

export interface StoryAudioPreferences {
  music: boolean;
  effects: boolean;
  muted: boolean;
  volume: Record<AudioLane, number>;
}

export function validStoryAudio(value: unknown): value is StoryAudioPreferences {
  const v = value as Partial<StoryAudioPreferences> | null;
  return !!v && Object.keys(v).length === 4 && !Array.isArray(v) && !!v.volume
    && Object.keys(v.volume).length === 2 && !Array.isArray(v.volume)
    && typeof v.music === 'boolean' && typeof v.effects === 'boolean' && typeof v.muted === 'boolean'
    && [v.volume?.music, v.volume?.effects].every(n => typeof n === 'number' && n >= 0 && n <= 1);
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
