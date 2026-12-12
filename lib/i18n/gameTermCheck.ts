/**
 * The glossary's checks, with no file access, so Admin's Languages editor can run them in the
 * browser as a person types: lib/i18n/gameTerms.ts reads the glossary and says what it is for.
 */
/** The languages whose client the stage reads (lib/i18n/officialRecordNames.ts has the same three). */
export const CLIENT_TERM_LANGUAGES = ['ja', 'ko', 'zh-CN'] as const;
export type ClientTermLanguage = typeof CLIENT_TERM_LANGUAGES[number];

/** These communities use the Global client, with a mix of client and local player terms. */
export const ENGLISH_CLIENT_LANGUAGES = ['de', 'es', 'fr', 'hi', 'id', 'it', 'ms', 'pt-BR', 'pt-PT', 'ru', 'th', 'vi'] as const;
export const isEnglishClientLanguage = (lang: string) => (ENGLISH_CLIENT_LANGUAGES as readonly string[]).includes(lang);
/** The term a player expects, plus accepted local inflections. Official clients take precedence. */
export const OPERATOR_TERMS: Readonly<Record<string, { skill: string[]; module: string[] }>> = {
  de: { skill: ['Skill'], module: ['Module'] },
  es: { skill: ['habilidad'], module: ['módulo'] },
  fr: { skill: ['compétence'], module: ['module'] },
  hi: { skill: ['स्किल'], module: ['मॉड्यूल'] },
  id: { skill: ['Skill'], module: ['Module'] },
  it: { skill: ['abilità'], module: ['modulo', 'moduli'] },
  ms: { skill: ['Skill'], module: ['Modul'] },
  'pt-BR': { skill: ['habilidade'], module: ['módulo'] },
  'pt-PT': { skill: ['habilidade'], module: ['módulo'] },
  ru: { skill: ['навык', 'умение'], module: ['модуль', 'модуля', 'модули', 'модулем', 'модуле'] },
  th: { skill: ['สกิล'], module: ['โมดูล'] },
  vi: { skill: ['kỹ năng'], module: ['Module'] },
  'zh-TW': { skill: ['技能'], module: ['模組'] },
};

/** Client-specific currency names, damage types, progression and stat abbreviations. */
const KEPT_IN_ENGLISH: ReadonlySet<string> = new Set([
  'headhunting-permit', 'lmd', 'module-data-block', 'originite-prime', 'orundum', 'recruitment-permit', 'sanity',
  'arts-damage', 'ba.dt.apoptosis', 'ba.dt.burning', 'ba.dt.element', 'ba.dt.erosion', 'ba.dt.neural',
  'elite-promotion', 'headhunting', 'potential', 'talent', 'trust', 'arts', 'originium',
  'atk', 'def', 'res', 'dp', 'sp', 'max-hp', 'block',
]);
const named = (en: string, match?: string): GameTerm => ({ en, kind: 'game', source: 'curated', caseSensitive: true, ...(match ? { match } : {}) });
/** A kept term whose game word is part of it: "Arts damage" keeps "Arts" and words the rest in
 *  the language's own way ("Arts-Schaden", "daño Arts"), as a reader says it. */
const KEPT_PART: Readonly<Record<string, string>> = { 'arts-damage': 'Arts' };
/** Words the glossary has no entry for that those readers keep too: the class and base room
 *  names and Mastery. Capitalised only, as the game writes them: "supporters" of the site are
 *  not Supporters, nor is a Patreon tier's "Cookie Supporter". */
export const ENGLISH_CLIENT_WORDS: Readonly<Record<string, GameTerm>> = {
  'class.vanguard': named('Vanguard'), 'class.guard': named('Guard'), 'class.defender': named('Defender'), 'class.sniper': named('Sniper'),
  'class.caster': named('Caster'), 'class.medic': named('Medic'), 'class.supporter': named('Supporter', '(?<![\\p{L}\\p{N}])(?<!Cookie )Supporters?(?![\\p{L}\\p{N}])'),
  'class.specialist': named('Specialist'),
  'room.control-center': named('Control Center'), 'room.dormitory': named('Dormitory', '(?<![\\p{L}\\p{N}])Dormitor(?:y|ies)(?![\\p{L}\\p{N}])'),
  'room.reception-room': named('Reception Room'), 'room.workshop': named('Workshop'), 'room.office': named('Office', '(?<![\\p{L}\\p{N}])(?<!Recruitment )Offices?(?![\\p{L}\\p{N}])'), 'room.training-room': named('Training Room'),
  'room.trading-post': named('Trading Post'), 'room.factory': named('Factory', '(?<![\\p{L}\\p{N}])Factor(?:y|ies)(?![\\p{L}\\p{N}])'), 'room.power-plant': named('Power Plant'),
  // Mastery has no everyday sense on the site: "masteries" in a sentence is the game's.
  mastery: { ...named('Mastery', '(?<![\\p{L}\\p{N}])Master(?:y|ies)(?![\\p{L}\\p{N}])'), caseSensitive: false },
};
/** The glossary with the words an English-client language keeps besides it. */
const forLanguage = (glossary: GameTerms, lang: string): GameTerms =>
  (isEnglishClientLanguage(lang) ? { ...glossary, terms: { ...glossary.terms, ...ENGLISH_CLIENT_WORDS } } : glossary);
