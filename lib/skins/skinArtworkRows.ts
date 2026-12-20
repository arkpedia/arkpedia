import { packPageProps, type RowField } from '@/lib/content/pageRows';

export type Catalogue = 'skins' | 'catalogue' | 'skinCatalogue';
interface Outfit {
  name: string;
  model?: string | null;
  operator?: string;
  image: string | number | null;
  id?: string | number;
}
export type ArtworkPage = Partial<Record<Catalogue, Outfit[]>> & { __skinRefs?: Catalogue };

const stars = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

function artwork(row: Outfit, tier: number, planner: boolean) {
  const file = `${planner ? row.operator : row.model} - ${row.name}`;
  return `/${stars[tier]}-star-skins/${planner ? encodeURIComponent(file) : file}.webp`;
}

/** The catalogue and its existing columns travel together. Only mark a list
 * that the row reader will reconstruct as fresh objects on every navigation. */
export function packSkinArtwork<P extends ArtworkPage>(props: P, key: Catalogue, fields: readonly RowField<P>[]) {
  const rows = props[key];
  const planner = key !== 'skins';
  if (!Array.isArray(rows) || rows.length < 10 || rows.some(row =>
    !row || typeof row.image === 'number' || (planner && typeof row.id === 'number'))) {
    return packPageProps(props, fields);
  }
  let changed = false;
  const catalogue = rows.map(row => {
    const operator = planner ? row.operator : row.model;
    if (typeof row.name !== 'string' || typeof operator !== 'string') return row;
    const next = { ...row };
    if (planner && row.id === `${operator} / ${row.name}`) next.id = 0;
    if (typeof row.image === 'string') {
      const tier = stars.indexOf(row.image.match(/^\/(\w+)-star-skins\//)?.[1] ?? '');
      // encodeURIComponent rejects a filename with an unpaired surrogate.
      if (tier > 0 && (!planner || (operator.isWellFormed() && row.name.isWellFormed()))
        && row.image === artwork(row, tier, planner)) next.image = tier;
    }
    if (row.image !== next.image || row.id !== next.id) changed = true;
    return next;
  });
  if (changed) {
    const page = { ...props, [key]: catalogue, __skinRefs: key };
    const packed = packPageProps<P>(page, fields);
    if ('__rowFields' in packed && packed.__rowFields.includes(key)) return packed;
  }
  return packPageProps(props, fields);
}

/** The event and schedule pages only need artwork. The marker guarantees
 * these rows came from unpackPageProps and do not belong to the router cache. */
export function restoreSkinArtwork<P extends ArtworkPage>(props: P): P {
  const key = props.__skinRefs;
  if (!key) return props;
  const planner = key !== 'skins';
  for (const row of props[key]!) {
    if (typeof row.image === 'number') row.image = artwork(row, row.image, planner);
    if (planner && row.id === 0) row.id = `${row.operator} / ${row.name}`;
  }
  const restored = { ...props };
  delete restored.__skinRefs;
  return restored;
}
