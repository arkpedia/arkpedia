/**
 * Operators' record text in the words the JP, KR and CN game clients print: skills, talents,
 * the trait, potentials, base skills, modules and summon names and descriptions.
 *
 * arkpedia-data's `official-record-text` import stage writes data/official-record-text.json,
 * pairing every item with the record by game id and writing a client's text only where its
 * numbers and shape equal Global's (importer/scripts/sync/sync-official-record-text.mjs).
 * scripts/build/build-official-record-text.ts cuts it into one small file per operator and
 * language, /record-text/<lang>/<game id>.json, which scripts/content/export.mjs publishes
 * with the release. The operator page fetches only the reader's language's file for the
 * operator it shows (useOperatorRecordText).
 *
 * Display only. The record keeps its English, which the page's logic reads (skill timing,
 * keyword highlighting, DPS); an item the file lacks prints the record's English.
 */
import { OFFICIAL_NAME_LANGUAGES, officialNameLanguage, type OfficialNameLanguage } from './officialRecordNames';

export const RECORD_TEXT_LANGUAGES = OFFICIAL_NAME_LANGUAGES;
export type RecordTextLanguage = OfficialNameLanguage;
export const recordTextLanguage = officialNameLanguage;

/** A game id as a file name: the ids are ASCII words (char_002_amiya), nothing else is let through. */
export const recordTextId = (id: string | null | undefined) => (id && /^[a-z0-9_]+$/i.test(id) ? id : null);
export const recordTextPath = (lang: RecordTextLanguage, id: string) => `/record-text/${lang}/${id}.json`;

export type ModuleEffectKind = 'newTrait' | 'traitImproved' | 'newTalent' | 'talentImproved';
export interface ModuleStageText { effects: { kind: ModuleEffectKind; name?: string; text: string }[] }

/** A term the game links in its text, in the client's words: what it does to an operator, and
 *  (for a term with an ally variant, ba.dt.erosion2) what an operator's use of it does to an enemy. */
export interface RecordTextTerm { name: string; description: string; enemies?: string }

/** One operator's text in one language, as the import stage writes it. Every part is optional. */
export interface SummonRecordText { name?: string; description?: string }

export interface OperatorRecordText {
  id: string;
  skills?: ({ name?: string; levels: string[] } | null)[];
  talents?: ({ name: string; rows: string[]; rowNames?: string[] } | null)[];
  trait?: string | Record<string, string>;
  potentials?: (string | null)[];
  baseSkills?: Record<string, { name: string; description: string }>;
  modules?: Record<string, { name?: string; missions?: string[]; stages?: (ModuleStageText | null)[] }>;
  /** Display text by concrete token id. No summon mechanics travel in this pack. */
  summons?: Record<string, SummonRecordText>;
  /** Where the client's text links a term, by the string's place (`skills/0/levels/3`): one
   *  `start:length:term id` per link, space apart, in UTF-16 units. */
  links?: Record<string, string>;
  terms?: Record<string, RecordTextTerm>;
}

/** One linked term in a string: where it is, and the client's explanation. */
export interface RecordTextMark extends RecordTextTerm { start: number; length: number; term: string }

/**
 * Every linked string of a file, by its text, with its links. A link that does not fit its
 * string, overlaps another or names a term the file does not explain is dropped. A string of
 * several lines is also filed line by line, for pages that print a trait or module effect one
 * line at a time.
 */
export function recordTextMarks(file: OperatorRecordText | null): Map<string, RecordTextMark[]> {
  return linkedTextMarks(file, place => {
    let value: unknown = file;
    for (const part of place.split('/')) value = plain(value) || Array.isArray(value) ? (value as Record<string, unknown>)[part] : undefined;
    return value;
  });
}

/** Some CN client strings encode line breaks twice. Work on the displayed
 * copy only: the client indexes links in UTF-16 units of the original string. */
export function displayRecordText(file: RecordTextFile | null): RecordTextFile | null {
  if (file?.lang !== 'zh-CN') return file;
  const breaks = (text: string) => text.replace(/\\n/g, '\n');
  const links = { ...file.links };
  function display(value: unknown, path: string): unknown {
    if (Array.isArray(value)) return value.map((item, index) => display(item, path + '/' + index));
    if (plain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, display(v, path + '/' + k)]));
    if (typeof value !== 'string' || !value.includes('\\n')) return value;
    const spec = links[path];
    if (typeof spec === 'string') {
      links[path] = spec.replace(/(?:^| )(\d+):(\d+):/g, (token, from, size) => {
        const start = Number(from), end = start + Number(size);
        if (end > value.length) return token;
        const before = breaks(value.slice(0, start)).length;
        const length = breaks(value.slice(start, end)).length;
        return (token.startsWith(' ') ? ' ' : '') + before + ':' + length + ':';
      });
    }
    return breaks(value);
  }
  const out = { ...file };
  for (const key of ['skills', 'trait', 'talents', 'modules'] as const) {
    if (file[key]) Object.assign(out, { [key]: display(file[key], key) });
  }
  if (file.links) out.links = links;
  return out;
}

