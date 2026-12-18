import { foldForSearch } from '../search/searchNormalize';

const RUSSIAN_LETTERS: Readonly<Record<string, string>> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

// Use the same spellings for a Cyrillic codename in the index and a Cyrillic query at runtime.
export function cyrillicReadings(name: string): string[] {
  const lower = name.normalize('NFC').toLowerCase();
  const transliterate = (text: string) => text.replace(/[а-яё]/g, letter => RUSSIAN_LETTERS[letter]);
  return [transliterate(lower), transliterate(lower.replace(/([ие])я(?=$|[^\p{L}])/gu, '$1a'))];
}

// The index folds š to s. Allow ш for that s, в for w and х or кс for x
// only when comparing a Cyrillic query to a Latin name.
function readingKey(name: string): string {
  return name.replace(/w/g, 'v').replace(/sh/g, 's').replace(/kh|x/g, 'ks');
}

/** A fallback for operator names only. Compare prefixes of existing names and
 * aliases, without making a reading an exact match, a typo candidate or a label. */
export function operatorReadingMatcher(query: string): ((compact: string) => boolean) | null {
  if (/[ぁ-ゖ]/.test(query)) {
    // Katakana and hiragana occupy parallel blocks. Fold width and voicing as for the index.
    const katakana = foldForSearch(query.replace(/[ぁ-ゖ]/g, kana => String.fromCharCode(kana.charCodeAt(0) + 0x60)));
    return katakana.length >= 2 ? compact => compact.startsWith(katakana) : null;
  }
  if (!/[а-яё]/i.test(query)) return null;
  const name = query.normalize('NFKC').toLowerCase();
  if (foldForSearch(name).length < 3) return null;
  const variants = cyrillicReadings(name);
  if (name.includes('ё')) variants.push(...cyrillicReadings(name.replace(/ё/g, 'е')));
  const keys = [...new Set(variants.map(text => readingKey(foldForSearch(text))))].filter(key => key.length >= 3);
  if (!keys.length) return null;
  return compact => {
    if (!/^[a-z]/.test(compact)) return false;
    const key = readingKey(compact);
    return keys.some(prefix => key.startsWith(prefix));
  };
}
