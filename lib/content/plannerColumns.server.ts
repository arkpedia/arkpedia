import type { PackedPage } from './pageRows';
import type { Indexed, TextReference } from './plannerColumns';

/** Row grouping is data-dependent. A new optional field, an old release or a live
 * shop correction can change a column's shape. Only emit the optional refinement
 * if the actual serialized result restores every original field in order. */
export function checkedPlannerRows<P extends object, Wire extends object>(
  props: P, field: string, pack: (page: PackedPage) => Wire, restore: (wire: Wire) => PackedPage,
): P | Wire {
  if (!('__rowFields' in props) || !Array.isArray(props.__rowFields)
    || props.__rowFields.length !== 1 || props.__rowFields[0] !== field) return props;
  try {
    const original = JSON.stringify(props);
    const wire = pack(props as PackedPage);
    const sent = JSON.stringify(wire);
    if (Buffer.byteLength(sent) < Buffer.byteLength(original)
      && JSON.stringify(restore(JSON.parse(sent))) === original) return wire;
  } catch {
    // An unfamiliar column layout can always use the existing row reader.
  }
  return props;
}

/** One code unit per small index. Skip the HTML delimiters and backslash so
 * embedding a column in __NEXT_DATA__ doesn't turn an index into an escape. */
export function packIndices(values: number[]): string {
  return values.map(value => {
    if (!Number.isInteger(value) || value < 0 || value + 53 >= 0xd800) throw Error('Unsupported planner index');
    return String.fromCharCode(value + (value < 12 ? 48 : value < 41 ? 51 : 53));
  }).join('');
}

export function packColumn<T>(column: Indexed<T>): Indexed<T, string> {
  return { ...column, indices: packIndices(column.indices) };
}

export function packStrings(values: string[]) {
  return values.length && values.every(v => !v.includes('|')) ? values.join('|') : values;
}

/** References always point to the first literal, never to another reference. */
export function firstOccurrences(values: string[]): (string | number)[] {
  const seen = new Map<string, number>();
  return values.map((value, i) => {
    const earlier = seen.get(value);
    if (earlier !== undefined) return earlier;
    seen.set(value, i);
    return value;
  });
}

function compareEnds(a: string, b: string) {
  for (let i = 1; i <= Math.min(a.length, b.length); i++) {
    const diff = a.charCodeAt(a.length - i) - b.charCodeAt(b.length - i);
    if (diff) return diff;
  }
  return a.length - b.length;
}

/** In lexicographic order the longest shared prefix occurs at a neighbor.
 * Unlink rows in reverse input order so each remembered neighbor precedes the
 * row it describes. Sorting by the other end does the same for suffixes. */
function neighbors(rows: string[], compare: (a: string, b: string) => number) {
  const order = rows.map((_, i) => i).sort((a, b) => compare(rows[a], rows[b]));
  const before: number[] = [], after: number[] = [];
  order.forEach((i, j) => {
    before[i] = order[j - 1];
    after[i] = order[j + 1];
  });
  for (let i = rows.length - 1; i >= 0; i--) {
    if (before[i] !== undefined) after[before[i]] = after[i];
    if (after[i] !== undefined) before[after[i]] = before[i];
  }
  return [before, after];
}

/** Try just four earlier rows per string, even on a growing catalogue. */
export function textReferences(rows: string[]): TextReference[] {
  const candidates = [
    ...neighbors(rows, (a, b) => a < b ? -1 : a > b ? 1 : 0),
    ...neighbors(rows, compareEnds),
  ];
  return rows.map((value, i) => {
    let row = 0, prefix = 0, suffix = 0;
    for (const refs of candidates) {
      const j = refs[i];
      if (j === undefined) continue;
      const other = rows[j], limit = Math.min(value.length, other.length);
      let left = 0, right = 0;
      while (left < limit && value[left] === other[left]) left++;
      while (right < limit - left && value[value.length - right - 1] === other[other.length - right - 1]) right++;
      if (left + right > prefix + suffix) {
        row = j;
        prefix = left;
        suffix = right;
      }
    }
    return [row, prefix, suffix, value.slice(prefix, value.length - suffix)];
  });
}
