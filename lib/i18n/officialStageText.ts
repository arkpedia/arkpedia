/**
 * The game's own words for the stage pages' record text in a reader's language: Japanese from
 * the JP client, Korean from the KR client, Simplified Chinese from the CN client.
 *
 * arkpedia-data's `official-stage-text` import stage writes data/official-stage-text.json from
 * those clients' tables, joined on the game's ids, and only where the EN table gives the site's
 * English at that place. scripts/build/build-official-stage-text.ts cuts it into:
 *
 *   - /official-stage-text-<lang>.json: the names of chapters, events and modes (by content
 *     id), the stage list's storyline headings (by group id), map tiles and the devices a map
 *     starts with (by key). Small; the stage pages load it.
 *   - /stage-text/<lang>/<content id>.json: the descriptions of one content's stages, by slug.
 *     All of them are some 250 KB compressed per language, so a stage page loads only the file
 *     of the stage it shows.
 *
 * scripts/content/export.mjs publishes both in the content release and prebuild/predev write
 * the deployment's own copy, as with the names files (officialRecordNames.ts). Stage names are
 * in the names files' second file (officialRecordsSlice).
 *
 * Display only: a link, a sort, a filter, a search, a stored key, an asset path and the page's
 * address keep the English. Anything a client lacks is absent, and the page prints English.
 * Traditional Chinese has no client tables anywhere, so it has no files and keeps English.
 */
import { OFFICIAL_NAME_LANGUAGES, type OfficialNameLanguage } from './officialRecordNames';

export const STAGE_TEXT_LANGUAGES = OFFICIAL_NAME_LANGUAGES;

export const officialStageTextPath = (lang: OfficialNameLanguage) => `/official-stage-text-${lang}.json`;
export const stageDescriptionsPath = (lang: OfficialNameLanguage, contentId: string) => `/stage-text/${lang}/${encodeURIComponent(contentId)}.json`;

/** A map tile's or device's name and description in one language. */
export interface OfficialNamedText { name: string; description: string | null }

/** One language's names file. */
export interface OfficialStageTextSlice {
  version: 1;
  lang: OfficialNameLanguage;
  /** A chapter's, event's or mode's name by the content id ("main_1", "act17d5"). */
  contents: Record<string, string>;
  /** A storyline heading by the stage list's group id: a side-story line's name ("ssLine_1"),
   *  or a main story act's title ("act_0"), which the page words around. */
  storylines: Record<string, string>;
  tiles: Record<string, OfficialNamedText>;
  devices: Record<string, OfficialNamedText>;
  /** The content ids that have a descriptions file, so a stage of any other content (Integrated
   *  Strategies, Contingency Contract, Reclamation) asks for none. Written by the builder. */
  described?: string[];
}

/** One content's stage descriptions in one language, by slug. */
export interface StageDescriptionsFile {
  version: 1;
  lang: OfficialNameLanguage;
  descriptions: Record<string, string>;
}

type ByLanguage<T> = Partial<Record<OfficialNameLanguage, T>>;

/** data/official-stage-text.json as the import stage writes it. */
export interface OfficialStageTextSource {
  version: 1;
  descriptions: Record<string, { id: string } & ByLanguage<string>>;
  contents: Record<string, ByLanguage<string>>;
  storylines: Record<string, ByLanguage<string>>;
  tiles: Record<string, ByLanguage<OfficialNamedText>>;
  devices: Record<string, ByLanguage<OfficialNamedText>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const KINDS = ['descriptions', 'contents', 'storylines', 'tiles', 'devices'] as const;

/** A file of another shape throws: the build must not publish text it cannot vouch for. */
function checkSource(source: OfficialStageTextSource) {
  if (!plain(source) || source.version !== 1 || KINDS.some(kind => !plain(source[kind]))) {
    throw new Error('data/official-stage-text.json is not {"version":1,"descriptions":{...},"contents":{...},"storylines":{...},"tiles":{...},"devices":{...}}');
  }
}

/** One language's strings of one kind, by the file's key; a row without that language is left out. */
function strings(rows: Record<string, unknown>, lang: OfficialNameLanguage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, row] of Object.entries(rows)) {
    const value = plain(row) ? row[lang] : undefined;
    if (typeof value === 'string' && value.trim()) out[key] = value;
  }
  return out;
}

function named(rows: Record<string, unknown>, lang: OfficialNameLanguage): Record<string, OfficialNamedText> {
  const out: Record<string, OfficialNamedText> = {};
  for (const [key, row] of Object.entries(rows)) {
    const value = plain(row) ? row[lang] : undefined;
    if (!plain(value) || typeof value.name !== 'string' || !value.name.trim()) continue;
    out[key] = { name: value.name, description: typeof value.description === 'string' && value.description.trim() ? value.description : null };
  }
  return out;
}

/** One language's names file. Data without the stage's file has an empty one. */
export function officialStageTextSlice(source: OfficialStageTextSource | null, lang: OfficialNameLanguage): OfficialStageTextSlice {
  if (source === null) return { version: 1, lang, contents: {}, storylines: {}, tiles: {}, devices: {} };
  checkSource(source);
  return { version: 1, lang, contents: strings(source.contents, lang), storylines: strings(source.storylines, lang), tiles: named(source.tiles, lang), devices: named(source.devices, lang) };
}

/**
 * One language's description files, by content id, from the site's stage records ({slug,
 * content id}). A stage the records no longer have, or one with no content, has no file.
 */
export function stageDescriptionFiles(source: OfficialStageTextSource | null, lang: OfficialNameLanguage, stages: readonly { slug: string; contentId: string | null }[]): Map<string, StageDescriptionsFile> {
  const files = new Map<string, StageDescriptionsFile>();
  if (source === null) return files;
  checkSource(source);
  const descriptions = strings(source.descriptions, lang);
  for (const { slug, contentId } of stages) {
    if (!contentId || !Object.hasOwn(descriptions, slug)) continue;
    let file = files.get(contentId);
    if (!file) { file = { version: 1, lang, descriptions: {} }; files.set(contentId, file); }
    file.descriptions[slug] = descriptions[slug];
  }
  return files;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

const isSlice = (value: unknown, lang: OfficialNameLanguage): value is OfficialStageTextSlice =>
  plain(value) && value.version === 1 && value.lang === lang && plain(value.contents) && plain(value.storylines) && plain(value.tiles) && plain(value.devices)
  && (value.described === undefined || (Array.isArray(value.described) && value.described.every(id => typeof id === 'string')));
const isDescriptions = (value: unknown, lang: OfficialNameLanguage): value is StageDescriptionsFile =>
  plain(value) && value.version === 1 && value.lang === lang && plain(value.descriptions);

/**
 * A file from the release, else the deployment's own copy (a release compiled before these
 * files existed has none), else null: the page keeps English. Never throws, never retries.
 */
async function load<T>(releaseUrl: string, own: string, valid: (value: unknown) => value is T, fetcher: Fetcher): Promise<T | null> {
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

export const loadOfficialStageText = (releaseUrl: string, lang: OfficialNameLanguage, fetcher: Fetcher = fetch) =>
  load(releaseUrl, officialStageTextPath(lang), (value): value is OfficialStageTextSlice => isSlice(value, lang), fetcher);

export const loadStageDescriptions = (releaseUrl: string, lang: OfficialNameLanguage, contentId: string, fetcher: Fetcher = fetch) =>
  load(releaseUrl, stageDescriptionsPath(lang, contentId), (value): value is StageDescriptionsFile => isDescriptions(value, lang), fetcher);
