/**
 * The live consumers of a content release (config/production.json contentReaders): the
 * Cloudflare production Worker today. The release gate asks them what code they run
 * (scripts/content/deploy-gate.mjs) and the page refresh calls them
 * (scripts/content/refresh-pages.mjs). Vercel upload targets were removed with Vercel
 * hosting (docs/development/vercel-retirement.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { channelFor } from '../content/channel.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
/** The branch whose release production serves (prepare-content.yml's scheduled run): the gate's
 *  default, and the one whose deploy re-runs a held release. Only main is registered as a publishing channel. */
export const RELEASE_BRANCH = 'main';

/** The live consumers of published content, each checked, or an error naming what is wrong. */
export function readContentReaders(config = JSON.parse(fs.readFileSync(path.join(root, 'config/production.json'), 'utf8'))) {
  const readers = config.contentReaders ?? [];
  if (!Array.isArray(readers)) throw new Error('config/production.json contentReaders must be a list');
  const seen = new Set();
  return readers.map((entry, index) => {
    const where = `config/production.json contentReaders[${index}]`;
    if (!NAME.test(entry?.name ?? '') || seen.has(entry.name)) throw new Error(`${where}: invalid or duplicate reader name`);
    seen.add(entry.name);
    const url = new URL(entry.url);
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error(`${where}: reader needs a bare https origin`);
    if (!BRANCH.test(entry.branch ?? '')) throw new Error(`${where}: reader needs a branch`);
    channelFor(entry.branch);
    if (typeof entry.live !== 'boolean' || typeof entry.refresh !== 'boolean') throw new Error(`${where}: live and refresh must be booleans`);
    if (Object.keys(entry).some(key => !['name', 'url', 'branch', 'live', 'refresh'].includes(key))) throw new Error(`${where}: unexpected content reader field`);
    return { name: entry.name, url: url.origin, branch: entry.branch, live: entry.live, refresh: entry.refresh };
  });
}

/** The live content readers of the branch whose release a content run publishes:
 *  ARKPEDIA_RELEASE_BRANCH, which Prepare content release's channel step sets
 *  (scripts/content/channel.mjs), else main. The release gate asks them what they run
 *  (scripts/content/deploy-gate.mjs) and the page refresh calls them (scripts/content/
 *  refresh-pages.mjs). One not switched on yet, or following another branch, runs other code
 *  and is not a production release gate. */
export function releaseDeployments(env = process.env, deployments = readContentReaders()) {
  const branch = env.ARKPEDIA_RELEASE_BRANCH || RELEASE_BRANCH;
  return deployments.filter(deployment => deployment.live && deployment.branch === branch);
}
