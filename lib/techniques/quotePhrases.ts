/**
 * Phrases belong to one response. Each is two references to earlier phrases or
 * single UTF-16 units, so any one quotation can be read independently. The most
 * frequent references get single-byte codes safe in an HTML-embedded JSON string.
 */
export interface QuotePhrases {
  letters: string;
  frequent: string;
  pairs: string;
  quotes: string[];
}

export const SHORT_CODES = Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32))
  .filter(c => !'"\\<>&'.includes(c)).join('');
export const FIRST_LONG_CODE = 128;

function phrases({ letters, frequent, pairs }: QuotePhrases) {
  const count = letters.length + pairs.length / 2;
  const table = new Array<string>(FIRST_LONG_CODE + count);
  let short = 0;
  for (let id = 0; id < count; id++) {
    const pair = 2 * (id - letters.length);
    const value = id < letters.length ? letters[id]
      : table[pairs.charCodeAt(pair)] + table[pairs.charCodeAt(pair + 1)];
    table[FIRST_LONG_CODE + id] = value;
    if (frequent.charCodeAt(short) === FIRST_LONG_CODE + id) {
      table[SHORT_CODES.charCodeAt(short++)] = value;
    }
  }
  return table;
}

/** Opening one record only expands the quotations it displays. */
export function quoteReader(data: QuotePhrases) {
  let table: string[] | undefined;
  const memo: string[] = [];
  return (index: number) => {
    if (memo[index] !== undefined) return memo[index];
    table ??= phrases(data);
    const encoded = data.quotes[index];
    const parts = new Array<string>(encoded.length);
    for (let i = 0; i < parts.length; i++) parts[i] = table[encoded.charCodeAt(i)];
    return memo[index] = parts.join('');
  };
}
