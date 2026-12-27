import { readFile } from 'node:fs/promises';
import { assetReferences, publicFile } from '../../workers/assets/contract.mjs';
import { fetchAsset } from '../../lib/assets/githubRetry.mjs';
import { MAX_READY_BYTES, MAX_READY_PINS, readyIdentity, validateReadiness } from '../../lib/assets/mediaReadiness.mjs';

const json = async path => JSON.parse(await readFile(path, 'utf8'));

// Both the build and the mirror need every code-owned pin. Keep structured
// artwork distinct from the absolute URLs found in generated game records.
export async function collectMediaPins() {
  const unique = new Map();
  function add({ repository, revision }) {
    if (repository === 'arkpedia-data') throw Error('Expected a public media repository');
    unique.set(readyIdentity({ repository, revision }), { repository, revision });
    if (unique.size > MAX_READY_PINS) throw Error('Too many bundled media pins');
  }
  const absolute = text => assetReferences(text).forEach(add);
  for (const [repository, revision] of Object.entries(await json('data/assets/revisions.json'))) add({ repository, revision });
  for (const path of ['data/dynamic-art.json', 'data/chibi-art.json', 'data/medal-set-layouts.json']) {
    absolute(await readFile(path, 'utf8'));
  }
  add(await json('config/interface-art.json'));
  const project = await json('config/community-project-art.json');
  add(project);
  const ccb = await json('config/ccb-art.json');
  add(ccb);
  const banners = await json('config/pull-poll-art.json');
  absolute(JSON.stringify(banners));
  for (const catalogue of [project, ccb, await json('config/endfield-poll-items.json')]) {
    absolute(JSON.stringify(catalogue));
    for (const art of Object.values(catalogue)) {
      if (art?.repository !== undefined || art?.revision !== undefined) add(art);
    }
  }
  const entrances = await json('config/event-entrances.json');
  const dormScenes = await json('config/dorm-scenes.json').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  // Scope a base URL only if none of the broad catalogues also uses this pin.
  for (const catalogue of [entrances, dormScenes]) if (catalogue) absolute(JSON.stringify({ ...catalogue, baseUrl: '' }));
  const fullReferences = new Set(unique.keys());
  for (const catalogue of [entrances, dormScenes]) if (catalogue) absolute(catalogue.baseUrl ?? '');
  // Only these two consumers read from fixed image directories. A shared
  // pin keeps every declared root, and any broad use wins over a projection.
  const imageRoots = new Map();
  function fixedImages(pin, paths, root) {
    const key = readyIdentity(pin);
    const shared = unique.has(key) && !imageRoots.has(key);
    add(pin);
    if (shared || pin.repository !== 'arkpedia-image-assets' || !Array.isArray(paths) || !paths.length
      || !paths.every(path => publicFile(pin.repository, path) && path.startsWith(root + '/'))) {
      fullReferences.add(key);
      return;
    }
    if (!imageRoots.has(key)) imageRoots.set(key, new Set());
    imageRoots.get(key).add(root);
  }
  if (ccb.fullStagePreviewRevision !== undefined || ccb.fullStagePreviews?.length) {
    fixedImages({ repository: ccb.repository, revision: ccb.fullStagePreviewRevision }, ccb.fullStagePreviews, 'stages-images');
  }
  for (const art of Object.values(banners)) {
    if (typeof art !== 'string') fixedImages(art, [art.path], 'headhunting-banner-images');
  }
  return { pins: [...unique.values()], entrances, dormScenes, fullReferences, imageRoots };
}

export async function publicReadiness({ repository, revision }) {
  const key = readyIdentity({ repository, revision });
  const response = await fetchAsset(`https://assets.arkpedia.net/__ready/${key}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok || !response.body) throw Error(`Public media not ready: ${key} (${response.status})`);
  const chunks = [];
  let length = 0;
  for await (const bytes of response.body) {
    length += bytes.length;
    if (length > MAX_READY_BYTES) throw Error('Oversized public media readiness');
    chunks.push(bytes);
  }
  return validateReadiness(JSON.parse(Buffer.concat(chunks).toString('utf8')), repository, revision);
}
