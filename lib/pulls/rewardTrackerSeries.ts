// Stage IDs, display codes and sign-in days frequently end in a consecutive
// number. A negative count repeats both a normal stage and its challenge.
type Series = (string | [first: string, count: number])[];

function split(value: string) {
  const digits = value.match(/\d+$/)?.[0];
  if (!digits || !Number.isSafeInteger(Number(digits))) return;
  const prefix = value.slice(0, -digits.length);
  return (offset: number) => prefix + String(Number(digits) + offset).padStart(digits.length, '0');
}

export function packSeries(values: string[], challenge = ''): Series {
  const result: Series = [];
  for (let i = 0; i < values.length;) {
    const first = values[i];
    const next = split(first);
    const paired = challenge && values[i + 1] === first + challenge;
    const stride = paired ? 2 : 1;
    let count = 1;
    if (next) {
      while (i + count * stride < values.length) {
        const index = i + count * stride;
        const value = next(count);
        if (values[index] !== value || (paired && values[index + 1] !== value + challenge)) break;
        count++;
      }
    }
    if (next && (count > 1 || paired)) result.push([first, paired ? -count : count]);
    else result.push(first);
    i += next ? count * stride : 1;
  }
  return result;
}

export function restoreSeries(values: Series, challenge = ''): string[] {
  const result: string[] = [];
  for (const item of values) {
    if (typeof item === 'string') { result.push(item); continue; }
    const [first, count] = item;
    const next = split(first)!;
    for (let i = 0; i < Math.abs(count); i++) {
      const value = next(i);
      result.push(value);
      if (count < 0) result.push(value + challenge);
    }
  }
  return result;
}
