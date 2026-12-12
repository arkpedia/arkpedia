/**
 * The glossary's checks, with no file access, so Admin's Languages editor can run them in the
 * browser as a person types: lib/i18n/gameTerms.ts reads the glossary and says what it is for.
 */
/** The languages whose client the stage reads (lib/i18n/officialRecordNames.ts has the same three). */
export const CLIENT_TERM_LANGUAGES = ['ja', 'ko', 'zh-CN'] as const;
export type ClientTermLanguage = typeof CLIENT_TERM_LANGUAGES[number];

export interface GameTerm {
  en: string;
  kind: 'damage' | 'stat' | 'mechanic' | 'game' | 'setting' | 'currency' | 'status' | 'recruitment-tag';
  source: 'curated' | 'item' | 'term-table' | 'recruitment-tags';
  /** What the term means, for whoever translates it into a language with no client. */
  note?: string;
  /** Where English uses it, for a word with two senses ("Elite 2" against "Elite enemies"). */
  match?: string;
  ja?: string; ko?: string; 'zh-CN'?: string;
  /** Words the client also writes for it in context (JP 味方, "ally", for "allied operators"). */
  also?: Partial<Record<ClientTermLanguage, string[]>>;
}

export interface GameTerms { version: 1; terms: Record<string, GameTerm> }

export type TermScope = 'site' | 'game';
const SITE_KINDS: ReadonlySet<GameTerm['kind']> = new Set(['damage', 'stat', 'mechanic', 'game', 'setting', 'currency']);
const inScope = (term: GameTerm, scope: TermScope) => (scope === 'site' ? SITE_KINDS.has(term.kind) : term.kind !== 'recruitment-tag');



const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where English uses the term: its own pattern, else the word itself and its plural. An
 *  abbreviation (DP, ATK, LMD) matches in capitals only and takes no plural: "DPS" is not DP. */
export function termPattern(term: Pick<GameTerm, 'en' | 'match'>): RegExp {
  if (term.match) return new RegExp(term.match, 'giu');
  const abbreviation = term.en === term.en.toUpperCase();
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(term.en)}${abbreviation ? '' : '(?:s|es)?'}(?![\\p{L}\\p{N}])`, abbreviation ? 'gu' : 'giu');
}
/* Built once per term: the editor checks every row of a language (over 9,000) on open.
   matchAll copies the pattern, so sharing it is safe. */
const patterns = new WeakMap<object, RegExp>();
const patternOf = (term: GameTerm) => { let found = patterns.get(term); if (!found) patterns.set(term, found = termPattern(term)); return found; };
/* A placeholder ({operator}) is filled in later and is not the word. */
const withoutPlaceholders = (text: string) => text.replace(/\{[^}]*\}/g, ' ');

/** The terms an English text uses, by id. A term found only inside a longer one is not used:
 *  "Arts damage" is not also "Arts", "Headhunting Permit" not also "Headhunting". */
export function termsUsed(english: string, glossary: GameTerms, scope: TermScope): string[] {
  const spans: { id: string; from: number; to: number }[] = [];
  const text = withoutPlaceholders(english);
  for (const [id, term] of Object.entries(glossary.terms)) {
    if (!inScope(term, scope)) continue;
    for (const found of text.matchAll(patternOf(term))) spans.push({ id, from: found.index!, to: found.index! + found[0].length });
  }
  const inside = (span: typeof spans[number]) => spans.some(other => other !== span && other.to - other.from > span.to - span.from && other.from <= span.from && span.to <= other.to);
  return [...new Set(spans.filter(span => !inside(span)).map(span => span.id))].sort();
}

/** The words a translation into `lang` must use for a term: the client's (and its
 *  alternatives), else the one a person decided, else none yet. */
export function termForms(term: GameTerm, lang: string, decided: Readonly<Record<string, string>>, id: string): string[] {
  if ((CLIENT_TERM_LANGUAGES as readonly string[]).includes(lang)) {
    const client = lang as ClientTermLanguage;
    const form = term[client];
    if (form) return [form, ...(term.also?.[client] ?? [])];
  }
  return Object.hasOwn(decided, id) && decided[id].trim() ? [decided[id].trim()] : [];
}

export interface TermProblem { id: string; en: string; expected: string[] }

/**
 * The terms a translation leaves out: each term the English uses whose word for `lang` the
 * translation does not contain. A term with no word yet for the language (no client, nobody
 * decided) is not reported here; `undecidedTerms` lists those.
 */
export function termProblems(english: string, translation: string, lang: string, glossary: GameTerms, scope: TermScope, decided: Readonly<Record<string, string>>): TermProblem[] {
  const problems: TermProblem[] = [];
  for (const id of termsUsed(english, glossary, scope)) {
    const term = glossary.terms[id];
    const expected = termForms(term, lang, decided, id);
    if (expected.length && !expected.some(form => translation.includes(form))) problems.push({ id, en: term.en, expected });
  }
  return problems;
}

/** The terms an English text uses that have no word yet for `lang`: a person decides each once. */
export function undecidedTerms(english: string, lang: string, glossary: GameTerms, scope: TermScope, decided: Readonly<Record<string, string>>): string[] {
  return termsUsed(english, glossary, scope).filter(id => !termForms(glossary.terms[id], lang, decided, id).length);
}

/**
 * The glossary as one language's editor needs it: the site-text terms with a word for `lang`
 * (its client's, with the alternatives), and nothing else. Admin's Languages view is sent this,
 * about forty terms, and checks each translation against it as a person types.
 */
export function languageGlossary(glossary: GameTerms, lang: string): GameTerms {
  const terms: Record<string, GameTerm> = {};
  for (const [id, term] of Object.entries(glossary.terms)) {
    if (!inScope(term, 'site') || !termForms(term, lang, {}, id).length) continue;
    const { en, kind, source, match } = term;
    const client = (CLIENT_TERM_LANGUAGES as readonly string[]).includes(lang) ? lang as ClientTermLanguage : null;
    terms[id] = { en, kind, source, ...(match ? { match } : {}), ...(client ? { [client]: term[client], ...(term.also?.[client] ? { also: { [client]: term.also[client] } } : {}) } : {}) };
  }
  return { version: 1, terms };
}
