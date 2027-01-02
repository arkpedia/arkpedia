import { assetUrl, encodeAssetPath } from '../assets/assetUrl';
import type { MediaDeliveryMaps } from '../assets/mediaDelivery.mjs';
import files from './storyMediaFiles.json';
import supplement from '../../config/story-supplement.json';
import catalogue from '../../config/story-catalogue-supplement.json';
import { LOCAL_STORY, localReader, STORY_REVISION } from './storyPackage';

/** The Story catalogue, reader and artwork are one immutable image package.
 * Keep it independent of the current page release's shared icon revisions. */
export { LOCAL_STORY, STORY_REVISION };
const repository = 'arkpedia-image-assets';
// Mirror run 52206245243 reused 234 covers and 14 marks. Keep exact
// filenames so the new atlas in that same folder and unrelated images
// never inherit a folder-wide override.
const media: MediaDeliveryMaps = {
  [repository]: { [STORY_REVISION]: { version: 2, baseRevision: STORY_REVISION, overrides: {}, files } },
};
export const STORY_ROOT = assetUrl(repository, STORY_REVISION, '', media);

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

export const supplementedReader = !localReader && STORY_REVISION === supplement.package;
export const catalogueReader = !localReader && STORY_REVISION === catalogue.package;
const modules = new Set(catalogue.routes.modules.map(suffix => 'uniequip_' + suffix));
const extensions: Record<string, number[]> = catalogue.routes.extensions;
const standalone: Record<string, number[]> = catalogue.routes.standalone;
const catalogueUrl = (file: string) => '/story-reader-supplement/' + catalogue.revision + '/' + file + '.json';

/** Chapters with both package and supplemental episodes retain their own stats. */
export function storyExtensionUrl(id?: string) {
  return catalogueReader && id && Object.hasOwn(extensions, id) ? catalogueUrl(id) : undefined;
}

export function isCompanionEpisode(id: string, index: number) {
  if (!catalogueReader) return false;
  if (modules.has(id)) return index === 0;
  if (Object.hasOwn(standalone, id)) return standalone[id].includes(index);
  return Object.hasOwn(extensions, id) && extensions[id].includes(index);
}

function catalogueFile(file: string) {
  const match = /^([a-z0-9_]+)(?:\/(0|[1-9]\d*))?$/.exec(file);
  if (!match) return false;
  const [, id, index] = match;
  return index === undefined ? modules.has(id) || Object.hasOwn(standalone, id) : isCompanionEpisode(id, Number(index));
}

export function storyReaderUrl(file: string) {
  if (localReader) return '/story-reader/' + file + '.json';
  if (catalogueReader && catalogueFile(file)) return catalogueUrl(file);
  // This package has the external bookmarks but no native files for them.
  if (supplementedReader && /^sandbox_2(?:\/[0-6])?$/.test(file)) {
    return '/story-reader-supplement/' + supplement.revision + '/' + file + '.json';
  }
  return storyReleaseUrl('story-reader/' + file + '.json');
}
