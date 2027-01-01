import { assetUrl, encodeAssetPath } from '../assets/assetUrl';
import type { MediaDeliveryMaps } from '../assets/mediaDelivery.mjs';
import files from './storyMediaFiles.json';
import supplement from '../../config/story-supplement.json';

/** The Story catalogue, reader and artwork are one immutable image package.
 * Keep it independent of the current page release's shared icon revisions. */
export const STORY_REVISION = 'cd758bf6e2f24b61805c019f63c70f64c2940dc2';
const repository = 'arkpedia-image-assets';
// Mirror run 52206245243 reused 234 covers and 14 marks. Keep exact
// filenames so the new atlas in that same folder and unrelated images
// never inherit a folder-wide override.
const media: MediaDeliveryMaps = {
  [repository]: { [STORY_REVISION]: { version: 2, baseRevision: STORY_REVISION, overrides: {}, files } },
};
export const STORY_ROOT = assetUrl(repository, STORY_REVISION, '', media);
export const LOCAL_STORY = process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1';

export function storyReleaseUrl(path: string) {
  const encoded = encodeAssetPath(path);
  if (encoded.split('/').some(part => !part || part === '.' || part === '..' || /%2f|%5c/i.test(part))) {
    throw new Error('Invalid Story package path');
  }
  return assetUrl(repository, STORY_REVISION, encoded, media);
}

// Catalogue records use site-relative paths. Avoid rebasing already
// resolved Story artwork onto the surrounding page's shared asset pin.
export function storyArtwork(src: string): string | undefined {
  if (LOCAL_STORY) return;
  if (src.startsWith(STORY_ROOT + 'story-')) return storyReleaseUrl(src.slice(STORY_ROOT.length));
  if (src.startsWith('/story-map/portraits/')) return storyReleaseUrl(src.slice(1));
  const file = src.match(/(\/story-(?:map|marks)\/[\w.-]+\.webp)$/)?.[1];
  if (!file) return;
  const resolved = storyReleaseUrl(file.slice(1));
  if (src === resolved || (src === file && !resolved.startsWith(STORY_ROOT))) return resolved;
}

const localReader = LOCAL_STORY || (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_READER === '1');
export const supplementedReader = !localReader && STORY_REVISION === supplement.package;

export function storyReaderUrl(file: string) {
  if (localReader) return '/story-reader/' + file + '.json';
  // This package has the external bookmarks but no native files for them.
  if (supplementedReader && /^sandbox_2(?:\/[0-6])?$/.test(file)) {
    return '/story-reader-supplement/' + supplement.revision + '/' + file + '.json';
  }
  return storyReleaseUrl('story-reader/' + file + '.json');
}
