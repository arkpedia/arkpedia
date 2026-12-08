import { guideTextKey, missingOperators, translationProblem, validGuideTextKey, type NamedOperator } from './guideText';
import { officialNameLanguage, type OfficialNamesSource } from './officialRecordNames';

/** A language's official operator name from the import stage's file (data/official-names.json). */
export const sourceOfficialName = (source: OfficialNamesSource | null, lang: string) => {
  const client = officialNameLanguage(lang);
  return (english: string) => (client ? source?.operators?.[english]?.[client] : undefined);
};

/** Drafts or sources: lines by operator game id, then by line key. */
export type GuideDraftFile = Record<string, Record<string, string>>;

/** Operator names that guide prose also uses as plain English ("May be used with…"). */
const ENGLISH_WORDS = new Set(['May']);

/**
 * The site's operators with the names a translation into `lang` may use for each: the client's
 * official name and the English. A base's names include its alters' ("Silence" in Silence the
 * Paradigmatic's guide means her), never the other way round.
 */
export function guideRoster(siteNames: readonly string[], officialName: (english: string) => string | null | undefined): NamedOperator[] {
  const own = (english: string) => {
    const name = officialName(english);
    return name && name !== english ? [name, english] : [english];
  };
  return siteNames.filter(english => !ENGLISH_WORDS.has(english)).map(english => ({
    english,
    names: [...new Set([...own(english), ...siteNames.filter(other => other.startsWith(`${english} `)).flatMap(own)])],
  }));
}

/** Every way a language's drafts do not fit the English they translate. `roster` null skips the
 *  names check (data without the client's names, where an official name cannot be told apart). */
export function guideDraftProblems(sources: GuideDraftFile, drafts: GuideDraftFile, roster: readonly NamedOperator[] | null): { id: string; key: string; problem: string }[] {
  const problems: { id: string; key: string; problem: string }[] = [];
  for (const [id, lines] of Object.entries(drafts)) {
    for (const [key, value] of Object.entries(lines)) {
      const english = sources[id]?.[key];
      const problem = typeof value !== 'string' ? 'The draft is not text.'
        : !validGuideTextKey(key) || english === undefined ? 'No such English line (re-export the sources?).'
          : guideTextKey(key.split(':')[0], english) !== key ? 'The key is not the English line\'s.'
            : translationProblem(english, value)
              ?? (roster && missingOperators(english, value, roster).length ? `Names none of ${missingOperators(english, value, roster).join(', ')} by an accepted name.` : null);
      if (problem) problems.push({ id, key, problem });
    }
  }
  return problems;
}

/** What a stored line says of itself, for the overview. */
export interface GuideStoredLine { document: string; key: string; origin: 'ai' | 'manual'; reviewed: boolean }

/** One guide's state in one language: its lines in force, and how many are translated, still
 *  an AI draft nobody changed, and marked reviewed. */
export interface GuideTranslationState { lines: number; translated: number; ai: number; reviewed: number }

/** The skills' explanations edited in Admin, by operator id and field: the English each shows. */
export type EditedExplanations = ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;

/**
 * Each guide's line keys in force: the record's English (sources), except a skill edited in
 * Admin, whose lines are the English its edit shows. `known` gives the lines of a guide read
 * whole (Admin Preview's open guides), which then win.
 */
export function guideKeysInForce(sources: GuideDraftFile, edited: EditedExplanations, known: ReadonlyMap<string, readonly string[]> = new Map()): Map<string, Set<string>> {
  const keys = new Map<string, Set<string>>();
  for (const id of new Set([...Object.keys(sources), ...edited.keys()])) {
    const fields = edited.get(id);
    const own = new Set(Object.keys(sources[id] ?? {}).filter(key => !fields?.has(key.split(':')[0])));
    for (const [field, englishes] of fields ?? []) for (const english of englishes) own.add(guideTextKey(field, english));
    if (own.size) keys.set(id, own);
  }
  for (const [id, lines] of known) {
    if (lines.length) keys.set(id, new Set(lines)); else keys.delete(id);
  }
  return keys;
}

/** Every guide's state in one language, from its keys in force and what is stored. A line
 *  stored for English the guide no longer shows counts for nothing. */
export function guideTranslationStates(keys: ReadonlyMap<string, ReadonlySet<string>>, rows: readonly GuideStoredLine[]): Map<string, GuideTranslationState> {
  const stored = new Map(rows.map(row => [`${row.document}\n${row.key}`, row]));
  const states = new Map<string, GuideTranslationState>();
  for (const [id, lines] of keys) {
    const state: GuideTranslationState = { lines: lines.size, translated: 0, ai: 0, reviewed: 0 };
    for (const key of lines) {
      const row = stored.get(`guide:${id}\n${key}`);
      if (!row) continue;
      state.translated += 1;
      if (row.origin === 'ai' && !row.reviewed) state.ai += 1;
      if (row.reviewed) state.reviewed += 1;
    }
    states.set(id, state);
  }
  return states;
}

/** One row of Admin's overview of a language's guides. */
export interface GuideOverviewRow extends GuideTranslationState { name: string }
export interface GuideOverview { available: boolean; language: string; operators: GuideOverviewRow[] }
