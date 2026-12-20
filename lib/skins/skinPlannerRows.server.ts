import type { PackedPage } from '@/lib/content/pageRows';
import type { Indexed } from '@/lib/content/plannerColumns';
import {
  checkedPlannerRows, firstOccurrences, packColumn, packIndices, packStrings, textReferences,
} from '@/lib/content/plannerColumns.server';
import {
  mapShopWindows, modelPath, restoreSkinPlannerColumns, type Inventory, type Model, type RegionalShops,
} from './skinPlannerRows';

interface Outfits {
  name: string[];
  description: string[];
  operator: string[];
  skinId: string[];
  op: Indexed;
  series: Indexed;
  illustrator: Indexed;
  image: Indexed;
  howToObtain: Indexed;
  dynamic: Indexed<string | null>;
  alternate: Indexed<string | null>;
}

interface ShopWindows {
  event: string[];
  source: string[];
  startAt: string[];
  endAt: string[];
  label: Indexed;
  newRelease: Indexed;
  skinIds: Inventory[];
}

interface PlannerColumns extends PackedPage {
  catalogue: { order: number[]; groups: [Outfits, ...unknown[]] };
  collections: { id: string; name: string; source: string; start: string; skinIds: Inventory }[];
  __contentTables: { 'regional-schedules': RegionalShops<ShopWindows> };
}

// A price and its acquisition text often repeat together, as do a regional shop
// label and the new-release flag. Preserve the actual labels in every language.
function pairedColumn(column: Indexed, other: Indexed) {
  const same = column.indices.length === other.indices.length && column.indices.every((v, i) => v === other.indices[i]);
  return { ...column, indices: same ? null : packIndices(column.indices) };
}

function packText(rows: string[], minimum: number) {
  return textReferences(rows).map((reference, i) => {
    const value = rows[i], [j, prefix, suffix] = reference;
    if (j < i && rows[j] === value) return j;
    return prefix + suffix > minimum && JSON.stringify(reference).length + minimum < JSON.stringify(value).length
      ? reference : value;
  });
}

function packInventory(ids: Inventory) {
  // Late corrections can include IDs outside the catalogue. Keep these lists literal.
  return ids.every(id => typeof id === 'number' && id >= 0 && id < 36 ** 2 && Number.isInteger(id))
    ? ids.map(id => id.toString(36).padStart(2, '0')).join('') : ids;
}

// Only canonical UTC minutes in the 2000s use four or five small indices.
// Keep fractional seconds, offsets and invalid or overflowing dates literal.
function packTime(iso: string) {
  const parts = /^20(\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):00\.000Z$/.exec(iso);
  if (!parts) return iso;
  const time = Date.parse(iso);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== iso) return iso;
  return packIndices(parts.slice(1, parts[5] === '00' ? 5 : 6).map(Number));
}

function packWindows(w: ShopWindows) {
  const root = w.source[0].slice(0, w.source[0].lastIndexOf('/') + 1);
  const prefix = w.source.every(url => url.startsWith(root)) ? root : '';
  const runs = (rows: string[], compact: (value: string) => string) =>
    packStrings(rows.map((value, i) => i && rows[i - 1] === value ? '' : compact(value)));
  const ids = w.skinIds.map(packInventory);
  return {
    ...w,
    event: runs(w.event, v => v),
    startAt: runs(w.startAt, packTime),
    endAt: runs(w.endAt, packTime),
    source: [prefix, runs(w.source, v => v.slice(prefix.length))] as const,
    label: packColumn(w.label),
    newRelease: pairedColumn(w.newRelease, w.label),
    skinIds: ids.every(id => typeof id === 'string') ? packStrings(ids) : ids,
  };
}

function packCollections(shops: PlannerColumns['collections']) {
  const keys: string[][] = [];
  const shapes = new Map<string, number>();
  const ids = packText(shops.map(shop => shop.id), 20), sources = packText(shops.map(shop => shop.source), 20);
  const inventories = firstOccurrences(shops.map(shop => JSON.stringify(shop.skinIds)));
  const rows = shops.map((shop, i) => {
    const names = Object.keys(shop), shape = JSON.stringify(names);
    if (!shapes.has(shape)) shapes.set(shape, keys.push(names) - 1);
    const [name, start, kind] = shop.id.split(' / ');
    const ref = inventories[i];
    const row = {
      ...shop, id: ids[i], source: sources[i],
      name: shop.name === name + ' · ' + kind ? 0 : shop.name,
      start: shop.start === start ? 0 : shop.start,
      skinIds: typeof ref === 'number' ? ref : packInventory(shop.skinIds),
    };
    return [shapes.get(shape)!, ...Object.values(row)] as const;
  });
  return { keys, rows };
}

/** Sparse artwork is addressed against this response's exact model root.
 * Keep literal URLs whenever a model uses a different address or revision. */
function packModels(group: Outfits, root: string, key: Model) {
  const { dictionary, indices } = group[key];
  const links: [number, string][] = [];
  indices.forEach((id, i) => {
    if (!id) return;
    const url = dictionary[id]!, hash = url.split('/').at(-2)!;
    links.push([i, modelPath(root, group.skinId[i], key, hash) === url ? hash : url]);
  });
  return links;
}

function packSkinPlannerColumns(page: PackedPage) {
  const { __rowFields, ...props } = page as PlannerColumns;
  const { catalogue, __contentTables: tables } = props;
  const [group, ...others] = catalogue.groups;
  const root = group.dynamic.dictionary[1]!.split('/models/')[0] + '/models/';
  let suffix = '';
  const skinId = packStrings(group.skinId.map(id => {
    const at = id.indexOf('@'), current = id.slice(at);
    const value = current === suffix ? id.slice(5, at) : id.slice(5);
    suffix = current;
    return value;
  }));
  const outfits = {
    ...group, skinId,
    name: packStrings(group.name),
    description: packText(group.description, 8),
    operator: firstOccurrences(group.operator),
    series: packColumn(group.series),
    illustrator: packColumn(group.illustrator),
    op: packColumn(group.op),
    image: packColumn(group.image),
    howToObtain: pairedColumn(group.howToObtain, group.op),
    dynamic: packModels(group, root, 'dynamic'),
    alternate: packModels(group, root, 'alternate'),
  };
  const { keys, rows } = packCollections(props.collections);
  const order = catalogue.order.flatMap((key, i) => key ? [i] : []);
  return {
    ...props,
    catalogue: { ...catalogue, order, groups: [outfits, ...others] as const },
    collections: rows,
    __contentTables: { ...tables, 'regional-schedules': mapShopWindows(tables['regional-schedules'], packWindows) },
    __skinPlannerRows: { root, keys, count: catalogue.order.length },
  };
}

export type PackedSkinPlannerRows = ReturnType<typeof packSkinPlannerColumns>;
export type PackedShopWindows = ReturnType<typeof packWindows>;

export function packSkinPlannerRows<P extends object>(page: P) {
  return checkedPlannerRows(page, 'catalogue', packSkinPlannerColumns, restoreSkinPlannerColumns);
}
