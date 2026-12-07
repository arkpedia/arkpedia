import { checkMaterialCatalogue, type MaterialCatalogue } from './materialCatalogue.mjs';

export interface MaterialNamesTable {
  version: number;
  byItemId: Record<string, string>;
}

/** Bundled material records for content/page builders and older-release fallback.
 * Server-only: keep the JSON import out of the client-safe catalogue helpers. */
export async function loadMaterialCatalogue(): Promise<MaterialCatalogue> {
  return checkMaterialCatalogue((await import('@/data/material-catalogue.json')).default);
}

/** Retired pre-Global material names (data/material-names.json) -> official catalogue names,
 *  joined by game item id. Lets event stores and planner tables authored before Global shipped a
 *  material resolve to its official name and tier instead of falling into Other or missing the depot. */
export function canonicalMaterialNames(
  catalogue: MaterialCatalogue,
  materialNames: MaterialNamesTable,
): Record<string, string> {
  const byItemId = new Map<string, string>();
  for (const [name, meta] of Object.entries(catalogue.items)) {
    if (meta?.itemId) byItemId.set(meta.itemId, name);
  }
  const aliases: Record<string, string> = {};
  for (const [itemId, preGlobalName] of Object.entries(materialNames.byItemId ?? {})) {
    const official = byItemId.get(itemId);
    if (official && official !== preGlobalName) aliases[preGlobalName] = official;
  }
  return aliases;
}

export async function loadCanonicalMaterialNames(
  catalogue?: MaterialCatalogue,
): Promise<Record<string, string>> {
  const resolved = catalogue ?? await loadMaterialCatalogue();
  const materialNames = (await import('@/data/material-names.json')).default as MaterialNamesTable;
  return canonicalMaterialNames(resolved, materialNames);
}

export function canonicalizeMaterialCounts(
  counts: Readonly<Record<string, number | undefined>>,
  aliases: Readonly<Record<string, string>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, count] of Object.entries(counts)) {
    if (typeof count !== 'number') continue;
    const canonical = aliases[name] ?? name;
    out[canonical] = (out[canonical] ?? 0) + count;
  }
  return out;
}
