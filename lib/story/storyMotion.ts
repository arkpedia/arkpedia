import { assetUrl, encodeAssetPath } from '../assets/assetUrl';
import { fetchAsset } from '../assets/githubRetry.mjs';
import type { StoryPanelCue } from './nativeStory';
import { approvedStoryMotion } from './storyMotionApproval';
import { STORY_REVISION } from './storyRelease';

// Script identifiers are lookup keys only. Neither commands nor inventory
// entries provide paths, origins, media types or redirects.
export const storyFilms = {
  '01':'01.mp4', '02':'02.mp4', '03':'03.mp4', main_13_01:'main_13_01.mp4', ss01:'SS01.mp4', ta02:'TA02.mp4',
};
export type StoryFilm = keyof typeof storyFilms;
type Art = NonNullable<StoryPanelCue['animeKv']>;
export const storyIllustrations = [
  'act3mainss_01','act3mainss_02','act4mainss_01','act47side_01','act49side_01','act49side_02',
] as const satisfies readonly Art[];
export const motionLimits = { film:32_000_000, document:4_000_000, texture:16_000_000, pixels:10_000_000 };
type Entry = { bytes:number; sha256:string };
type Film = Entry & { codec:'vp9' | 'h264' };
type FilmProgress = (percent:number) => void;
type Illustration = { document:Entry; textures:Entry[] };
export type StoryMotionInventory = {
  version:1; storyRevision:string; repository:'arkpedia-image-assets'; assetRevision:string;
  films:Partial<Record<StoryFilm, Film>>;
  illustrations:Partial<Record<Art, Illustration>>;
};

function only(value:unknown, keys:readonly string[]) {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).every(key => keys.includes(key));
}
function validEntry(value:Entry, maximum:number, film = false) {
  return only(value, film ? ['bytes','sha256','codec'] : ['bytes','sha256']) &&
    Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= maximum &&
    typeof value.sha256 === 'string' && /^[a-f0-9]{64}$/.test(value.sha256);
}
function validIllustration(value:Illustration) {
  return only(value, ['document','textures']) && validEntry(value.document, motionLimits.document) &&
    Array.isArray(value.textures) && value.textures.length > 0 && value.textures.length <= 100 &&
    Array.from(value.textures).every(entry => validEntry(entry, motionLimits.texture)) &&
    value.textures.reduce((size, entry) => size + entry.bytes, 0) <= 24_000_000;
}
function validInventory(value:StoryMotionInventory) {
  return only(value, ['version','storyRevision','repository','assetRevision','films','illustrations']) &&
    value.version === 1 && value.storyRevision === STORY_REVISION && value.repository === 'arkpedia-image-assets' &&
    typeof value.assetRevision === 'string' && /^[a-f0-9]{40}$/.test(value.assetRevision) &&
    only(value.films, Object.keys(storyFilms)) && only(value.illustrations, storyIllustrations) &&
    Object.values(value.films).every(entry => validEntry(entry, motionLimits.film, true) &&
      (entry.codec === 'vp9' || entry.codec === 'h264')) &&
    Object.values(value.illustrations).every(validIllustration);
}

// The asset store accepts a JSON array of base64 strings. Each represents
// 48 KiB of the original MP4, except the last. Match each delimiter and the
// canonical padding even when the network splits a string across reads.
function movieEnvelope(bytes:number, invalid:(message:string) => Error) {
  const block = 48 * 1024;
  const encoded = (n:number) => 4 * Math.ceil(n / 3);
  const length = encoded(bytes) + 3 * Math.ceil(bytes / block) + 1;
  const buffer = new Uint8Array(encoded(Math.min(bytes, block)) + 4);
  const decoder = new TextDecoder('utf-8', { fatal:true, ignoreBOM:true });
  let received = 0, offset = 0, remaining = bytes;
  return new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk, output) {
      received += chunk.byteLength;
      if (received > length) throw invalid('Oversized Story film envelope');
      for (let i = 0; i < chunk.byteLength;) {
        const size = Math.min(remaining, block);
        const last = size === remaining;
        const end = 2 + encoded(size);
        const needed = end + (last ? 2 : 1);
        const take = Math.min(needed - offset, chunk.byteLength - i);
        buffer.set(chunk.subarray(i, i + take), offset);
        i += take;
        offset += take;
        if (offset < needed) continue;
        // ["...","..."] with no spaces, escapes, or trailing newline.
        if (buffer[0] !== (remaining === bytes ? 91 : 44) || buffer[1] !== 34 ||
            buffer[end] !== 34 || last && buffer[end + 1] !== 93) throw invalid('Invalid Story film envelope');
        let text:string, binary:string;
        try {
          text = decoder.decode(buffer.subarray(2, end));
          binary = atob(text);
        } catch { throw invalid('Invalid Story film chunk'); }
        if (binary.length !== size || btoa(binary) !== text) throw invalid('Invalid Story film chunk');
        const data = new Uint8Array(size);
        for (let j = 0; j < size; j++) data[j] = binary.charCodeAt(j);
        output.enqueue(data);
        offset = 0;
        remaining -= size;
      }
    },
    flush() {
      if (received !== length || remaining || offset) throw invalid('Incomplete Story film envelope');
    },
  });
}