/** Kept words the site's English also uses in their everyday sense ("autoplay is blocked", "a
 *  potential injury", the Patreon page's supporters): a draft is told about them, not stopped. */
export const KEPT_WHEN_MEANT: ReadonlySet<string> = new Set(['block', 'potential', 'class.supporter', 'skill']);
const keptInEnglish = (id: string) => KEPT_IN_ENGLISH.has(id) || Object.hasOwn(ENGLISH_CLIENT_WORDS, id);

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
  /** Matches only as written, capitalised: the class "Guard", not "on guard". */
  caseSensitive?: boolean;
}

export interface GameTerms { version: 1; terms: Record<string, GameTerm> }

export type TermScope = 'site' | 'game';
const SITE_KINDS: ReadonlySet<GameTerm['kind']> = new Set(['damage', 'stat', 'mechanic', 'game', 'setting', 'currency']);
const inScope = (term: GameTerm, scope: TermScope) => (scope === 'site' ? SITE_KINDS.has(term.kind) : term.kind !== 'recruitment-tag');



const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where English uses the term: its own pattern, else the word itself and its plural. An
 *  abbreviation (DP, ATK, LMD) matches in capitals only and takes no plural: "DPS" is not DP. */
export function termPattern(term: Pick<GameTerm, 'en' | 'match' | 'caseSensitive'>): RegExp {
  if (term.match) return new RegExp(term.match, term.caseSensitive ? 'gu' : 'giu');
  const abbreviation = term.en === term.en.toUpperCase();
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(term.en)}${abbreviation ? '' : '(?:s|es)?'}(?![\\p{L}\\p{N}])`, abbreviation || term.caseSensitive ? 'gu' : 'giu');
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
  if (Object.hasOwn(decided, id) && decided[id].trim()) return [decided[id].trim()];
  if ((id === 'skill' || id === 'module') && Object.hasOwn(OPERATOR_TERMS, lang)) return OPERATOR_TERMS[lang][id];
  return isEnglishClientLanguage(lang) && keptInEnglish(id) ? [KEPT_PART[id] ?? term.en] : [];
}

/** Whether a translation writes the form: a word kept in English is found as English finds it
 *  ("E2" is Elite 2, "Factories" a Factory); any other form by its letters. */
const writes = (translation: string, term: GameTerm, form: string) => {
  if (form !== term.en) return withoutPlaceholders(translation).toLowerCase().includes(form.toLowerCase());
  const pattern = patternOf(term);
  return new RegExp(pattern.source, pattern.flags.replace('g', '')).test(withoutPlaceholders(translation));
};

export interface TermProblem { id: string; en: string; expected: string[] }

/**
 * The terms a translation leaves out: each term the English uses whose word for `lang` the
 * translation does not contain. A term with no word yet for the language (no client, nobody
 * decided) is not reported here; `undecidedTerms` lists those.
 */
export function termProblems(english: string, translation: string, lang: string, glossary: GameTerms, scope: TermScope, decided: Readonly<Record<string, string>>): TermProblem[] {
  const problems: TermProblem[] = [];
  const terms = forLanguage(glossary, lang);
  for (const id of termsUsed(english, terms, scope)) {
    const term = terms.terms[id];
    const expected = termForms(term, lang, decided, id);
    if (expected.length && !expected.some(form => writes(translation, term, form))) problems.push({ id, en: term.en, expected });
  }
  return problems;
}

/** The terms an English text uses that have no word yet for `lang`: a person decides each once. */
export function undecidedTerms(english: string, lang: string, glossary: GameTerms, scope: TermScope, decided: Readonly<Record<string, string>>): string[] {
  const terms = forLanguage(glossary, lang);
  return termsUsed(english, terms, scope).filter(id => !termForms(terms.terms[id], lang, decided, id).length);
}

/**
 * The glossary as one language's editor needs it: the site-text terms with a word for `lang`
 * (its client's, with the alternatives), and nothing else. Admin's Languages view is sent this,
 * about forty terms, and checks each translation against it as a person types.
 */
export function languageGlossary(glossary: GameTerms, lang: string): GameTerms {
  const terms: Record<string, GameTerm> = {};
  for (const [id, term] of Object.entries(forLanguage(glossary, lang).terms)) {
    if (!inScope(term, 'site') || !termForms(term, lang, {}, id).length) continue;
    const { en, kind, source, match, caseSensitive } = term;
    const client = (CLIENT_TERM_LANGUAGES as readonly string[]).includes(lang) ? lang as ClientTermLanguage : null;
    terms[id] = { en, kind, source, ...(match ? { match } : {}), ...(caseSensitive ? { caseSensitive } : {}), ...(client ? { [client]: term[client], ...(term.also?.[client] ? { also: { [client]: term.also[client] } } : {}) } : {}) };
  }
  return { version: 1, terms };
}
