import { LOCAL_STORY } from './storyRelease';
import { storyAudioIndex } from './storyAudioIndex';
import type { AudioClip } from './storyAudioState';
import { canShowTerraReview } from './terraReview';

/** The private review build supplies a fixed inventory of reviewed effect
 * stems only. Story text can never supply a URL, directory or music source. */
export function reviewEffects(raw?: string) {
  if (!raw) return new Set<string>();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return new Set(parsed.filter((key): key is string =>
      typeof key === 'string' && (/^(?!m_)[a-z0-9_-]+$/.test(key) || key === "d_avg_walk_kal'tsit_loop")));
  } catch { /* A missing or invalid local manifest is ignored. */ }
  return new Set<string>();
}
const effects = reviewEffects(process.env.NEXT_PUBLIC_LOCAL_TERRA_SFX);
const supplied = reviewLibraryEffects(process.env.NEXT_PUBLIC_LOCAL_TERRA_LIBRARY_SFX);

function gameEffect(clip: Pick<AudioClip, 'key' | 'lane'>) {
  if (clip.lane !== 'effects') return;
  if (!LOCAL_STORY) return storyAudioIndex()?.sfx.get(clip.key);
  if (!canShowTerraReview()) return;
  // One scripted PlaySound uses this exact music file, with effect timing and gain.
  if (clip.key === 'm_avg_decisivebattle_loop') return libraryMusic(clip.key);
  if (effects.has(clip.key)) return '/story-audio/sfx/' + clip.key + '.mp3';
  return supplied.paths.get(clip.key);
}

// No automatic music lookup outside an explicitly configured private build.
// The launcher verifies these individual files, never an entire directory.
function reviewLibrary(pattern: RegExp, raw?: string) {
  const paths = new Map<string, string>();
  const sizes = new Map<string, { bytes: number; pcm: number }>();
  if (raw) {
    try {
      for (const [name, fields] of Object.entries(JSON.parse(raw))) {
        const key = pattern.exec(name)?.[1];
        if (!key || !Array.isArray(fields) || fields.length !== 2 ||
          !fields.every(n => Number.isSafeInteger(n) && n > 0)) continue;
        if (paths.has(key)) throw Error('Duplicate library stem');
        const url = '/local-story-library-v49/' + name;
        paths.set(key, url);
        sizes.set(url, { bytes:fields[0], pcm:fields[1] });
      }
    } catch {
      paths.clear();
      sizes.clear();
    }
  }
  return { paths, sizes };
}

export function reviewMusic(raw?: string) {
  return reviewLibrary(/^(m_[a-z0-9_]+|d_avg_ekg_loop|d_avg_prommelody_throughdoor)\.(?:mp3|wav)$/, raw);
}

// These private PlaySound recordings have their own pinned inventory. Only
// the two named music-bank effects can cross the usual filename boundary.
export function reviewLibraryEffects(raw?: string) {
  return reviewLibrary(/^(d_avg_(?!(?:ekg_loop|prommelody_throughdoor)\.)[a-z0-9_]+|m_avg_thedeathofwitchking_piano_loop|m_bat_white_trans)\.mp3$/, raw);
}

const score = reviewMusic(process.env.NEXT_PUBLIC_LOCAL_TERRA_MUSIC);
const librarySize = (url: string) => LOCAL_STORY
  ? score.sizes.get(url) ?? supplied.sizes.get(url) : storyAudioIndex()?.sizes.get(url);

function libraryMusic(key: string) {
  if (!LOCAL_STORY) return storyAudioIndex()?.bgm.get(key);
  if (canShowTerraReview()) return score.paths.get(key);
}

export const audioLibrary = { music: libraryMusic, effect: gameEffect, size: librarySize };
