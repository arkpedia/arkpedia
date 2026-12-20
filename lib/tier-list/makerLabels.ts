/** Keep names that collide with a separator literal without expanding the rest
 * of the list. Distinguish no names from a single empty name. */
export type Names = string | [string, Record<number, string>] | null;

export function packNames(values: string[]): Names {
  if (!values.length) return null;
  const first = new Map<string, number>();
  let literal: Record<number, string> | undefined;
  const labels = values.map((name, i) => {
    if (name.includes('|') || /^[~^=]/.test(name)) {
      (literal ??= {})[i] = name;
      return '';
    }
    let token = name;
    const seen = first.get(name);
    if (seen === undefined) first.set(name, i);
    else token = '~' + seen.toString(36);
    const previous = values[i - 1];
    if (previous) {
      // Enemy variants often add a rank to the previous name, or change just its ending.
      if (!name.includes('=') && name.includes(previous)) {
        const variant = '=' + name.replace(previous, '=');
        if (variant.length < token.length) token = variant;
      }
      let length = 0;
      while (length < 35 && length < previous.length && previous[length] === name[length]) length++;
      if (length > 2 && name.length - length + 2 < token.length) token = '^' + length.toString(36) + name.slice(length);
    }
    return token.length < name.length ? token : name;
  }).join('|');
  return literal ? [labels, literal] : labels;
}

export function restoreNames(source: Names): string[] {
  if (source === null) return [];
  const literal = Array.isArray(source) ? source[1] : undefined;
  const names = (typeof source === 'string' ? source : source[0]).split('|');
  for (let i = 0; i < names.length; i++) {
    const token = names[i];
    if (literal?.[i] !== undefined) names[i] = literal[i];
    else if (token[0] === '~') names[i] = names[parseInt(token.slice(1), 36)];
    else if (token[0] === '^') names[i] = names[i - 1].slice(0, parseInt(token[1], 36)) + token.slice(2);
    else if (token[0] === '=') names[i] = token.slice(1).replace('=', () => names[i - 1]);
  }
  return names;
}

/** Fixed-width indices. Derive the width per list so larger catalogues still round-trip. */
export type Indices = [width: number, digits: string];

export function packIndices(values: number[]): Indices {
  const width = values.reduce((max, n) => Math.max(max, n), 0).toString(36).length;
  return [width, values.map(n => n.toString(36).padStart(width, '0')).join('')];
}

export const indexAt = ([width, digits]: Indices, i: number) =>
  parseInt(digits.slice(i * width, (i + 1) * width), 36);
