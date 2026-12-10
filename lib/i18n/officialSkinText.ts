/**
 * What the site prints about an outfit, in the words the JP, KR and CN game clients print:
 * an outfit's blurb (the record's `description`) and collection line (`code`), and each
 * outfit series' name. The outfit names themselves are official names
 * (lib/i18n/officialRecordNames.ts).
 *
 * arkpedia-data's `official-skin-text` import stage writes data/official-skin-text.json,
 * joining each outfit on its skin id and each series on the brand id its outfits are in, and
 * writing a client's text only where it is cut the way the record's English was
 * (importer/scripts/sync/sync-official-skin-text.mjs). scripts/build/build-official-skin-text.ts
 * cuts it into one file per language, /official-skin-text-<lang>.json, which
 * scripts/content/export.mjs publishes in the content release and prebuild/predev write as the
 * deployment's own copy. Only the places that print the text fetch it (useOfficialSkinText).
 *
 * Display only. A series stays the /skins filter's value, its address and its search text; the
 * record keeps its English, which every other use reads; an item the file lacks prints English.
 * How an outfit is had (`howToObtain`) stays English: it is the site's own text, which the
 * prices are read from.
 */
import { OFFICIAL_NAME_LANGUAGES, officialNameLanguage, type OfficialNameLanguage } from './officialRecordNames';

export const SKIN_TEXT_LANGUAGES = OFFICIAL_NAME_LANGUAGES;
export type SkinTextLanguage = OfficialNameLanguage;
export const skinTextLanguage = officialNameLanguage;

export const officialSkinTextPath = (lang: SkinTextLanguage) => `/official-skin-text-${lang}.json`;

/** One outfit's text in one language. Either part may be absent. */
export interface OutfitText { code?: string; description?: string }

/** One language's text: outfits by skin id, series names by the site's series. */
export interface OfficialSkinTextSlice {
  version: 1;
  lang: SkinTextLanguage;
  outfits: Record<string, OutfitText>;
  series: Record<string, string>;
}

/** data/official-skin-text.json as the import stage writes it. */
export interface OfficialSkinTextSource {
  version: 1;
  outfits: Record<string, { name: string; model: string } & Partial<Record<SkinTextLanguage, OutfitText>>>;
  series: Record<string, { id: string } & Partial<Record<SkinTextLanguage, string>>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const words = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** One language's slice of the stage's file. A file of another shape throws: the build must
 *  not publish text it cannot vouch for. No file (data from before the stage) is empty. */
export function officialSkinTextSlice(source: OfficialSkinTextSource | null, lang: SkinTextLanguage): OfficialSkinTextSlice {
  const slice: OfficialSkinTextSlice = { version: 1, lang, outfits: {}, series: {} };
  if (source === null) return slice;
  if (!plain(source) || source.version !== 1 || !plain(source.outfits) || !plain(source.series)) {
    throw new Error('data/official-skin-text.json is not {"version":1,"outfits":{...},"series":{...}}');
  }
  for (const [skinId, row] of Object.entries(source.outfits)) {
    if (!plain(row)) throw new Error(`data/official-skin-text.json: outfit ${skinId} is not an object`);
    const own = row[lang];
    if (own === undefined) continue;
    if (!plain(own)) throw new Error(`data/official-skin-text.json: outfit ${skinId} has no ${lang} text object`);
    const text: OutfitText = {};
    const code = words(own.code), description = words(own.description);
    if (code) text.code = code;
    if (description) text.description = description;
    if (code || description) slice.outfits[skinId] = text;
  }
  for (const [name, row] of Object.entries(source.series)) {
    if (!plain(row)) throw new Error(`data/official-skin-text.json: series ${name} is not an object`);
    const own = words(row[lang]);
    if (own) slice.series[name] = own;
  }
  return slice;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

function isSlice(value: unknown, lang: SkinTextLanguage): value is OfficialSkinTextSlice {
  return plain(value) && value.version === 1 && value.lang === lang && plain(value.outfits) && plain(value.series);
}

async function fetchSlice(url: string, lang: SkinTextLanguage, fetcher: Fetcher): Promise<OfficialSkinTextSlice> {
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Official outfit text returned ${response.status}`);
  const data = await response.json();
  if (!isSlice(data, lang)) throw new Error('Official outfit text is invalid');
  return data;
}

/**
 * The release's slice, else the deployment's own copy (a release compiled before this file
 * existed has none), else null: the page keeps English. Never throws, never retries.
 */
export async function loadOfficialSkinText(releaseUrl: string, lang: SkinTextLanguage, fetcher: Fetcher = fetch): Promise<OfficialSkinTextSlice | null> {
  const own = officialSkinTextPath(lang);
  for (const url of releaseUrl === own ? [own] : [releaseUrl, own]) {
    try { return await fetchSlice(url, lang, fetcher); } catch { /* the next source, then English */ }
  }
  return null;
}
