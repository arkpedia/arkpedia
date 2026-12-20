import { unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { readColumn, readIndices, readStrings, readText, type Indexed, type TextReference } from '@/lib/content/plannerColumns';
import { restoreSkinPage } from './skinPageRows';
import type { PackedShopWindows, PackedSkinPlannerRows } from './skinPlannerRows.server';

export type Model = 'dynamic' | 'alternate';
export type Inventory = (number | string)[];
export type RegionalShops<T> = {
  servers: Record<string, { skinWindows: { groups: [T, ...unknown[]] } | unknown[] }>;
};

export function mapShopWindows<T, U>(table: RegionalShops<T>, map: (group: T) => U): RegionalShops<U> {
  const servers = Object.fromEntries(Object.entries(table.servers).map(([key, server]) => {
    const windows = server.skinWindows;
    if (!windows || Array.isArray(windows)) return [key, server];
    const [group, ...others] = windows.groups;
    return [key, { ...server, skinWindows: { ...windows, groups: [map(group), ...others] } }];
  }));
  return { ...table, servers };
}

export function modelPath(root: string, id: string, key: Model, hash: string) {
  return [root, id.replace(/[@#]/g, '_'), key === 'alternate' ? '_sp_dyn' : '', '/', hash, '/model.json'].join('');
}

function readTextRows(values: (string | number | TextReference)[]) {
  const rows: string[] = [];
  for (const value of values) {
    if (typeof value === 'string') rows.push(value);
    else if (typeof value === 'number') rows.push(rows[value]);
    else rows.push(readText(rows[value[0]], value[1], value[2], value[3]));
  }
  return rows;
}

function readInventory(value: string | Inventory): Inventory {
  if (Array.isArray(value)) return value;
  const ids = new Array<number>(value.length / 2);
  for (let i = 0; i < ids.length; i++) ids[i] = parseInt(value.slice(2 * i, 2 * i + 2), 36);
  return ids;
}

function pairedColumn(column: Indexed<unknown, string | null>, other: Indexed) {
  return { ...column, indices: column.indices === null ? other.indices.slice() : readIndices(column.indices) };
}

function readWindows(w: PackedShopWindows) {
  const label = readColumn(w.label);
  const [prefix, sources] = w.source;
  const runs = (values: string | string[], expand: (value: string) => string) => {
    const rows = readStrings(values);
    for (let i = 0; i < rows.length; i++) rows[i] = rows[i] ? expand(rows[i]) : rows[i - 1];
    return rows;
  };
  const time = (value: string) => {
    if (value.length !== 4 && value.length !== 5) return value;
    const [year, month, day, hour, minute = '00'] = readIndices(value).map(n => String(n).padStart(2, '0'));
    return ['20', year, '-', month, '-', day, 'T', hour, ':', minute, ':00.000Z'].join('');
  };
  return {
    ...w, label, newRelease: pairedColumn(w.newRelease, label),
    event: runs(w.event, v => v), startAt: runs(w.startAt, time), endAt: runs(w.endAt, time),
    source: runs(sources, value => prefix + value),
    skinIds: (typeof w.skinIds === 'string' ? w.skinIds.split('|') : w.skinIds).map(readInventory),
  };
}

function readCollections(rows: PackedSkinPlannerRows['collections'], keys: string[][]) {
  const column = (name: string) => readTextRows(rows.map(row =>
    row[1 + keys[row[0]].indexOf(name)] as string | number | TextReference));
  const ids = column('id'), sources = column('source');
  const shops: { id: string; source: string; skinIds: Inventory }[] = [];
  for (const values of rows) {
    const row = Object.fromEntries(keys[values[0]].map((key, i) => [key, values[i + 1]]));
    const id = ids[shops.length], [name, start, kind] = id.split(' / ');
    if (row.start === 0) row.start = start;
    if (row.name === 0) row.name = name + ' · ' + kind;
    const value = row.skinIds as string | Inventory | number;
    const skinIds = typeof value === 'number' ? shops[value].skinIds.slice() : readInventory(value);
    shops.push({ ...row, id, source: sources[shops.length], skinIds });
  }
  return shops;
}

export function restoreSkinPlannerColumns(wire: PackedSkinPlannerRows): PackedPage {
  const { __skinPlannerRows: meta, ...page } = wire;
  const { catalogue, __contentTables: tables } = page;
  const [group, ...others] = catalogue.groups;
  const order = Array<number>(meta.count).fill(0);
  for (const i of catalogue.order) order[i] = 1;
  let suffix = '';
  const skinId = readStrings(group.skinId).map(value => {
    const at = value.indexOf('@');
    if (at < 0) return ['char_', value, suffix].join('');
    suffix = value.slice(at);
    return ['char_', value].join('');
  });
  const models = (key: Model) => {
    const dictionary: (string | null)[] = [null], indices = Array<number>(skinId.length).fill(0);
    for (const [i, hash] of group[key]) {
      indices[i] = dictionary.length;
      dictionary.push(hash.includes('/') ? hash : modelPath(meta.root, skinId[i], key, hash));
    }
    return { dictionary, indices };
  };
  const op = readColumn(group.op);
  const outfits = {
    ...group, op, skinId, howToObtain: pairedColumn(group.howToObtain, op),
    name: readStrings(group.name), operator: readTextRows(group.operator), description: readTextRows(group.description),
    series: readColumn(group.series), illustrator: readColumn(group.illustrator), image: readColumn(group.image),
    dynamic: models('dynamic'), alternate: models('alternate'),
  };
  return {
    ...page,
    catalogue: { ...catalogue, order, groups: [outfits, ...others] },
    collections: readCollections(page.collections, meta.keys),
    __contentTables: { ...tables, 'regional-schedules': mapShopWindows(tables['regional-schedules'], readWindows) },
    __rowFields: ['catalogue'],
  };
}

export function restoreSkinPlannerPage<P extends Parameters<typeof restoreSkinPage>[0]>(page: P | PackedSkinPlannerRows): P {
  const rows = '__skinPlannerRows' in page ? unpackPageProps<P>(restoreSkinPlannerColumns(page)) : page;
  return restoreSkinPage(rows);
}
