/**
 * The glossary a translation keeps to: the game's own words for its terms, from arkpedia-data's
 * `game-terms` stage (data/game-terms.json). Japanese, Korean and Simplified Chinese take their
 * client's word ("Arts damage" is 術ダメージ, 마법 대미지, 法术伤害: magic, never "art"); a
 * language with no client takes the word a person decided for it, once per term.
 *
 * A translation that leaves a term's word out is reported, not refused: German and Russian
 * inflect, and a sentence can say a term another way. The report is what a person, or the
 * next AI pass, fixes.
 *
 * Which terms a text is held to depends on what the text is (`TermScope`), and every caller
 * says which:
 *   - `site`: the site's own text (menus, labels, explanations). Only the curated terms: a
 *     status name such as "Slow", "Shield" or "Move" is an ordinary word on a button, and a
 *     recruitment tag ("Guard" is 前衛タイプ on the Recruitment screen) is not how the class
 *     reads in a sentence.
 *   - `game`: the game's own text (a skill, a talent). Status and damage terms too, which the
 *     game itself links there.
 */
import fs from 'node:fs';
import path from 'node:path';

export const GAME_TERMS_FILE = 'data/game-terms.json';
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

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The glossary in the data, or null where the data has none yet (a pin from before the stage).
 *  Server and scripts only. A file of another shape throws. */
export function readGameTerms(root: string = process.cwd()): GameTerms | null {
  const at = path.join(root, GAME_TERMS_FILE);
  if (!fs.existsSync(at)) return null;
  const data = JSON.parse(fs.readFileSync(at, 'utf8')) as unknown;
  if (!plain(data) || data.version !== 1 || !plain(data.terms)) throw new Error(`${GAME_TERMS_FILE} is not {"version":1,"terms":{...}}`);
  for (const [id, term] of Object.entries(data.terms)) {
    if (!plain(term) || typeof term.en !== 'string' || typeof term.kind !== 'string') throw new Error(`${GAME_TERMS_FILE}: ${id} has no English or kind`);
  }
  return data as unknown as GameTerms;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where English uses the term: its own pattern, else the word itself and its plural. An
 *  abbreviation (DP, ATK, LMD) matches in capitals only and takes no plural: "DPS" is not DP. */
export function termPattern(term: Pick<GameTerm, 'en' | 'match'>): RegExp {
  if (term.match) return new RegExp(term.match, 'giu');
  const abbreviation = term.en === term.en.toUpperCase();
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(term.en)}${abbreviation ? '' : '(?:s|es)?'}(?![\\p{L}\\p{N}])`, abbreviation ? 'gu' : 'giu');
}
/* A placeholder ({operator}) is filled in later and is not the word. */
const withoutPlaceholders = (text: string) => text.replace(/\{[^}]*\}/g, ' ');

/** The terms an English text uses, by id. A term found only inside a longer one is not used:
 *  "Arts damage" is not also "Arts", "Headhunting Permit" not also "Headhunting". */
export function termsUsed(english: string, glossary: GameTerms, scope: TermScope): string[] {
  const spans: { id: string; from: number; to: number }[] = [];
  const text = withoutPlaceholders(english);
  for (const [id, term] of Object.entries(glossary.terms)) {
    if (!inScope(term, scope)) continue;
    for (const found of text.matchAll(termPattern(term))) spans.push({ id, from: found.index!, to: found.index! + found[0].length });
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
