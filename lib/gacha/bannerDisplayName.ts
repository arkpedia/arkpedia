/** Global is Arkpedia's default. Keep region suffixes for CN banners and keep
 * the stored name untouched: it is also the key used by saved pull plans.
 * Normalize redundant lowercase `[jo]` tags for display only. */
export function bannerDisplayName(name: string): string {
  return name
    .replace(/^\s*\[jo\]\s*(?=Joint Operation\b)/i, '')
    .replace(/^\s*\[jo\]\s*/i, '[JO] ')
    .replace(/\s*\(Global\)\s*$/i, '')
    .trim();
}
