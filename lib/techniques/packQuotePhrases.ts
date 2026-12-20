import { FIRST_LONG_CODE, SHORT_CODES, type QuotePhrases } from './quotePhrases';

// Keep every reference within two UTF-8 bytes. The frequency table is bounded
// at 7.1 MiB, used only while generating a new quote corpus on the server.
const LIMIT = 2048 - FIRST_LONG_CODE;
const BREAK = '\0';
let previous: { text: string; data: QuotePhrases } | undefined;

export function packQuotePhrases(quotes: string[]): QuotePhrases | undefined {
  if (!quotes.length || quotes.some(line => !line || line.includes(BREAK))) return;
  const text = quotes.join(BREAK);
  if (previous?.text === text) return previous.data;
  if (text.length > 512 * 1024) return;

  const letters = [...new Set(text.split(''))].join('');
  if (letters.length >= LIMIT) return;
  const ids = new Map(letters.split('').map((letter, i) => [letter, i]));
  const separator = ids.get(BREAK);
  const words = new Uint16Array(text.length);
  for (let i = 0; i < text.length; i++) words[i] = ids.get(text[i])!;
  let length = words.length;

  // Batch the common adjacent pairs in one pass. Counting and replacing a
  // single pair per pass would scan the whole release nearly 2,000 times.
  // A negative count during replacement is the ID already assigned this pass.
  const counts = new Int16Array(LIMIT * LIMIT);
  const touched = new Uint32Array(length);
  const pairs: number[] = [];
  let next = letters.length;
  for (let pass = 0; pass < 48 && next < LIMIT; pass++) {
    let peak = 0;
    let used = 0;
    for (let i = 1; i < length; i++) {
      if (words[i - 1] === separator || words[i] === separator) continue;
      const key = words[i - 1] * LIMIT + words[i];
      const count = counts[key] + 1;
      if (count > 0x7fff) return; // Negative cells are reserved for phrase IDs.
      counts[key] = count;
      if (count === 1) touched[used++] = key;
      if (count > peak) peak = count;
    }
    if (peak < 3) break;
    const threshold = Math.max(3, Math.floor(peak * 0.8));
    let written = 0;
    for (let i = 0; i < length; i++) {
      const key = words[i] * LIMIT + words[i + 1];
      const count = i + 1 < length ? counts[key] : 0;
      if (count < 0) {
        words[written++] = -count;
        i++;
      } else if (count >= threshold && next < LIMIT) {
        pairs.push(words[i], words[i + 1]);
        counts[key] = -next;
        words[written++] = next++;
        i++;
      } else {
        words[written++] = words[i];
      }
    }
    for (let i = 0; i < used; i++) counts[touched[i]] = 0;
    length = written;
  }

  const frequency = new Uint32Array(next);
  for (let i = 0; i < length; i++) frequency[words[i]]++;
  for (const id of pairs) frequency[id]++;
  const symbols = Array.from({ length: next }, (_, i) => String.fromCharCode(FIRST_LONG_CODE + i));
  const common = Array.from(frequency.keys()).sort((a, b) => frequency[b] - frequency[a])
    .slice(0, SHORT_CODES.length).sort((a, b) => a - b);
  const frequent = common.map(id => symbols[id]).join('');
  common.forEach((id, i) => { symbols[id] = SHORT_CODES[i]; });
  const encoded = new Array<string>(length);
  for (let i = 0; i < length; i++) encoded[i] = symbols[words[i]];
  const lines = separator === undefined ? [encoded.join('')] : encoded.join('').split(symbols[separator]);
  const data = { letters, frequent, pairs: pairs.map(id => symbols[id]).join(''), quotes: lines };
  previous = { text, data };
  return data;
}
