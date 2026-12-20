import { packPageProps, type RowField } from '@/lib/content/pageRows';
import { mapRegionalSchedules, packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';
import { packSkinArtwork, restoreSkinArtwork, type ArtworkPage, type Catalogue } from './skinArtworkRows';

type SkinId = string | number;
interface Inventory {
  skinIds: SkinId[];
  featuredIds?: SkinId[];
}
const inventories = ['availabilityWindows', 'collections', 'skinCollections'] as const;
type SkinPage = ArtworkPage & Partial<Record<typeof inventories[number], Inventory[]>>;

/** Each inventory is ordered independently. Preserve unmatched IDs, duplicates
 * and featured lists, including those from a late regional shop correction. */
function mapInventories<P extends SkinPage>(props: P, lookup: (id: SkinId) => SkinId): P {
  const map = <T extends Inventory>(rows: T[]) => rows.map(row => row && ({
    ...row,
    ...(Array.isArray(row.skinIds) ? { skinIds: row.skinIds.map(lookup) } : {}),
    ...(Array.isArray(row.featuredIds) ? { featuredIds: row.featuredIds.map(lookup) } : {}),
  }));
  const result = { ...props };
  for (const key of inventories) {
    const rows = props[key];
    if (Array.isArray(rows)) result[key] = map(rows);
  }
  return mapRegionalSchedules(result, schedule =>
    Array.isArray(schedule.skinWindows) ? { ...schedule, skinWindows: map(schedule.skinWindows) } : schedule);
}

/** Build indices after shop overrides, from this response's catalogue order. */
export function packSkinPage<P extends SkinPage>(props: P, key: Catalogue, fields: readonly RowField<P>[]) {
  const rows = props[key];
  const fallback = () => packPageProps(packRegionalPage(props), fields);
  if (!Array.isArray(rows) || rows.length < 10) return fallback();
  const ids = new Map<string, number>();
  rows.forEach((row, index) => {
    if (key === 'skins' && (typeof row?.model !== 'string' || typeof row.name !== 'string')) return;
    const id = key === 'skins' ? `${row.model} / ${row.name}` : row?.id;
    if (typeof id === 'string') ids.set(id, index);
  });
  let valid = true;
  const mapped = mapInventories(props, id => {
    if (typeof id === 'number') { valid = false; return id; }
    return ids.get(id) ?? id;
  });
  if (!valid) return fallback();
  const packed = packSkinArtwork(packRegionalPage(mapped), key, fields);
  return '__skinRefs' in packed ? packed : fallback();
}

/** Called once after the top-level rows have been unpacked, before the regional
 * table and the page's catalogue are exposed to their respective consumers. */
export function restoreSkinPage<P extends SkinPage>(props: P): P {
  const key = props.__skinRefs;
  const page = restoreSkinArtwork(restoreRegionalPage(props));
  if (!key) return page;
  const ids = page[key]!.map(row => key === 'skins' ? `${row.model} / ${row.name}` : row.id!);
  return mapInventories(page, id => typeof id === 'number' ? ids[id] : id);
}
