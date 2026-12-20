import { readFile } from 'node:fs/promises';
import { assetReferences } from '../../workers/assets/contract.mjs';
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
  const project = await json('config/community-project-art.json');
  add(project);
  const ccb = await json('config/ccb-art.json');
  add(ccb);
  if (ccb.fullStagePreviewRevision !== undefined || ccb.fullStagePreviews?.length) {
    add({ repository: ccb.repository, revision: ccb.fullStagePreviewRevision });
  }
  for (const catalogue of [project, ccb, await json('config/pull-poll-art.json'), await json('config/endfield-poll-items.json')]) {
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
  return { pins: [...unique.values()], entrances, dormScenes, fullReferences };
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
