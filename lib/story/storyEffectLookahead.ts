import { fetchAsset } from '@/lib/assets/assetRetry';
import type { AudioFrame } from './storyAudioState';
import { audioLibrary } from './storyReviewAudio';
import { AudioLookahead } from './storyAudioLookahead';

type Link = { saveData?: boolean; effectiveType?: string; downlink?: number };
type Asset = string;
const MAX_BYTES = 512 * 1024;

export function canWarmEffects(link?: Link) {
  return !link?.saveData && !['slow-2g','2g'].includes(link?.effectiveType ?? '') && (link?.downlink ?? 10) >= 1.5;
}

export const canWarmAudio = () => typeof navigator === 'undefined' || canWarmEffects((navigator as Navigator & { connection?: Link }).connection);

/** Consider only future starts, including delayed beats on this line.
 * Carrying a loop forward or adjusting its gain isn't a second start. */
export function upcomingEffects(frames: readonly AudioFrame[], line: number, at: number,
  cached: (asset: Asset) => boolean) {
  const next = new Set<Asset>();
  for (let i = line; i < Math.min(frames.length, line + 4); i++) {
    for (const beat of frames[i].timeline) {
      if (i === line && beat.at <= at) continue;
      for (const clip of [...beat.shots, ...beat.tracks.values()]) {
        if (clip.lane !== 'effects' || clip.started !== i || clip.delay !== beat.at) continue;
        const asset = audioLibrary.effect(clip);
        if (!asset || cached(asset) || (audioLibrary.size(asset)?.bytes ?? 0) > MAX_BYTES) continue;
        next.add(asset);
        if (next.size === 2) return [...next];
      }
    }
  }
  return [...next];
}

export class EffectLookahead extends AudioLookahead<Asset> {
  constructor() {
    super(async (asset, signal) => {
      const response = await fetchAsset(asset, { signal, credentials:'omit', redirect:'error', priority:'low' });
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) throw Error('Effect unavailable');
      return response.arrayBuffer();
    }, 3 * 1024 * 1024, canWarmAudio);
  }
}