// Verify the original bytes before attaching a decoder. No whole-file
// base64 string, decoded ArrayBuffer or unverified object URL is needed.
async function verifiedFile(url:string, name:string, type:'application/json'|'image/png'|'video/mp4',
  entry:Entry, signal:AbortSignal, onProgress?:FilmProgress, cache:'default'|'reload' = 'default'):Promise<File> {
  const { sha256 } = await import('@noble/hashes/sha2.js');
  signal.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort();
  // Chromium turns a rejected transform into a generic fetch error while
  // forming the blob. Record local validation failures at the source.
  let corrupt = false;
  const invalid = (message:string) => { corrupt = true; return new Error(message); };
  // A slow mobile transfer may take minutes. Limit stalls before the first
  // bytes and between chunks, without discarding a progressing download.
  let timeout = setTimeout(stop, 90_000);
  signal.addEventListener('abort', stop, { once:true });
  try {
    onProgress?.(0);
    const response = await fetchAsset(url, { signal:controller.signal, mode:'cors', credentials:'omit', cache, redirect:'error' });
    const film = type === 'video/mp4';
    const mime = film ? 'application/json' : type;
    if (response.status !== 200 || response.redirected || !response.body) throw new Error('Unavailable Story media');
    if (response.headers.get('content-type')?.split(';')[0].trim() !== mime) throw invalid('Wrong Story media type');
    const hash = sha256.create();
    let bytes = 0, percent = 0;
    const input = film ? response.body.pipeThrough(movieEnvelope(entry.bytes, invalid)) : response.body;
    const stream = input.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
      transform(chunk, output) {
        if (!chunk.byteLength) return;
        bytes += chunk.byteLength;
        if (bytes > entry.bytes) throw invalid('Oversized Story media');
        clearTimeout(timeout);
        timeout = setTimeout(stop, 90_000);
        hash.update(chunk);
        // Count decoded bytes once per whole percent. Reserve 100 for a verified file.
        if (onProgress && !controller.signal.aborted) {
          const next = Math.min(99, Math.floor(bytes * 100 / entry.bytes));
          if (next !== percent) { percent = next; onProgress(next); }
        }
        output.enqueue(chunk);
      },
    }));
    const blob = await new Response(stream).blob();
    controller.signal.throwIfAborted();
    if (bytes !== entry.bytes || Array.from(hash.digest(), b => b.toString(16).padStart(2, '0')).join('') !== entry.sha256)
      throw invalid('Invalid Story media');
    onProgress?.(100);
    return new File([blob], name, { type });
  } catch (error) {
    // A cached 200 can contain stale or damaged bytes. Bypass that entry
    // exactly once. Never repeat a missing, offline, stalled or cancelled read.
    if (cache === 'reload' || controller.signal.aborted || !corrupt) throw error;
  } finally {
    controller.abort();
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
  }
  return verifiedFile(url, name, type, entry, signal, onProgress, 'reload');
}

export function storyMotionPackage(inventory:StoryMotionInventory | null) {
  if (!inventory || !validInventory(inventory)) return;
  const { repository, assetRevision, films, illustrations } = inventory;
  // Do not inherit another release's folder overrides from the page bundle.
  const media = { [repository]:{ [assetRevision]:{ version:1 as const, baseRevision:assetRevision, overrides:{} } } };
  const path = (file:string) => {
    const url = assetUrl(repository, assetRevision, encodeAssetPath('story-motion/' + file), media);
    if (!url.startsWith('https://assets.arkpedia.net/arkpedia/' + repository + '/' + assetRevision + '/story-motion/')) {
      throw new Error('Unapproved Story media origin');
    }
    return url;
  };
  return {
    film(key:StoryFilm) {
      if (!Object.hasOwn(films, key)) return;
      const film = films[key]!;
      const name = storyFilms[key];
      return {
        codec:film.codec,
        load:(signal:AbortSignal, onProgress?:FilmProgress) => verifiedFile(path('videos/' + name + '.json'), name, 'video/mp4', film, signal, onProgress),
      };
    },
    illustration(key:Art) {
      if (!Object.hasOwn(illustrations, key)) return;
      const { document, textures } = illustrations[key]!;
      const name = key + '[ui]';
      const root = 'illustrations/' + key + '/' + name;
      return {
        count:textures.length,
        document:(signal:AbortSignal) => verifiedFile(path(root + '.json'), name + '.json', 'application/json', document, signal),
        texture(index:number, signal:AbortSignal) {
          if (!Number.isInteger(index) || index < 0 || index >= textures.length) throw new Error('Unknown Story texture');
          const texture = textures[index];
          return verifiedFile(path(root + '/' + index + '.png'), index + '.png', 'image/png', texture, signal);
        },
      };
    },
  };
}

export const storyMotion = storyMotionPackage(approvedStoryMotion);
