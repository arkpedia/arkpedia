import { fetchAsset, assetAudioUrl, retryAssetMedia } from '@/lib/assets/assetRetry';
import { audioLibrary } from './storyReviewAudio';
import { AudioLookahead } from './storyAudioLookahead';
import { canWarmAudio } from './storyEffectLookahead';
import { audioSources } from './storyAudioSources';
import type { AudioClip, AudioFrame } from './storyAudioState';

export const STREAM_THRESHOLD = 4 * 1024 * 1024;
const PCM_BUDGET = 24 * 1024 * 1024;

export function shouldStream(file: string) {
  const size = audioLibrary.size(file);
  return !!size && (size.bytes > STREAM_THRESHOLD || size.pcm > PCM_BUDGET);
}

export function musicStarts(frames: AudioFrame[]) {
  const starts: AudioClip[] = [];
  frames.forEach((frame, line) => {
    for (const step of frame.timeline) {
      const clip = step.tracks.get('music');
      if (clip && clip.started === line && clip.delay === step.at) starts.push(clip);
    }
  });
  return starts;
}

// Finish an active intro first, then prepare both parts of the next cue.
// The media element used for long files never enters the PCM decode queue.
export function upcomingFiles(starts: readonly AudioClip[], line: number, at: number, follow?: string) {
  const selected = new Set<string>();
  let stream: string | undefined;
  let packed: string | undefined;
  let remaining = PCM_BUDGET;
  const add = (file?: string) => {
    if (!file || selected.has(file)) return;
    if (shouldStream(file)) { stream ??= file; return; }
    const pcm = audioLibrary.size(file)?.pcm ?? 0;
    if (selected.size >= 2) return;
    if (pcm > remaining) {
      // The intro and loop can exceed the decoded budget together. Keep
      // the loop compressed until playback claims it or the intro starts.
      if ((audioLibrary.size(file)?.bytes ?? Infinity) <= remaining) packed ??= file;
      return;
    }
    remaining -= pcm;
    selected.add(file);
  };
  add(follow);
  for (const clip of starts) {
    if (clip.started < line || (clip.started === line && clip.delay <= at)) continue;
    const { asset, intro } = audioSources(clip);
    if (!asset && !intro) continue;
    add(intro);
    add(asset);
    break;
  }
  return { decode: [...selected], stream, packed };
}

async function readScore(file: string, signal: AbortSignal) {
  const response = await fetchAsset(file, { signal, credentials:'omit', redirect:'error', priority:'low' });
  if (!response.ok || Number(response.headers.get('content-length')) > STREAM_THRESHOLD) throw Error('Unavailable music');
  return response.arrayBuffer();
}

export class MusicLookahead extends AudioLookahead<string> {
  private stream?: HTMLAudioElement;
  private packed?: { file: string; request: AbortController; bytes: Promise<ArrayBuffer | undefined> };

  constructor() {
    super(readScore, PCM_BUDGET, canWarmAudio, true);
  }

  prepare(next: ReturnType<typeof upcomingFiles>, ctx: AudioContext) {
    // A compressed loop becomes the very next track while its intro plays.
    // Hand the in-flight request to the decode queue instead of rereading it.
    const promoted = this.packed && next.decode.includes(this.packed.file) ? this.packed : undefined;
    if (promoted) this.packed = undefined;
    if (this.packed?.file !== next.packed) {
      this.clearPacked();
      if (next.packed && canWarmAudio() && !document.hidden) {
        const request = new AbortController();
        this.packed = { file:next.packed, request, bytes:readScore(next.packed, request.signal).catch(() => undefined) };
      }
    }
    this.update(next.decode, ctx, promoted);
    this.prepareStream(next.stream);
  }

  private clearPacked() {
    this.packed?.request.abort();
    this.packed = undefined;
  }

  prepareStream(file?: string) {
    if (!canWarmAudio() || document.hidden) file = undefined;
    const url = file && assetAudioUrl(file);
    if (url === this.stream?.src) return;
    if (this.stream) {
      this.stream.onerror = null;
      this.stream.removeAttribute('src');
      this.stream.load();
      this.stream = undefined;
    }
    if (!url || typeof Audio === 'undefined') return;
    const element = new Audio();
    element.crossOrigin = 'anonymous';
    element.preload = 'metadata';
    element.onerror = () => { retryAssetMedia(element); };
    element.src = url;
    this.stream = element;
  }

  takeStream(file: string) {
    if (this.stream?.src !== assetAudioUrl(file)) return;
    this.stream.onerror = null;
    const ready = this.stream;
    this.stream = undefined;
    return ready;
  }

  clear() {
    super.clear();
    this.clearPacked();
    this.prepareStream();
  }
}
