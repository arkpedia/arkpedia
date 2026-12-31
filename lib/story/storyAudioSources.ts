import type { AudioClip } from './storyAudioState';
import { audioLibrary } from './storyReviewAudio';

/** Resolve the script cue through the validated catalogue only. */
export function audioSources(clip: AudioClip): { asset?: string; intro?: string } {
  if (clip.lane === 'effects') return { asset: audioLibrary.effect(clip) };
  return { asset: audioLibrary.music(clip.key), intro: clip.intro && audioLibrary.music(clip.intro) };
}
