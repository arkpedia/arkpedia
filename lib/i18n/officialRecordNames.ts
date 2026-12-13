/**
 * The game's own names for operators, outfits, branches and materials in a reader's language: Japanese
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
 * keep the English name. A name the client lacks can come from a publisher notice, otherwise the site prints English.
 * Traditional Chinese has no client tables anywhere, so it has no file and keeps English.
 *
 * Enemies and stages are in a second file per language, /official-names-<lang>-records.json
 * (officialRecordsSlice): some 60 KB compressed, twice the first file, which every page of a
 * visit loads. Only the search and the pages that print enemy or stage names fetch it.
 *
 * The same file carries event and banner names (`events`, `banners`), from the regional table
 * (data/regional-schedules.json) by the rules of lib/i18n/officialMaterial.ts, so a page that does
 * not carry that 3 MB table can still print them. Japanese and Korean only: the table holds no
 * CN board yet.
 */
import { officialBanner, officialEvent } from './officialMaterial';
import type { RegionalSchedules } from '@/lib/time/regional';

/** The languages with an official client, and the file each reads. */
export const OFFICIAL_NAME_LANGUAGES = ['ja', 'ko', 'zh-CN'] as const;
export type OfficialNameLanguage = typeof OFFICIAL_NAME_LANGUAGES[number];

export const officialNamesPath = (lang: OfficialNameLanguage) => `/official-names-${lang}.json`;
export const officialRecordsPath = (lang: OfficialNameLanguage) => `/official-names-${lang}-records.json`;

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
  /** Faction names, keyed by the site's English name. Older files may omit them. */
  factions?: Record<string, string>;
  /** Materials by the site's name ("Orirock Cube"). Absent in a file from before them. */
  items?: Record<string, string>;
  /** Events by the site's (Global's) name, and banners that are one banner on every server. Absent
   *  in a file from before them. */
  events?: Record<string, string>;
  banners?: Record<string, string>;
}

// Regional announcements precede the client table. The client's entry wins once it arrives.
// JP https://www.arknights.jp/news/5331
// KR https://ark-kr-static-online-1300509597.yo-star.com/announce/Android/announcement/1435.html (§03)
const ANNOUNCED_OUTFITS: Record<string, { ja: string; ko: string }> = {
  'char_4138_narant@littlePony#1': { ja: '素直で誠実な者', ko: '정직과 진실함' },
  'char_4080_lin@littlePony#1': { ja: '探求の魔法', ko: '지식과 마법' },
  'char_423_blemsh@littlePony#1': { ja: '優しく強い心', ko: '친절과 강인함' },
};

export function officialOutfitName(lang: string, skinId: string | null | undefined, outfits?: OfficialNameSlice['outfits']): string | null {
  if (!skinId) return null;
  if (outfits && Object.hasOwn(outfits, skinId)) return outfits[skinId];
  return (lang === 'ja' || lang === 'ko') && Object.hasOwn(ANNOUNCED_OUTFITS, skinId) ? ANNOUNCED_OUTFITS[skinId][lang] : null;
}

/** data/official-names.json as the import stage writes it. */
export interface OfficialNamesSource {
  version: 1;
  operators: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  outfits: Record<string, { name: string; model: string } & Partial<Record<OfficialNameLanguage, string>>>;
  branches: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  factions?: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  /** Enemies and stages by the site's slug, materials by the site's name. Absent in a file from
   *  before the stage named them. */
  enemies?: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  items?: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  stages?: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
}

