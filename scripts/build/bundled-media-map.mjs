import { validateMediaDelivery } from '../../lib/assets/mediaDelivery.mjs';

const ENTRANCE_BASE = /^https:\/\/(?:assets\.arkpedia\.net|raw\.githubusercontent\.com)\/arkpedia\/([^/]+)\/([a-f0-9]{40})\/$/;
const ENTRANCE_FOLDER = /^event-transitions\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/;
const ASSET_URL = /https:\/\/(?:assets\.arkpedia\.net|raw\.githubusercontent\.com)\/arkpedia\/([a-z0-9-]+)\/([a-f0-9]{40})\/([^"'\s?#]*)/g;
const MODEL_PATH = /^models\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/;
const COMMIT = /^[a-f0-9]{40}$/;

function safeSegments(value) {
  return value.split('/').every(part => part && part !== '.' && part !== '..');
}

/** Narrow build-time maps for independently pinned or single-subtree catalogues
 * (event entrances -> event-transitions, dynamic art -> models, CCB UI art ->
 * content-art/contingency-contract). A revision referenced by any broad catalogue
 * or unrecognized layout keeps its complete map. Physical targets never change. */
export function bundledMediaMap(repository, revision, native, { entrances, dynamicArtText, ccbArt, fullReferences } = {}) {
  validateMediaDelivery({ [repository]: { [revision]: native } });
  const key = `${repository}/${revision}`;
  if (fullReferences?.has(key)) return native;

  const prefixes = new Set();

  const base = ENTRANCE_BASE.exec(entrances?.baseUrl ?? '');
  if (base && base[1] === repository && base[2] === revision) {
    const validEntrances = Array.isArray(entrances.entries) && entrances.entries.length > 0
      && entrances.entries.every(entry => typeof entry.folder === 'string' && ENTRANCE_FOLDER.test(entry.folder));
    if (!validEntrances) return native;
    prefixes.add('event-transitions');
  }

  if (typeof dynamicArtText === 'string' && dynamicArtText.length > 0) {
    let seen = false;
    for (const match of dynamicArtText.matchAll(ASSET_URL)) {
      if (match[1] !== repository || match[2] !== revision) continue;
      seen = true;
      const assetPath = match[3];
      if (!MODEL_PATH.test(assetPath) || !safeSegments(assetPath)) return native;
    }
    if (seen) prefixes.add('models');
  }

  if (ccbArt && ccbArt.repository === repository && ccbArt.revision === revision) {
    if (repository !== 'arkpedia-image-assets' || !COMMIT.test(revision)) return native;
    prefixes.add('content-art/contingency-contract');
    if (ccbArt.fullStagePreviewRevision === revision) prefixes.add('stages-images');
  }

  if (prefixes.size === 0) return native;
  return {
    ...native,
    overrides: Object.fromEntries(Object.entries(native.overrides)
      .filter(([group]) => [...prefixes].some(prefix => group === prefix || group.startsWith(`${prefix}/`)))),
  };
}
