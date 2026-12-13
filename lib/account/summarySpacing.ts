/** Older translation packs trimmed both ends of list separators and sentence
 * fragments. Respect a supplied separator and the client's punctuation. */
function compact(locale: string) {
  return /^(?:ja|zh)(?:-|$)/i.test(locale);
}

export function summarySeparator(locale: string, separator: string): string {
  if (compact(locale) || !separator.trim()) return separator;
  if (separator.trim() === ',') return ', ';
  return /^\p{L}[\p{L}\p{M}]*$/u.test(separator.trim()) ? ` ${separator.trim()} ` : separator;
}

export function summarySentences(locale: string, ...parts: string[]): string {
  return parts.map(part => part.trim()).filter(Boolean).join(compact(locale) ? '' : ' ');
}