/** One language's enemy and stage names, both by the site's slug (the second file). */
export interface OfficialRecordsSlice {
  version: 1;
  lang: OfficialNameLanguage;
  enemies: Record<string, string>;
  stages: Record<string, string>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** An outfit record as the site has it (data/skins.json). */
export interface SiteOutfit { name: string; model: string; skinId?: string }

/** One language's slice of the stage's file. A file of another shape throws: the build must not
 *  publish names it cannot vouch for. `siteOutfits` are the site's outfit records, which give the
 *  outfit names their site keys; `regional` is the regional table, which gives the event and
 *  banner names (null where the data has none). */
export function officialNameSlice(source: OfficialNamesSource | null, lang: OfficialNameLanguage, siteOutfits: readonly SiteOutfit[], regional: RegionalSchedules | null): OfficialNameSlice {
  const slice: OfficialNameSlice = { version: 1, lang, operators: {}, outfits: {}, outfitNames: {}, branches: {}, items: {}, events: {}, banners: {} };
  for (const name of Object.keys(regional?.servers?.en?.events ?? {})) {
    const official = officialEvent(regional, lang, name)?.name;
    if (official) slice.events![name] = official;
  }
  for (const name of Object.keys(regional?.servers?.en?.banners ?? {})) {
    const official = officialBanner(regional, lang, name)?.name;
    if (official) slice.banners![name] = official;
  }
  if (source === null) return slice;
  checkSource(source);
  if (source.factions) slice.factions = namesIn(source.factions, lang);
  for (const kind of ['operators', 'outfits', 'branches', 'items'] as const) Object.assign(slice[kind]!, namesIn(source[kind], lang));
  for (const outfit of siteOutfits) {
    const official = officialOutfitName(lang, outfit.skinId, slice.outfits);
    if (official) slice.outfitNames![`${outfit.model} / ${outfit.name}`] = official;
  }
  return slice;
}

/** A file of another shape throws: the build must not publish names it cannot vouch for. The
 *  kinds the stage added later may be absent, never of another shape. */
function checkSource(source: OfficialNamesSource) {
  if (!plain(source) || source.version !== 1 || !plain(source.operators) || !plain(source.outfits) || !plain(source.branches)
    || [source.enemies, source.items, source.stages, source.factions].some(kind => kind !== undefined && !plain(kind))) {
    throw new Error('data/official-names.json is not {"version":1,"operators":{...},"outfits":{...},"branches":{...}}');
  }
}

/** One language's names of one kind, by the file's key; a row without that language is left out. */
function namesIn(rows: Record<string, unknown> | undefined, lang: OfficialNameLanguage): Record<string, string> {
  const names: Record<string, string> = {};
  for (const [key, row] of Object.entries(rows ?? {})) {
    const name = plain(row) ? row[lang] : undefined;
    if (typeof name === 'string' && name.trim()) names[key] = name.trim();
  }
  return names;
}

/** One language's enemy and stage names, the second file. Data without names has an empty one. */
export function officialRecordsSlice(source: OfficialNamesSource | null, lang: OfficialNameLanguage): OfficialRecordsSlice {
  if (source === null) return { version: 1, lang, enemies: {}, stages: {} };
  checkSource(source);
  return { version: 1, lang, enemies: namesIn(source.enemies, lang), stages: namesIn(source.stages, lang) };
}

/** The form a page prints an event or banner name in: no bracketed tag, no "Rerun". */
export const shortEventName = (name: string) => name.replace(/\[[^\]]*\]/g, ' ').replace(/\brerun\b/gi, ' ').replace(/\s+/g, ' ').trim();

/* How the clients mark a rerun's name: JP 「・復刻」 (some rows "·復刻"), KR " (재개방)". */
const RERUN_MARK = /\s*(?:[・·]復刻|\(재개방\))$/u;

/**
 * A lookup of event or banner names by the site's full name ("[Side Story] Code of Brawl") or the
 * short form a page prints: "Code of Brawl" names the first run, "Code of Brawl Rerun" the rerun.
 * Where the table has only the rerun (an event older than the server's records), the first run's
 * name is the rerun's with the client's own rerun mark taken off, and only that mark. A short form
 * two records share with different official names is left out: it cannot say which.
 */
export function fullOrShortName(names: Record<string, string> | undefined): (name: string | null | undefined) => string | null {
  const first = new Map<string, string | null>();
  const reruns = new Map<string, string | null>();
  const fromReruns = new Map<string, string | null>();
  const put = (map: Map<string, string | null>, key: string, official: string) => map.set(key, map.has(key) && map.get(key) !== official ? null : official);
  for (const [name, official] of Object.entries(names ?? {})) {
    const form = shortEventName(name);
    if (/\brerun\b/i.test(name)) {
      put(reruns, form, official);
      if (RERUN_MARK.test(official)) put(fromReruns, form, official.replace(RERUN_MARK, ''));
    } else if (form !== name) put(first, form, official);
  }
  return (name) => {
    if (!name || !names) return null;
    if (Object.hasOwn(names, name)) return names[name];
    const form = shortEventName(name);
    if (/\brerun\b/i.test(name)) return reruns.get(form) ?? null;
    return first.has(form) ? first.get(form) ?? null : fromReruns.get(form) ?? null;
  };
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

function isSlice(value: unknown, lang: OfficialNameLanguage): value is OfficialNameSlice {
  return plain(value) && value.version === 1 && value.lang === lang && plain(value.operators) && plain(value.outfits) && plain(value.branches)
    && (value.outfitNames === undefined || plain(value.outfitNames)) && (value.items === undefined || plain(value.items))
    && (value.factions === undefined || plain(value.factions))
    && (value.events === undefined || plain(value.events)) && (value.banners === undefined || plain(value.banners));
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

const isRecordsSlice = (value: unknown, lang: OfficialNameLanguage): value is OfficialRecordsSlice =>
  plain(value) && value.version === 1 && value.lang === lang && plain(value.enemies) && plain(value.stages);

/**
 * The enemy and stage names, from the release, else the deployment's own copy, else null: the
 * caller keeps English. A release compiled before this file existed has none. Never throws.
 */
export async function loadOfficialRecords(releaseUrl: string, lang: OfficialNameLanguage, fetcher: Fetcher = fetch): Promise<OfficialRecordsSlice | null> {
  const own = officialRecordsPath(lang);
  for (const url of releaseUrl === own ? [own] : [releaseUrl, own]) {
    try {
      const response = await fetcher(url);
      if (!response.ok) continue;
      const data = await response.json();
      if (isRecordsSlice(data, lang)) return data;
    } catch { /* the next source, then English */ }
  }
  return null;
}
