/**
 * Operators' story text in the words the JP, KR and CN game clients print: the profile, basic
 * info, the physical exam, the archive files and the voice lines.
 *
 * arkpedia-data's `official-operator-story` import stage writes data/official-operator-story.json,
 * pairing every item with the record by game id and writing a client's text only where the EN
 * tables give the record's English there and the client's shape equals Global's
 * (importer/scripts/sync/sync-official-operator-story.mjs). scripts/build/build-official-operator-story.ts
 * cuts it into one file per operator and language, /operator-story/<lang>/<game id>.json, which
 * scripts/content/export.mjs publishes with the release. The operator page fetches only the
 * reader's language's file for the operator it shows (useOperatorStory).
 *
 * Display only. The record keeps its English (search, keys, section ids); an item the file
 * lacks prints the record's English.
 */
import { OFFICIAL_NAME_LANGUAGES, officialNameLanguage, type OfficialNameLanguage } from './officialRecordNames';

export const OPERATOR_STORY_LANGUAGES = OFFICIAL_NAME_LANGUAGES;
export type OperatorStoryLanguage = OfficialNameLanguage;
export const operatorStoryLanguage = officialNameLanguage;

/** A game id as a file name: the ids are ASCII words (char_002_amiya), nothing else is let through. */
export const operatorStoryId = (id: string | null | undefined) => (id && /^[a-z0-9_]+$/i.test(id) ? id : null);
export const operatorStoryPath = (lang: OperatorStoryLanguage, id: string) => `/operator-story/${lang}/${id}.json`;

/** One operator's story text in one language, as the import stage writes it. Every part is optional. */
export interface OperatorStory {
  profile?: string;
  /** The client's label and value for each of the record's rows, in the record's order. */
  basicInfo?: [string, string][];
  physicalExam?: [string, string][];
  /** By the record's file title (its English section name). */
  files?: Record<string, { title: string; text: string }>;
  /** By voice set (the operator's game id for its own lines, an outfit's word key) and voice id. */
  voices?: Record<string, Record<string, { title: string; text: string }>>;
}

export interface OperatorStoryFile extends OperatorStory { version: 1; lang: OperatorStoryLanguage; id: string }

/** data/official-operator-story.json as the import stage writes it. */
export interface OfficialOperatorStorySource {
  version: 1;
  text: Partial<Record<OperatorStoryLanguage, Record<string, OperatorStory>>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const words = (value: unknown) => typeof value === 'string';
const rows = (value: unknown) => value === undefined || (Array.isArray(value) && value.every(row => Array.isArray(row) && row.length === 2 && row.every(words)));
const titled = (value: unknown) => plain(value) && words(value.title) && words(value.text);

function isOperatorStory(value: unknown): value is OperatorStory {
  return plain(value) && (value.profile === undefined || words(value.profile)) && rows(value.basicInfo) && rows(value.physicalExam)
    && (value.files === undefined || (plain(value.files) && Object.values(value.files).every(titled)))
    && (value.voices === undefined || (plain(value.voices) && Object.values(value.voices).every(set => plain(set) && Object.values(set).every(titled))));
}

/** The files for one language, by game id. A source of another shape fails the build. */
export function operatorStoryFiles(source: OfficialOperatorStorySource | null, lang: OperatorStoryLanguage): Map<string, OperatorStoryFile> {
  const files = new Map<string, OperatorStoryFile>();
  if (!source) return files;
  if (!plain(source) || source.version !== 1 || !plain(source.text)) throw new Error('data/official-operator-story.json is not {"version":1,"text":{"<lang>":{...}}}');
  const operators = source.text[lang] ?? {};
  if (!plain(operators)) throw new Error(`data/official-operator-story.json has no operators for ${lang}`);
  for (const [key, story] of Object.entries(operators)) {
    const id = operatorStoryId(key);
    if (!id || !isOperatorStory(story)) throw new Error(`data/official-operator-story.json: ${lang} ${key} is not an operator's story text`);
    files.set(id, { ...story, version: 1, lang, id });
  }
  return files;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

async function fetchFile(url: string, lang: OperatorStoryLanguage, id: string, fetcher: Fetcher): Promise<OperatorStoryFile | null> {
  try {
    const response = await fetcher(url);
    if (!response.ok) return null;
    const data = await response.json();
    return plain(data) && data.version === 1 && data.lang === lang && data.id === id && isOperatorStory(data) ? data as unknown as OperatorStoryFile : null;
  } catch {
    return null;
  }
}

/**
 * The release's file for this operator, else null: the page keeps English. Never throws,
 * never retries. A deployment carries no copy (the files are per operator, and only the
 * release publishes them), so a release compiled before these files existed prints English.
 * `local` is for `next dev`, whose public/ has the files build-official-operator-story.ts
 * wrote while the release it reads may not.
 */
export async function loadOperatorStory(url: string, lang: OperatorStoryLanguage, id: string, { fetcher = fetch, local = false }: { fetcher?: Fetcher; local?: boolean } = {}): Promise<OperatorStoryFile | null> {
  const own = operatorStoryPath(lang, id);
  const found = await fetchFile(url, lang, id, fetcher);
  return found ?? (local && url !== own ? fetchFile(own, lang, id, fetcher) : null);
}
