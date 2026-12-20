import type { ContentRelease } from '../content/types';
import type { MediaDeliveryMaps } from './mediaDelivery.mjs';

// Server only. Read the same static Next build pin as the importer-shared assetUrl.
const bundledMedia: Readonly<MediaDeliveryMaps> = JSON.parse(process.env.ARKPEDIA_BUNDLED_MEDIA_DELIVERY || '{}');

/**
 * Next embeds the same fallback maps in this build's server and browser bundles.
 * assetUrl chooses the page map or its bundled fallback per repository and revision.
 * A bundled map may cover only a few folders even for the same revision, so omit
 * only exact copies. Compare once when adopting a release, before caching it.
 */
export function pageReleaseContext(context: ContentRelease, bundled = bundledMedia): ContentRelease {
  if (!context.media) return context;
  const { media, ...release } = context;
  const extra: MediaDeliveryMaps = {};
  for (const [repository, revisions] of Object.entries(media)) {
    for (const [revision, map] of Object.entries(revisions)) {
      const fallback = bundled[repository]?.[revision];
      if (fallback && JSON.stringify(fallback) === JSON.stringify(map)) continue;
      (extra[repository] ??= {})[revision] = map;
    }
  }
  return Object.keys(extra).length ? { ...release, media: extra } : release;
}
