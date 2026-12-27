// The portable build can run with just the IS tables and IS artwork.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
const sibling = name => basename(dirname(root)) === 'worktrees'
  ? resolve(root, '../../../..', name, '.claude/worktrees', basename(root))
  : resolve(root, '..', name);

export const tables = resolve(process.env.IS7_DATA_ROOT || sibling('arkpedia-data'), 'source/data/is-planner');
export const assets = resolve(process.env.IS7_ASSETS_ROOT || sibling('arkpedia-image-assets'));
export const table = file => JSON.parse(readFileSync(resolve(tables, file), 'utf8'));
export const defaultOutput = resolve(root, '.cache/IS7-Floors.html');

export function iconFile(path, assetRoot = assets) {
  if (!/^\/content-art\/integrated-strategies\/(?:[\w-]+\/)+[\w-]+\.webp$/.test(path)) {
    throw new Error('Unexpected IS7 artwork path: ' + path);
  }
  return resolve(assetRoot, '.' + path);
}
