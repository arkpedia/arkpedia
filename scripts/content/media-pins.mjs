import { readFile } from 'node:fs/promises';
import { assetReferences, publicFile, shardFor } from '../../workers/assets/contract.mjs';
import { fetchAsset } from '../../lib/assets/githubRetry.mjs';
import { MAX_READY_BYTES, MAX_READY_PINS, readyIdentity, validateReadiness } from '../../lib/assets/mediaReadiness.mjs';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
const storyMotionPin = () => json('config/story-motion.json');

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
  for (const path of ['data/dynamic-art.json', 'data/chibi-art.json']) {
    absolute(await readFile(path, 'utf8'));
  }
  // Only the medal background table is a list of standalone files. Leave
  // unfamiliar URLs and other metadata in the broad scan, even on a shared pin.
  const medals = await json('data/medal-set-layouts.json');
  const backgrounds = [];
  absolute(JSON.stringify(medals, function (key, value) {
    if (this !== medals.backgrounds || typeof value !== 'string') return value;
    const match = /^https:\/\/(?:raw\.githubusercontent\.com|assets\.arkpedia\.net)\/arkpedia\/(arkpedia-image-assets)\/([a-f0-9]{40})\/(profile-medals\/[a-zA-Z0-9_.-]+\.webp)$/.exec(value);
    if (!match) return value;
    const [, repository, revision, path] = match;
    backgrounds.push({ repository, revision, path });
    return null;
  }));
  add(await json('config/interface-art.json'));
  const project = await json('config/community-project-art.json');
  add(project);
  const ccb = await json('config/ccb-art.json');
  add(ccb);
  const banners = await json('config/pull-poll-art.json');
  absolute(JSON.stringify(banners));
  const items = await json('config/endfield-poll-items.json');
  absolute(JSON.stringify(items));
  for (const catalogue of [project, ccb]) {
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
  // A shared pin keeps every declared root. Any broad use wins over a projection.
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
  for (const art of Object.values(items)) {
    if (art?.repository !== undefined || art?.revision !== undefined) fixedImages(art, [art.path], 'item-icons');
  }
  for (const art of backgrounds) fixedImages(art, [art.path], 'profile-medals');
  // The reader constructs every film, scene and texture path under this manifest's root.
  const motion = await storyMotionPin();
  if (motion.repository !== 'arkpedia-image-assets') throw Error('Unexpected Story Reader media repository');
  if (motion.revision !== null) fixedImages(motion, ['story-motion/manifest.json'], 'story-motion');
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
  const ready = validateReadiness(JSON.parse(Buffer.concat(chunks).toString('utf8')), repository, revision);
  // The reader requires the exact approved URL, even when other art shares
  // older files. Refuse a missing or relocated folder before staging the app.
  if (repository === 'arkpedia-image-assets' && revision === (await storyMotionPin()).revision) {
    const { illustrations } = await json('lib/story/storyMotionManifest.json');
    const folders = ['story-motion', 'story-motion/videos'];
    for (const id of Object.keys(illustrations)) {
      const scene = 'story-motion/illustrations/' + id;
      folders.push(scene, scene + '/' + id + '[ui]');
    }
    for (const folder of folders) {
      const target = ready.native?.overrides[folder] ?? ready.native?.baseRevision ?? revision;
      const relocated = Object.entries(ready.native?.files ?? {}).some(([rev, groups]) => rev !== revision && Object.hasOwn(groups, folder));
      if (!ready.shards[await shardFor(folder + '/')] || target !== revision || relocated) {
        throw Error(`Missing or relocated Story Reader media: ${folder}`);
      }
    }
  }
  return ready;
}