/** The official files key links by their path. Drafts key them by the exact text. */
export function linkedTextMarks(file: Pick<OperatorRecordText, 'links' | 'terms'> | null, resolve: (place: string) => unknown): Map<string, RecordTextMark[]> {
  const marks = new Map<string, RecordTextMark[]>();
  if (!file?.links || !plain(file.links) || !plain(file.terms)) return marks;
  const terms = file.terms as Record<string, RecordTextTerm>;
  for (const [place, spec] of Object.entries(file.links)) {
    const value = resolve(place);
    if (typeof value !== 'string' || typeof spec !== 'string') continue;
    const found: RecordTextMark[] = [];
    for (const link of spec.split(' ')) {
      const [start, length, term] = [Number(link.split(':')[0]), Number(link.split(':')[1]), link.split(':').slice(2).join(':')];
      const own = Object.hasOwn(terms, term) ? terms[term] : undefined;
      if (!Number.isInteger(start) || !Number.isInteger(length) || start < 0 || length < 1 || start + length > value.length) continue;
      if (!own || typeof own.name !== 'string' || typeof own.description !== 'string') continue;
      if (found.length && start < found[found.length - 1].start + found[found.length - 1].length) continue;
      found.push({ start, length, term, name: own.name, description: own.description, ...(typeof own.enemies === 'string' ? { enemies: own.enemies } : {}) });
    }
    if (!found.length) continue;
    marks.set(value, found);
    let at = 0;
    for (const line of value.split('\n')) {
      const inside = found.filter(mark => mark.start >= at && mark.start + mark.length <= at + line.length).map(mark => ({ ...mark, start: mark.start - at }));
      if (inside.length && line !== value && !marks.has(line)) marks.set(line, inside);
      at += line.length + 1;
    }
  }
  return marks;
}

export interface RecordTextFile extends OperatorRecordText { version: 1; lang: RecordTextLanguage }

/** data/official-record-text.json as the import stage writes it. */
export interface OfficialRecordTextSource {
  version: 1;
  text: Partial<Record<RecordTextLanguage, Record<string, OperatorRecordText>>>;
}

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown) => value === undefined || Array.isArray(value);

/** The files for one language, by game id. A source of another shape fails the build. */
export function recordTextFiles(source: OfficialRecordTextSource | null, lang: RecordTextLanguage): Map<string, RecordTextFile> {
  const files = new Map<string, RecordTextFile>();
  if (!source) return files;
  if (!plain(source) || source.version !== 1 || !plain(source.text)) throw new Error('data/official-record-text.json is not {"version":1,"text":{"<lang>":{...}}}');
  const operators = source.text[lang] ?? {};
  if (!plain(operators)) throw new Error(`data/official-record-text.json has no operators for ${lang}`);
  for (const [name, text] of Object.entries(operators)) {
    const id = recordTextId(text?.id);
    if (!id || !isOperatorText(text)) throw new Error(`data/official-record-text.json: ${lang} ${name} is not an operator's text`);
    files.set(id, { version: 1, lang, ...text, id });
  }
  return files;
}

function isOperatorText(value: unknown): value is OperatorRecordText {
  return plain(value) && typeof value.id === 'string' && list(value.skills) && list(value.talents) && list(value.potentials)
    && (value.trait === undefined || typeof value.trait === 'string' || plain(value.trait))
    && (value.baseSkills === undefined || plain(value.baseSkills)) && (value.modules === undefined || plain(value.modules))
    && (value.summons === undefined || plain(value.summons) && Object.entries(value.summons).every(([id, token]) =>
      !!recordTextId(id) && plain(token) && (token.name === undefined || typeof token.name === 'string')
        && (token.description === undefined || typeof token.description === 'string')))
    && (value.links === undefined || plain(value.links)) && (value.terms === undefined || plain(value.terms));
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

async function fetchFile(url: string, lang: RecordTextLanguage, id: string, fetcher: Fetcher): Promise<RecordTextFile | null> {
  try {
    const response = await fetcher(url);
    if (!response.ok) return null;
    const data = await response.json();
    return plain(data) && data.version === 1 && data.lang === lang && data.id === id && isOperatorText(data) ? data as unknown as RecordTextFile : null;
  } catch {
    return null;
  }
}

/**
 * The release's file for this operator, else null: the page keeps English. Never throws,
 * never retries. A deployment carries no copy (the files are per operator, and only the
 * release publishes them), so a release compiled before these files existed prints English.
 * `local` is for `next dev`, whose public/ has the files build-official-record-text.ts wrote
 * while the release it reads may not.
 */
export async function loadRecordText(url: string, lang: RecordTextLanguage, id: string, { fetcher = fetch, local = false }: { fetcher?: Fetcher; local?: boolean } = {}): Promise<RecordTextFile | null> {
  const own = recordTextPath(lang, id);
  const found = await fetchFile(url, lang, id, fetcher);
  return found ?? (local && url !== own ? fetchFile(own, lang, id, fetcher) : null);
}
