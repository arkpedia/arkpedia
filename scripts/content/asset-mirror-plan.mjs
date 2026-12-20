import { createHash } from 'node:crypto';
import { fetchAsset } from '../../lib/assets/githubRetry.mjs';
import { MAX_MANIFEST_BYTES } from '../../lib/content/manifestLimit.mjs';
import { readyIdentity } from '../../lib/assets/mediaReadiness.mjs';
import { collectMediaPins } from './media-pins.mjs';

// GitHub remains the release authority. Only immutable, verified payloads move to R2.
async function json(url, limit) {
  const response = await fetchAsset(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Cannot plan mirror: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > limit) throw new Error('Mirror plan input too large');
  return { value: JSON.parse(bytes), bytes };
}
const root = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data';
const { value: pointer } = await json(`${root}/live/current.json`, 2048);
if (!/^[a-f0-9]{40}$/.test(pointer.revision) || !/^[a-f0-9]{64}$/.test(pointer.manifestSha256)) throw new Error('Invalid live pointer');
const { value: manifest, bytes } = await json(`${root}/${pointer.revision}/release/manifest.json`, MAX_MANIFEST_BYTES);
if (createHash('sha256').update(bytes).digest('hex') !== pointer.manifestSha256 || manifest.release !== pointer.release) throw new Error('Live manifest integrity failure');
const { pins } = await collectMediaPins();
for (const [repository, revision] of Object.entries(manifest.assets)) pins.push({ repository, revision });
pins.push({ repository: 'arkpedia-data', revision: pointer.revision });
console.log(JSON.stringify([...new Map(pins.map(pin => [readyIdentity(pin), pin])).values()], null, 2));
