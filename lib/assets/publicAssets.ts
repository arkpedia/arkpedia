import index from './publicAssetIndex.cjs';
import assetFolders from '@/config/asset-folders.json';

// Generated from this checkout by next.config.js before build/dev compilation.
// Keep URL resolution independent of artwork being present in a server function.
const folders = new Map(index.folders.map(([folder, names]) => [folder, new Set(names)]));
const relative = (value: string) => value.replace(/^\/+|\/+$/g, '');
export function publicFiles(folder: string): string[] { return [...(folders.get(relative(folder)) ?? [])]; }
export function publicFileExists(file: string): boolean {
  const path = relative(file);
  const split = path.lastIndexOf('/');
  const folder = split < 0 ? '' : path.slice(0, split);
  return folders.get(folder)?.has(path.slice(split + 1)) ?? false;
}
export function publicFileVersion(file: string): string | undefined { return index.hashes[relative(file)]; }

/* The top-level folders the site routes to an asset repository (config/asset-folders.json).
   A file the index lists in a folder the site does not map yet is published but not served:
   lib/content/urls.ts hands back its bare path, which 404s. */
const servedFolders = new Set(Object.entries(assetFolders).flatMap(([key, value]) => (key !== 'about' && Array.isArray(value) ? value : [])));
/** Published by the pinned asset repositories AND in a folder the site serves: safe to draw. */
export function servedAssetExists(file: string): boolean {
  return publicFileExists(file) && servedFolders.has(relative(file).split('/', 1)[0]);
}
