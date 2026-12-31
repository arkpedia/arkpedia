import { fetchAsset } from '@/lib/assets/assetRetry';
import { storySha256 } from './storyDigest';
import { LOCAL_STORY, storyReleaseUrl } from './storyRelease';
import { TERRA_INTRO_ROOT, TERRA_REVIEW_ROOT } from './terraReview';

const formats = { 'models3d-v16': 'TSM1', 'map-motion-v17': 'TMA1', relief: 'HEX1', cities: 'CTY1' } as const;
type Geometry = keyof typeof formats;
type Wrapper = { encoding: string; magic: string; bytes: number; sha256: string; data: string };

async function inflate(input: Uint8Array<ArrayBuffer>, size: number, signal: AbortSignal) {
  const output = new Uint8Array(size);
  if (typeof DecompressionStream !== 'function') {
    const { gunzipSync } = await import('fflate');
    signal.throwIfAborted();
    if (gunzipSync(input, { out: output }).length !== size) throw new Error('Incomplete Terra geometry');
    return output;
  }
  const reader = new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'), { signal }).getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw new Error('Oversized Terra geometry');
    }
    output.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) throw new Error('Incomplete Terra geometry');
  return output;
}

/** Validate the underlying mesh, including the format for this particular
 * renderer, before passing it across the WebGL boundary. */
export async function decodeTerraGeometry(kind: Geometry, file: Wrapper, signal: AbortSignal): Promise<ArrayBuffer> {
  const { encoding, magic, bytes, sha256, data } = file;
  if (encoding !== 'gzip+base64' || magic !== formats[kind] || !Number.isInteger(bytes) || bytes < 4 ||
    bytes > 1048576 || typeof data !== 'string' || data.length > 1500000 || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('Invalid Terra wrapper');
  }
  signal.throwIfAborted();
  const binary = atob(data);
  const compressed = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) compressed[i] = binary.charCodeAt(i);
  if (new DataView(compressed.buffer).getUint32(binary.length - 4, true) !== bytes) throw new Error('Invalid Terra size');
  const raw = await inflate(compressed, bytes, signal);
  if (String.fromCharCode(...raw.subarray(0, 4)) !== magic || await storySha256(raw) !== sha256) throw new Error('Invalid Terra geometry');
  signal.throwIfAborted();
  return raw.buffer;
}

export async function terraGeometry(kind: Geometry, id: string, signal: AbortSignal) {
  const intro = kind === 'relief' || kind === 'cities';
  const file = intro ? 'intro-v6/' + kind : kind + '/' + id;
  const url = LOCAL_STORY
    ? (intro ? TERRA_INTRO_ROOT + '/' + kind : TERRA_REVIEW_ROOT + '/' + file) + '.bin'
    : storyReleaseUrl('story-map/' + file + '.json');
  const response = await fetchAsset(url, { signal, priority: kind === 'map-motion-v17' ? 'low' : 'auto' });
  if (!response.ok) throw new Error('Missing Terra geometry');
  return LOCAL_STORY ? response.arrayBuffer() : decodeTerraGeometry(kind, await response.json(), signal);
}
