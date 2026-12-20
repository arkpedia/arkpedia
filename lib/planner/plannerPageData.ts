import { depotNames, type MaterialCatalogue } from '@/lib/farming/materialCatalogue.mjs';
import type { Formula } from './craft';

/** Use the release's own depot order. Keep every recipe and alternative but
 * leave the Workshop's random rewards and non-depot sort IDs in the export. */
export function plannerPageData<P extends object>(props: P): P {
  const tables = (props as P & { __contentTables?: Record<string, unknown> }).__contentTables;
  const catalogue = tables?.['material-catalogue'] as MaterialCatalogue | undefined;
  const sortIds = tables?.['item-sort-ids'] as Record<string, number> | undefined;
  const recipes = tables?.['base-formulas'] as Record<string, Formula> | undefined;
  if (!catalogue?.order || !sortIds || !recipes) return props;
  const materials = new Set(depotNames(catalogue));
  return {
    ...props,
    __contentTables: {
      ...tables,
      'item-sort-ids': Object.fromEntries(Object.entries(sortIds).filter(([name]) => materials.has(name))),
      'base-formulas': Object.fromEntries(Object.entries(recipes).map(([name, { byproducts: _drops, byproductRate: _rate, ...recipe }]) => [name, recipe])),
    },
  };
}
