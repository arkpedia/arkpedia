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
 * record's line for line. scripts/build/build-official-enemy-text.ts cuts one file per language,
 * /official-enemy-text-<lang>.json (some 200 KB compressed), which scripts/content/export.mjs
 * publishes in the content release and prebuild/predev write as the deployment's own copy. Only
 * the pages that print enemy text download it, and only for the reader's language.
 *
 * Display only: the English record stays what the page reads (the panel works out Unblockable and
 * the block count from the English abilities), filters by, sorts by and links by. Anything the
 * file lacks prints English. Traditional Chinese has no client tables, so it has no file.
 */
import { OFFICIAL_NAME_LANGUAGES, type OfficialNameLanguage } from './officialRecordNames';

export const officialEnemyTextPath = (lang: OfficialNameLanguage) => `/official-enemy-text-${lang}.json`;

/** One enemy's text in one language: what the client has of it, each part optional. */
export interface OfficialEnemyEntry {
  description?: string;
  /** Every ability line, in the record's order; present only where the client has them all. */
  abilities?: string[];
}

/** One language's file. */
export interface OfficialEnemyTextSlice {
  version: 1;
  lang: OfficialNameLanguage;
  /** By the site's enemy slug. */
  enemies: Record<string, OfficialEnemyEntry>;
  /** By the site's (English) race name. */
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

/** One language's slice of the stage's file. Data without the file has an empty one. */
export function officialEnemyTextSlice(source: OfficialEnemyTextSource | null, lang: OfficialNameLanguage): OfficialEnemyTextSlice {
  const slice: OfficialEnemyTextSlice = { version: 1, lang, enemies: {}, races: {} };
  if (source === null) return slice;
  checkSource(source);
  for (const [slug, row] of Object.entries(source.enemies)) {
    const entry = row[lang];
    if (!entry) continue;
    const out: OfficialEnemyEntry = {};
    if (entry.description) out.description = entry.description.trim();
    if (entry.abilities?.length) out.abilities = entry.abilities;
    if (out.description || out.abilities) slice.enemies[slug] = out;
  }
  for (const [name, row] of Object.entries(source.races)) {
    const official = plain(row) ? row[lang] : undefined;
    if (words(official)) slice.races[name] = official.trim();
  }
  return slice;
}

const isSlice = (value: unknown, lang: OfficialNameLanguage): value is OfficialEnemyTextSlice =>
  plain(value) && value.version === 1 && value.lang === lang && plain(value.enemies) && plain(value.races);

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

/**
 * The release's file, else the deployment's own copy (a release compiled before this file existed
 * has none), else null: the page keeps English. Never throws, never retries.
 */
export async function loadOfficialEnemyText(releaseUrl: string, lang: OfficialNameLanguage, fetcher: Fetcher = fetch): Promise<OfficialEnemyTextSlice | null> {
  const own = officialEnemyTextPath(lang);
  for (const url of releaseUrl === own ? [own] : [releaseUrl, own]) {
    try {
      const response = await fetcher(url);
      if (!response.ok) continue;
      const data = await response.json();
      if (isSlice(data, lang)) return data;
    } catch { /* the next source, then English */ }
  }
  return null;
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
