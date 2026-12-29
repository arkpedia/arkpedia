// Original Gryphline URLs remain in the archive for provenance and older readers.
// An API response may already name the live release, newer than the static export.
const PATH = /^\/content-art\/endfield-[a-f0-9]{64}(?:-thumb)?\.webp$/;
const PIN = /^https:\/\/assets\.arkpedia\.net\/arkpedia\/arkpedia-image-assets\/[a-f0-9]{40}\/content-art\/endfield-[a-f0-9]{64}(?:-thumb)?\.webp$/;
export function noticeArt(path: unknown) {
  return typeof path === 'string' && (PATH.test(path) || PIN.test(path)) ? path : '';
}

// Select the preview before resolving its release pin. Each file can have its own
// physical revision, so a resolved URL must never have its filename rewritten.
export const artAt = (path: string, width: number) => width <= 640 && PATH.test(path)
  ? path.replace(/(?:-thumb)?\.webp$/, '-thumb.webp') : path;
