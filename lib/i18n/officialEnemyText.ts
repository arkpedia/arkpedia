/**
 * The game's own handbook text for enemies in a reader's language: each enemy's description and
 * ability lines, and the races' names. Japanese from the JP client, Korean from the KR client,
 * Simplified Chinese from the CN client. Enemy names are in the official names' records file
 * (lib/i18n/officialRecordNames.ts); this is the rest of what the enemy pages print from the
 * handbook.
 *
 * arkpedia-data's `official-enemy-text` import stage writes data/official-enemy-text.json from
 * those clients' tables, joined on the game's enemy ids and keyed by the site's slug. It writes a
 * client's text only where the EN handbook gives the record's English, and an ability list only
 * where the client's lines match English in number and format, so a list here lines up with the
 * record's line for line.
 *
 * scripts/build/build-official-enemy-text.ts cuts it into small files, as record text is cut
 * (lib/i18n/officialRecordText.ts):
 *
 *   - /enemy-text/<lang>/<slug>.json, one enemy's description and abilities, fetched only for
 *     the enemy whose record is open. An enemy the client has nothing for has no file.
 *   - /enemy-text/<lang>.json, the eleven race names, which the grid's race chips need up front.
 *
 * scripts/content/export.mjs publishes them in the content release, and prebuild/predev write the
 * deployment's own copy. Only the reader's language is ever fetched.
 *
 * Display only: the English record stays what the page reads (the panel works out Unblockable and
 * the block count from the English abilities), filters by, sorts by and links by. Anything absent
 * prints English. Traditional Chinese has no client tables, so it has no files.
 */
import { OFFICIAL_NAME_LANGUAGES, type OfficialNameLanguage } from './officialRecordNames';

/** A slug that can name a file: the site's slugs are lowercase letters, digits and underscores. */
export const enemyTextSlug = (slug: string | null | undefined) => (slug && /^[a-z0-9_]+$/.test(slug) ? slug : null);
export const enemyTextPath = (lang: OfficialNameLanguage, slug: string) => `/enemy-text/${lang}/${slug}.json`;
export const enemyRacesPath = (lang: OfficialNameLanguage) => `/enemy-text/${lang}.json`;

/** One enemy's text in one language: what the client has of it, each part optional. */
export interface OfficialEnemyEntry {
  description?: string;
  /** Every ability line, in the record's order; present only where the client has them all. */
  abilities?: string[];
}

/** One enemy's file. */
export interface OfficialEnemyFile extends OfficialEnemyEntry {
  version: 1;
  lang: OfficialNameLanguage;
  slug: string;
}

/** One language's race names, by the site's (English) race name. */
export interface OfficialEnemyRaces {
  version: 1;
  lang: OfficialNameLanguage;
  races: Record<string, string>;
}

/** data/official-enemy-text.json as the import stage writes it. */
export interface OfficialEnemyTextSource {
  version: 1;
  races: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, string>>>;
  enemies: Record<string, { id: string } & Partial<Record<OfficialNameLanguage, OfficialEnemyEntry>>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const words = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** A file of another shape throws: the build must not publish text it cannot vouch for. */
function checkSource(source: OfficialEnemyTextSource) {
  if (!plain(source) || source.version !== 1 || !plain(source.races) || !plain(source.enemies)) {
    throw new Error('data/official-enemy-text.json is not {"version":1,"races":{...},"enemies":{...}}');
  }
  for (const [slug, row] of Object.entries(source.enemies)) {
    if (!enemyTextSlug(slug)) throw new Error(`data/official-enemy-text.json: enemy ${slug} is not a slug a file can carry`);
    if (!plain(row)) throw new Error(`data/official-enemy-text.json: enemy ${slug} is not an object`);
    for (const lang of OFFICIAL_NAME_LANGUAGES) {
      const entry = row[lang];
      if (entry === undefined) continue;
      if (!plain(entry) || (entry.description !== undefined && !words(entry.description))
        || (entry.abilities !== undefined && (!Array.isArray(entry.abilities) || !entry.abilities.every(line => typeof line === 'string')))) {
        throw new Error(`data/official-enemy-text.json: enemy ${slug} has ${lang} text of another shape`);
      }
    }
  }
}

/** One language's files: each enemy's by slug, and the race names. Data without the stage's file
 *  has no enemy files and no race names. */
export function officialEnemyTextFiles(source: OfficialEnemyTextSource | null, lang: OfficialNameLanguage): { enemies: Map<string, OfficialEnemyFile>; races: OfficialEnemyRaces } {
  const enemies = new Map<string, OfficialEnemyFile>();
  const races: OfficialEnemyRaces = { version: 1, lang, races: {} };
  if (source === null) return { enemies, races };
  checkSource(source);
  for (const [slug, row] of Object.entries(source.enemies)) {
    const entry = row[lang];
    if (!entry) continue;
    const file: OfficialEnemyFile = { version: 1, lang, slug };
    if (entry.description) file.description = entry.description.trim();
    if (entry.abilities?.length) file.abilities = entry.abilities;
    if (file.description || file.abilities) enemies.set(slug, file);
  }
  for (const [name, row] of Object.entries(source.races)) {
    const official = plain(row) ? row[lang] : undefined;
    if (words(official)) races.races[name] = official.trim();
  }
  return { enemies, races };
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

/** The release's copy, else the deployment's own (a release compiled before these files existed
 *  has none), else null: the page keeps English. Never throws, never retries. */
async function loadEither<T>(releaseUrl: string, own: string, valid: (value: unknown) => value is T, fetcher: Fetcher): Promise<T | null> {
  for (const url of releaseUrl === own ? [own] : [releaseUrl, own]) {
    try {
      const response = await fetcher(url);
      if (!response.ok) continue;
      const data = await response.json();
      if (valid(data)) return data;
    } catch { /* the next source, then English */ }
  }
  return null;
}

/** One enemy's file, or null: the client has nothing for it, or no copy has the files. */
export function loadOfficialEnemyFile(releaseUrl: string, lang: OfficialNameLanguage, slug: string, fetcher: Fetcher = fetch): Promise<OfficialEnemyFile | null> {
  const valid = (value: unknown): value is OfficialEnemyFile => plain(value) && value.version === 1 && value.lang === lang && value.slug === slug
    && (value.description === undefined || words(value.description)) && (value.abilities === undefined || Array.isArray(value.abilities));
  return loadEither(releaseUrl, enemyTextPath(lang, slug), valid, fetcher);
}

/** One language's race names, or null. */
export function loadOfficialEnemyRaces(releaseUrl: string, lang: OfficialNameLanguage, fetcher: Fetcher = fetch): Promise<OfficialEnemyRaces | null> {
  const valid = (value: unknown): value is OfficialEnemyRaces => plain(value) && value.version === 1 && value.lang === lang && plain(value.races);
  return loadEither(releaseUrl, enemyRacesPath(lang), valid, fetcher);
}

/**
 * An enemy's ability lines to print: the client's where it has the whole list for exactly the
 * record's lines, else null and the page prints English. The count is checked again here because
 * the file and the record can come from different data (a release's file, the deployment's record).
 */
export function officialAbilities(entry: OfficialEnemyEntry | null | undefined, count: number): string[] | null {
  const lines = entry?.abilities;
  return lines && lines.length === count && lines.every(line => typeof line === 'string' && line.trim()) ? lines : null;
}
