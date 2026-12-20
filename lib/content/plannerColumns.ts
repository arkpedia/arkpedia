/** Wire primitives used only by Base and the Skin Planner. Keep the matching
 * and validation code in plannerColumns.server so it never runs in a browser. */
export type Indexed<T = unknown, Indices = number[]> = { dictionary: T[]; indices: Indices };
export type TextReference = [row: number, prefix: number, suffix: number, middle: string];

export function readIndices(text: string): number[] {
  const indices = new Array<number>(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    indices[i] = code - (code < 60 ? 48 : code < 92 ? 51 : 53);
  }
  return indices;
}

export function readColumn<T>(column: Indexed<T, string>): Indexed<T> {
  return { ...column, indices: readIndices(column.indices) };
}

export const readStrings = (values: string | string[]) =>
  typeof values === 'string' ? values.split('|') : values.slice();

export function readText(previous: string, prefix: number, suffix: number, middle: string) {
  return [previous.slice(0, prefix), middle, previous.slice(previous.length - suffix)].join('');
}
