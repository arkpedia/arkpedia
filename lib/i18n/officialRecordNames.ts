/**
 * The game's own names for operators, outfits and branches in a reader's language: Japanese
 * from the JP client, Korean from the KR client, Simplified Chinese from the CN client.
 *
 * arkpedia-data's `official-names` import stage writes data/official-names.json from those
 * clients' tables, joined on the game's ids (never on a display name; never the operator
 * records' wiki-typed `otherLanguages`). scripts/build/build-official-names.ts cuts it into one
 * small file per language, /official-names-<lang>.json, which scripts/content/export.mjs
 * publishes in the content release and prebuild/predev write as the deployment's own copy. A
 * reader downloads only the file for the language they picked.
 *
 * The names are display only: a link, a sort, a filter, a stored key and the page's address
 * keep the English name. A name a client does not have is absent, and the site prints English.
 * Traditional Chinese has no client tables anywhere, so it has no file and keeps English.
 */

/** The languages with an official client, and the file each reads. */
export const OFFICIAL_NAME_LANGUAGES = ['ja', 'ko', 'zh-CN'] as const;
export type OfficialNameLanguage = typeof OFFICIAL_NAME_LANGUAGES[number];

export const officialNamesPath = (lang: OfficialNameLanguage) => `/official-names-${lang}.json`;

export function officialNameLanguage(lang: string): OfficialNameLanguage | null {
  return (OFFICIAL_NAME_LANGUAGES as readonly string[]).includes(lang) ? lang as OfficialNameLanguage : null;
}

/** One language's names: operator by the site's name, outfit by its skin id, branch by the site's name. */
export interface OfficialNameSlice {
  version: 1;
  lang: OfficialNameLanguage;
  operators: Record<string, string>;
  outfits: Record<string, string>;
  /** The same outfits by the site's own key for one, "Model / Outfit" (lib/skins/skinAvailability.ts
   *  skinKey), for the many records that carry no skin id. Keyed on the SITE's outfit records, whose
   *  English name can differ from the client's ("Camping Time Nya", not "Camping Time!"). Absent in
   *  a file from before it. */
  outfitNames?: Record<string, string>;
  branches: Record<string, string>;
}

/** data/official-names.json as the import stage writes it. */
export interface OfficialNamesSource {
  version: 1;
  operators: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  outfits: Record<string, { name: string; model: string } & Partial<Record<OfficialNameLanguage, string>>>;
  branches: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** An outfit record as the site has it (data/skins.json). */
export interface SiteOutfit { name: string; model: string; skinId?: string }

/** One language's slice of the stage's file. A file of another shape throws: the build must not
 *  publish names it cannot vouch for. `siteOutfits` are the site's outfit records, which give the
 *  outfit names their site keys. */
export function officialNameSlice(source: OfficialNamesSource | null, lang: OfficialNameLanguage, siteOutfits: readonly SiteOutfit[]): OfficialNameSlice {
  const slice: OfficialNameSlice = { version: 1, lang, operators: {}, outfits: {}, outfitNames: {}, branches: {} };
  if (source === null) return slice;
  if (!plain(source) || source.version !== 1 || !plain(source.operators) || !plain(source.outfits) || !plain(source.branches)) {
    throw new Error('data/official-names.json is not {"version":1,"operators":{...},"outfits":{...},"branches":{...}}');
  }
  for (const kind of ['operators', 'outfits', 'branches'] as const) {
    for (const [key, row] of Object.entries(source[kind])) {
      const name = plain(row) ? row[lang] : undefined;
      if (typeof name === 'string' && name.trim()) slice[kind][key] = name.trim();
    }
  }
  for (const outfit of siteOutfits) {
    const official = outfit.skinId && Object.hasOwn(slice.outfits, outfit.skinId) ? slice.outfits[outfit.skinId] : null;
    if (official) slice.outfitNames![`${outfit.model} / ${outfit.name}`] = official;
  }
  return slice;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

function isSlice(value: unknown, lang: OfficialNameLanguage): value is OfficialNameSlice {
  return plain(value) && value.version === 1 && value.lang === lang && plain(value.operators) && plain(value.outfits) && plain(value.branches)
    && (value.outfitNames === undefined || plain(value.outfitNames));
}

async function fetchSlice(url: string, lang: OfficialNameLanguage, fetcher: Fetcher): Promise<OfficialNameSlice> {
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Official names returned ${response.status}`);
  const data = await response.json();
  if (!isSlice(data, lang)) throw new Error('Official names are invalid');
  return data;
}

/**
 * The release's slice, else the deployment's own copy (a release compiled before this file
 * existed has none), else null: the page keeps English. Never throws, never retries.
 */
export async function loadOfficialNames(releaseUrl: string, lang: OfficialNameLanguage, fetcher: Fetcher = fetch): Promise<OfficialNameSlice | null> {
  const own = officialNamesPath(lang);
  for (const url of releaseUrl === own ? [own] : [releaseUrl, own]) {
    try { return await fetchSlice(url, lang, fetcher); } catch { /* the next source, then English */ }
  }
  return null;
}
