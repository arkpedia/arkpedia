/**
 * Selected large catalogues repeat the same property names in hundreds of rows.
 * Send their columns with the page, then reconstruct ordinary objects before render.
 * This is a Pages Router transport only. Published content and API data stay plain.
 */
type Scalar = string | number | boolean | null;
type Row = Record<string, unknown>;
type Column = unknown[] | Scalar | Table
  | { dictionary: Scalar[]; indices: number[] }
  | { lengths: number[]; items: Column };

interface Table {
  /** One common shape needs only its size. Otherwise each row names a group, or -1 for null. */
  order: number | number[];
  groups: Record<string, Column>[];
}

export interface PackedPage extends Row {
  __rowFields: string[];
}

export type RowField<P> = {
  [K in keyof P]-?: NonNullable<P[K]> extends readonly (object | null)[] | Record<string, object | null> ? K : never
}[keyof P] & string;

function isRecord(value: unknown): value is Row {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const isRow = (value: unknown): value is Row | null => value === null || isRecord(value);

// Smaller lists keep their normal JSON shape, even inside a large catalogue.
const MIN_ROWS = 10;

function packColumn(values: unknown[]): Column {
  if (values.length < MIN_ROWS || values.includes(undefined)) return values;
  if (values.every((value): value is Scalar => value === null || typeof value !== 'object')) {
    if (values.every(value => value === values[0])) return values[0];
    // Only index low-cardinality columns. Indexing long lists of unique labels costs more.
    const dictionary = [...new Set(values)];
    if (dictionary.length * 4 < values.length) {
      const index = new Map(dictionary.map((value, i) => [value, i]));
      return { dictionary, indices: values.map(value => index.get(value)!) };
    }
  } else if (values.every(Array.isArray)) {
    // e.g. each enemy's level rows. Preserve the original list boundaries, including empty lists.
    if (values.some(list => list.includes(undefined))) return values;
    const flat = values.flat();
    const items = packColumn(flat);
    if (items !== flat) return { lengths: values.map(list => list.length), items };
  } else if (values.every(isRow)) {
    return packTable(values) ?? values;
  }
  return values;
}

/** Different optional fields (or field order) get distinct groups. No absent field becomes null. */
function packTable(rows: (Row | null)[]): Table | undefined {
  const shapes = new Map<string, number>();
  const groups: { keys: string[]; rows: Row[] }[] = [];
  const order = rows.map(row => {
    if (!row) return -1;
    const keys = Object.keys(row).filter(key => row[key] !== undefined);
    const shape = JSON.stringify(keys);
    let id = shapes.get(shape);
    if (id === undefined) {
      id = groups.length;
      shapes.set(shape, id);
      groups.push({ keys, rows: [] });
    }
    groups[id].rows.push(row);
    return id;
  });
  if (!groups.length || groups.length * 2 >= rows.length) return;
  return {
    order: order.every(id => id === 0) ? rows.length : order,
    groups: groups.map(({ keys, rows }) => Object.fromEntries(
      keys.map(key => [key, packColumn(rows.map(row => row[key]))]),
    )),
  };
}

export function packPageProps<P extends object>(props: P, fields: readonly RowField<P>[]): P | PackedPage {
  let packed: PackedPage | undefined;
  for (const key of new Set(fields)) {
    if (!Object.hasOwn(props, key)) continue;
    const source = props[key];
    if (!Array.isArray(source) && !isRecord(source)) continue;
    const rows: unknown[] = Array.isArray(source) ? source : Object.values(source);
    if (rows.length < MIN_ROWS || rows.includes(undefined) || !rows.every(isRow)) continue;
    const table = packTable(rows);
    if (!table) continue;
    packed ??= { ...props, __rowFields: [] };
    packed[key] = Array.isArray(source) ? table : { ...table, keys: Object.keys(source) };
    packed.__rowFields.push(key);
  }
  return packed ?? props;
}

function unpackColumn(column: Column, count: number): unknown[] {
  if (Array.isArray(column)) return column;
  if (column === null || typeof column !== 'object') return Array(count).fill(column);
  if ('dictionary' in column) return column.indices.map(i => column.dictionary[i]);
  if ('lengths' in column) {
    const flat = unpackColumn(column.items, column.lengths.reduce((sum, n) => sum + n, 0));
    let offset = 0;
    return column.lengths.map(n => {
      const list = flat.slice(offset, offset + n);
      offset += n;
      return list;
    });
  }
  return unpackTable(column);
}

function unpackTable({ order, groups }: Table) {
  const counts = groups.map(() => 0);
  if (typeof order === 'number') counts[0] = order;
  else for (const id of order) if (id >= 0) counts[id]++;

  const rows = groups.map((group, id) => {
    const list: Row[] = Array.from({ length: counts[id] }, () => ({}));
    for (const [key, column] of Object.entries(group)) {
      const values = unpackColumn(column, list.length);
      for (let i = 0; i < list.length; i++) {
        if (key === '__proto__') {
          Object.defineProperty(list[i], key, { value: values[i], enumerable: true, writable: true, configurable: true });
        } else list[i][key] = values[i];
      }
    }
    return list;
  });
  if (typeof order === 'number') return rows[0];
  const next = groups.map(() => 0);
  return order.map(id => id === -1 ? null : rows[id][next[id]++]);
}

/** Both server render and client navigation enter here. Untouched pages are an identity fast path. */
export function unpackPageProps<P extends object>(props: P | PackedPage): P {
  if (!('__rowFields' in props)) return props;
  const { __rowFields, ...page } = props;
  for (const key of __rowFields) {
    const field = page[key] as Table & { keys?: string[] };
    const rows = unpackTable(field);
    page[key] = field.keys ? Object.fromEntries(field.keys.map((key, i) => [key, rows[i]])) : rows;
  }
  return page as P;
}
