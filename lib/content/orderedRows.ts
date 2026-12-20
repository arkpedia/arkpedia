import { packPageProps, unpackPageProps } from './pageRows';

type Counts = number[] | [value: number, count: number][];
interface OrderedTable {
  order: number | Counts;
  groups: Record<string, unknown>[];
}

export type OrderedRows<T> = T[] | OrderedTable;

// The story library and sign-in calendar contain long runs of the same
// category, date and row shape. Only shorten the integer lists that benefit.
function runs(values: Counts): Counts {
  const result: [number, number][] = [];
  for (const value of values as number[]) {
    const last = result[result.length - 1];
    if (last && last[0] === value) last[1]++;
    else result.push([value, 1]);
  }
  return JSON.stringify(result).length < JSON.stringify(values).length ? result : values;
}

function expand(values: Counts) {
  if (!Array.isArray(values[0])) return values;
  return (values as [number, number][]).flatMap(([value, count]) => Array<number>(count).fill(value));
}

function mapCounts(table: OrderedTable, map: (values: Counts) => Counts): OrderedTable {
  return {
    order: typeof table.order === 'number' ? table.order : map(table.order),
    groups: table.groups.map(group => Object.fromEntries(Object.entries(group).map(([key, column]) => {
      if (column && typeof column === 'object' && !Array.isArray(column)) {
        if ('indices' in column && Array.isArray(column.indices)) return [key, { ...column, indices: map(column.indices) }];
        if ('lengths' in column && Array.isArray(column.lengths)) return [key, { ...column, lengths: map(column.lengths) }];
      }
      return [key, column];
    }))),
  };
}

export function packOrderedRows<T extends object>(rows: T[]): OrderedRows<T> {
  const page = packPageProps<{ rows: object[] }>({ rows }, ['rows']);
  return '__rowFields' in page ? mapCounts(page.rows as OrderedTable, runs) : rows;
}

export function restoreOrderedRows<T extends object>(rows: OrderedRows<T>): T[] {
  if (Array.isArray(rows)) return rows;
  return unpackPageProps<{ rows: T[] }>({ rows: mapCounts(rows, expand), __rowFields: ['rows'] }).rows;
}
