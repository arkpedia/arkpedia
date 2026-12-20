/**
 * The tables the Import / export dialog reads (components/account/DataDialog), as loaders for
 * withContentPage: the game import's id map and the planner's depot vocabulary. Every page with
 * the dialog passes these and lists the names in lib/content/tables.mjs. Read only from
 * getStaticProps, so the data never reaches a browser bundle (check:client-chunks).
 */
import { loadMaterialCatalogue } from '@/lib/farming/materialCatalogueServer';
import { checkImportAliases } from '@/lib/planner/foreignImport';
import { checkGameAccountMap } from '@/lib/planner/gameAccount';
import { bannerPoolNames } from '@/lib/gacha/bannerPools';

export const DATA_DIALOG_TABLES = {
  'game-account-map': async () => checkGameAccountMap((await import('@/data/game-account-map.json')).default),
  'import-aliases': async () => checkImportAliases((await import('@/data/import-aliases.json')).default, await loadMaterialCatalogue()),
  'material-catalogue': loadMaterialCatalogue,
};

// Support listings render avatars, namecard strips, equipped icons and module builds.
// Shared profiles also render the full card, including medals and faction progress.
const supportFields = new Set(['version', 'chars', 'nameCardVariants', 'moduleTypes', 'skillIcons']);
const importFields = new Set(['pools', 'beginnerPrograms', 'trustThresholds']);

/**
 * A release compiled by older code carries an id map without what the profile card's full-length
 * support units read (moduleTypes, skillIcons), or the pull history's banner names (pools): filled
 * from this deployment's copy, by field, and the names from its bundled banner records. Pass the
 * page's props from its withContentPage finalize.
 */
export async function fillAccountMap<P extends object>(props: P, view: 'account' | 'profile' | 'supports' = 'account'): Promise<P> {
  const tables = (props as { __contentTables?: Record<string, unknown> }).__contentTables;
  const map = tables?.['game-account-map'] as Record<string, unknown> | undefined;
  if (!tables || !map) return props;
  // AccountActions uses local import tables only when all three are present. Otherwise
  // opening Import loads the full set from /account, including the matching release.
  const full = view === 'account' || (tables['import-aliases'] != null && tables['material-catalogue'] != null);
  let fields = map;
  if (!map.moduleTypes || !map.skillIcons || (full && !map.pools)) {
    const own = await DATA_DIALOG_TABLES['game-account-map']();
    fields = { ...map, moduleTypes: map.moduleTypes ?? own.moduleTypes, skillIcons: map.skillIcons ?? own.skillIcons };
    if (full) fields.pools = map.pools ?? own.pools ?? bannerPoolNames((await import('@/data/headhunting_banners.json')).default);
  }
  if (!full) {
    fields = Object.fromEntries(Object.entries(fields).filter(([key]) =>
      view === 'supports' ? supportFields.has(key) : !importFields.has(key)));
  }
  if (fields === map) return props;
  return { ...props, __contentTables: { ...tables, 'game-account-map': fields } };
}
