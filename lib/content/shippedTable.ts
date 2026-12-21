import fs from 'fs';
import path from 'path';

/**
 * Tables the Worker reads from its own static files instead of compiling them into handler.mjs,
 * the one bundle every cold start loads (docs/development/cloudflare-workers.md). Each is copied
 * to public/_tables/ by scripts/build/ship-tables.mjs (generate:public), and OpenNext uploads
 * public/ as the Worker's static files, reachable through its ASSETS binding.
 *
 * Unlike readDataTable (lib/content/dataTable.ts), this keeps working at request time on the
 * Worker, where data/ is not on disk: a page builder's fallback (a static route the live release
 * lacks, or a release that cannot be read) still gets the table. regional-schedules.json was
 * 3.45 MB of the 20.48 MB handler.mjs on 2026-10-30, the largest part by far.
 */
export const SHIPPED_TABLES = ['event-rewards.json','event-stores.json','event-videos.json','regional-schedules.json','community-operator-catalogue.json','community-stage-catalogue.json','community-poll-catalogue.json','account-catalogue.json','tier-list-catalogue.json','pull-sources.json','pull-first-clears.json','headhunting_banners.json','operator-translations.json','combat-keywords.json','combat-keyword-supplement.json','base-skill-glossary.json','color-palettes.json','game-terms.json','permanent-rewards.json','free-rewards.json','dps-enemy-presets.json','story-map.json','story-chapters.json','story-library.json'] as const;
export type ShippedTable = typeof SHIPPED_TABLES[number];

interface AssetsBinding { fetch(request: Request): Promise<Response> }

/** data/<file> from disk where it is (prerendering, the content export, local dev), else from
 *  the Worker's static files. `assets` stands in for the binding in tests. */
export async function readShippedTable<T>(file: ShippedTable, { root = process.cwd(), assets }: { root?: string; assets?: AssetsBinding } = {}): Promise<T> {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'data', file), 'utf8')) as T;
  } catch {
    // Not on disk: the Worker answering a request.
  }
  return readAssetJson<T>(`_tables/${file}`, assets);
}

/** A file shipped beside the tables (a folder of public/ the build copies in, ignored by git):
 *  from `disk` (relative to root) where it is on disk, else from the Worker's static files. */
export async function readShippedFile<T>(disk: string, file: string, { root = process.cwd(), assets }: { root?: string; assets?: AssetsBinding } = {}): Promise<T> {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, disk), 'utf8')) as T;
  } catch {
    // Not on disk: the Worker answering a request.
  }
  return readAssetJson<T>(file, assets);
}

/** CCB reads its catalogue manifest on both the build host and cold Workers. */
export async function readCcbManifest<T>({ root = process.cwd(), assets }: { root?: string; assets?: AssetsBinding } = {}): Promise<T> {
  const file = '_ccb/manifest.json';
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'public', file), 'utf8')) as T;
  } catch { /* Cold Workers fetch the same snapshot from their static assets. */ }
  return readAssetJson<T>(file, assets);
}

export async function readCcbCatalogue<T>(url: string): Promise<T> {
  if (!/^\/_ccb\/(?:catalogue|matrix)(?:-[a-f0-9]{16})?\.json$/.test(url)) throw new Error('Invalid CCB catalogue path');
  const file = url.slice(1);
  try {
    // Give Next a literal directory so it only traces the CCB files for every importer.
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', '_ccb', path.basename(file)), 'utf8')) as T;
  } catch { return readAssetJson<T>(file); }
}

/** True only inside the Worker runtime (workerd), not under `next start`, prerendering or tests. */
function onWorker(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

async function readAssetJson<T>(file: string, assets?: AssetsBinding): Promise<T> {
  // Off the Worker, asking OpenNext for the Cloudflare context starts a local platform proxy,
  // and from then on getCloudflareContext() hands every route its emulated bindings (an empty
  // D1): one missing file under `next start` broke polls and site text for the whole server
  // (arkpedia/arkpedia#465's browser run). A file not on disk there is simply missing.
  if (!assets && !onWorker()) throw new Error(`${file}: not on disk, and static files are read only on the Worker`);
  const binding = assets ?? ((await (await import('@opennextjs/cloudflare')).getCloudflareContext({ async: true })).env as unknown as { ASSETS: AssetsBinding }).ASSETS;
  const response = await binding.fetch(new Request(`https://assets.local/${file}`));
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`${file}: the Worker's static files answered HTTP ${response.status}`);
  }
  return await response.json() as T;
}
