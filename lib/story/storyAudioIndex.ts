import { fetchAsset } from '@/lib/assets/assetRetry';
import { storySha256 } from './storyDigest';
import { storyReleaseUrl } from './storyRelease';

// story-release.json → audio.index for the immutable Story revision.
const INDEX_SHA256 = '1e92217ab2ca2a9cc492c4a1fb78e9ee155e907b56b94cd80f3bf1c7f1705f1a';

interface AudioEntry {
  path: string;
  bytes: number;
  duration: number;
  channels: number;
  sha256: string;
}

interface Index {
  schemaVersion: number;
  bgm: Record<string, AudioEntry>;
  sfx: Record<string, AudioEntry>;
}

// Resolve only bank-relative filenames from the pinned release. A script cue
// is always a map key, never a path, and the same file can serve either lane.
export function parseAudioIndex(index: Index) {
  if (index?.schemaVersion !== 1) throw Error('Unsupported story audio index');
  const sizes = new Map<string, { bytes:number; pcm:number }>();
  const bgm = new Map<string, string>();
  const sfx = new Map<string, string>();
  const effectSeconds = new Map<string, number>();
  for (const lane of ['bgm', 'sfx'] as const) {
    const bank = index[lane];
    if (!bank || typeof bank !== 'object' || Array.isArray(bank)) throw Error('Missing story audio bank');
    for (const [key, entry] of Object.entries(bank)) {
      const { path, bytes, channels, duration, sha256 } = entry;
      const pcm = Math.ceil(duration * channels * 24000 * 4);
      const shared = lane === 'sfx' && key === 'm_avg_decisivebattle_loop';
      const prefix = 'story-audio/' + (shared ? 'bgm' : lane) + '/' + key;
      if (!/^[a-z0-9_'-]+$/.test(key) || (path !== prefix + '.mp3' && path !== prefix + '.wav') ||
        !Number.isSafeInteger(bytes) || bytes <= 0 || (channels !== 1 && channels !== 2) ||
        !Number.isFinite(duration) || !Number.isSafeInteger(pcm) || pcm <= 0 ||
        !/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid story audio entry');
      const url = storyReleaseUrl(path);
      if (shared && (bgm.get(key) !== url || index.bgm[key].sha256 !== sha256 ||
        sizes.get(url)?.bytes !== bytes || sizes.get(url)?.pcm !== pcm)) throw Error('Conflicting story audio entry');
      (lane === 'bgm' ? bgm : sfx).set(key, url);
      if (lane === 'sfx') effectSeconds.set(key, duration);
      sizes.set(url, { bytes, pcm });
    }
  }
  return { bgm, sfx, sizes, effectSeconds };
}

type AudioIndex = ReturnType<typeof parseAudioIndex>;
let catalogue: AudioIndex | undefined;
let pending: Promise<void> | undefined;
export const storyAudioIndex = () => catalogue;

/** One shared request while playback is enabled. A failed load can be retried. */
export function loadAudioIndex() {
  if (catalogue) return Promise.resolve();
  return pending ??= fetchAsset(storyReleaseUrl('story-audio/index.json'), {
    credentials:'omit', redirect:'error',
  }).then(async response => {
    if (!response.ok) throw Error('Story audio index unavailable');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (await storySha256(bytes) !== INDEX_SHA256) throw Error('Unexpected story audio index');
    catalogue = parseAudioIndex(JSON.parse(new TextDecoder().decode(bytes)));
  }).finally(() => { pending = undefined; });
}
