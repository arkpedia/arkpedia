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
