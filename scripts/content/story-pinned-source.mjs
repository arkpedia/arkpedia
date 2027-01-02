import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fetchAsset } from '../../lib/assets/githubRetry.mjs';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** Queue checked content and projection files. Commit only once all regions match. */
export function storySource(pin, root, fetchImpl, maxSourceBytes) {
  if (pin.repository !== 'arkpedia/arkpedia-data' || !/^[a-f0-9]{40}$/.test(pin.revision)) throw Error('Invalid Story source');
  const directory = path.join(root, '.cache/story-supplement');
  const pending = new Map();
  async function checked(name, hash) {
    if (!/^importer\/[a-z0-9/-]+\.json$/.test(name) || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid Story checksum ' + name);
    const cache = path.join(directory, pin.revision, name);
    let bytes = fs.existsSync(cache) && fs.readFileSync(cache);
    if (!bytes || sha256(bytes) !== hash) {
      const url = `https://raw.githubusercontent.com/${pin.repository}/${pin.revision}/${name}`;
      const response = await fetchAsset(url, { signal: AbortSignal.timeout(30000), redirect: 'error' }, { fetcher: fetchImpl });
      if (!response.ok) throw Error('Story catalogue HTTP ' + response.status);
      if (Number(response.headers.get('content-length')) > maxSourceBytes) throw Error('Story catalogue response too large');
      bytes = Buffer.from(await response.arrayBuffer());
      if (sha256(bytes) !== hash) throw Error('Mismatched Story catalogue checksum ' + name);
      pending.set(cache, bytes);
    }
    if (bytes.length > maxSourceBytes) throw Error('Story catalogue file too large ' + name);
    return JSON.parse(bytes.toString('utf8'));
  }
  function write() {
    for (const [name, content] of pending) {
      if (fs.existsSync(name) && fs.readFileSync(name).equals(Buffer.from(content))) continue;
      fs.mkdirSync(path.dirname(name), { recursive: true });
      fs.writeFileSync(name, content);
    }
  }
  return { checked, pending, directory, write };
}
