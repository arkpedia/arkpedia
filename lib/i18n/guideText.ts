/**
 * Written guides in a reader's language: the mastery explanations on the operator page.
 *
 * The English comes from the operator record and Admin's guide edits (lib/dashboard/operatorGuide.ts),
 * so it changes without a deploy. A translation is therefore filed under the English it was
 * made from: its key is the skill's field and a hash of that English (`s1:k3j9x`), and the row
 * keeps the English itself. A reader's page shows a translation only where the key made from
 * the English on screen finds one, so an edited English line prints in English until someone
 * translates it again; reordering a skill's entries loses nothing.
 *
 * Storage: content_translations (migration 0044), one document per operator, `guide:<game id>`.
 * AI drafts ship in lib/i18n/guide-drafts/<lang>.json, each under the key of the English it
 * translates (guide-drafts/sources.json), and Admin's Fill lays them where nothing is stored.
 */
import { sourceHash } from './siteText';

export const GUIDE_FIELD = /^s[1-9]$/;
/** A guide document's id: the operator's game id, which is also what guide edits are filed under. */
export const guideDocument = (internalName: string) => `guide:${internalName}`;
export const GUIDE_DOCUMENT = /^guide:[a-z0-9_]{1,80}$/i;
export const guideTextKey = (field: string, english: string) => `${field}:${sourceHash(english.trim())}`;
const KEY = /^s[1-9]:[a-z0-9]{1,16}$/;
export const validGuideTextKey = (key: string) => KEY.test(key);

/** The English a guide shows, one line per skill entry with an explanation: what is translated. */
export interface GuideLine { field: string; key: string; english: string }

export function guideLines(skills: readonly { recommendation?: readonly { explanation: string | null }[] | null }[]): GuideLine[] {
  const lines: GuideLine[] = [];
  skills.forEach((skill, index) => {
    const field = `s${index + 1}`;
    for (const entry of skill.recommendation ?? []) {
      const english = entry.explanation?.trim();
      if (english && !lines.some(line => line.field === field && line.english === english)) lines.push({ field, key: guideTextKey(field, english), english });
    }
  });
  return lines;
}

/** A stored translation of one line. */
export interface ContentTranslation {
  key: string;
  source: string;
  value: string;
  origin: 'ai' | 'manual';
  reviewed: boolean;
  editor?: string | null;
  updatedAt?: string;
}

/** One line in Admin's guide translation view: the English in force and what is stored for it. */
export interface GuideTranslationLine extends GuideLine { title: string; translation: ContentTranslation | null }

export interface GuideTranslationDocument {
  /** False before migration 0044: nothing else is answered. */
  available: boolean;
  language: string;
  name: string;
  id: string;
  lines: GuideTranslationLine[];
  /** Stored for English the guide no longer shows: the old English and its translation. */
  earlier: ContentTranslation[];
  /** Shipped AI drafts that Fill would lay: lines with nothing stored that a draft translates. */
  drafts: number;
}

/** The lines of a guide's fields as Admin's editor has them (s1, s2 … with their English in force). */
export function guideTranslationLines(fields: readonly { key: string; title: string; value: { kind: string; entries?: readonly { explanation: string | null }[] } }[],
  rows: readonly ContentTranslation[]): GuideTranslationLine[] {
  const skills: { recommendation: readonly { explanation: string | null }[] }[] = [];
  const titles = new Map<string, string>();
  for (const field of fields) {
    if (!GUIDE_FIELD.test(field.key) || field.value.kind !== 'mastery') continue;
    skills[Number(field.key.slice(1)) - 1] = { recommendation: field.value.entries ?? [] };
    titles.set(field.key, field.title);
  }
  const stored = new Map(rows.map(row => [row.key, row]));
  return guideLines(Array.from(skills, skill => skill ?? { recommendation: [] }))
    .map(line => ({ ...line, title: titles.get(line.field) ?? line.field, translation: stored.get(line.key) ?? null }));
}

export const MAX_TRANSLATION = 5000;

/** Numbers the English states (40%, S3, 2.5) that a translation must keep. */
export function englishNumbers(english: string): string[] {
  return [...english.matchAll(/\d+(?:\.\d+)?/g)].map(match => match[0]);
}

/** Why a translation does not fit its English, or null. A translation must keep every number. */
export function translationProblem(english: string, value: string): string | null {
  if (!value.trim()) return 'The translation is empty.';
  if (value.length > MAX_TRANSLATION) return `The translation is longer than ${MAX_TRANSLATION} characters.`;
  const have = englishNumbers(toAsciiDigits(value));
  const left = [...have];
  for (const number of englishNumbers(english)) {
    const at = left.indexOf(number);
    if (at < 0) return `The translation leaves out ${number}, which the English states.`;
    left.splice(at, 1);
  }
  return null;
}

/** Full-width digits (４０％) read as the numbers they are. */
const toAsciiDigits = (text: string) => text.replace(/[０-９．]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0));

/** An operator the English names, with the names a translation may use for it. */
export interface NamedOperator { english: string; names: readonly string[] }

/**
 * The operators a line names, longest name first, so an alter (Lappland the Decadenza) is never
 * also read as its base (Lappland). `names` gives each operator's accepted names in the
 * translation's language: the client's official name where it has one, and the English.
 */
export function namedOperators(english: string, roster: readonly NamedOperator[]): NamedOperator[] {
  let rest = english;
  const found: NamedOperator[] = [];
  for (const operator of [...roster].sort((a, b) => b.english.length - a.english.length)) {
    // An apostrophe is part of a name (Kal'tsit), so "W" is never read inside "W'isadel"; a
    // possessive ("Horn's") still names the operator.
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}'’])${operator.english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|['’](?!s(?![\\p{L}\\p{N}])))`, 'gu');
    if (pattern.test(rest)) {
      found.push(operator);
      rest = rest.replace(pattern, ' ');
    }
  }
  return found;
}

/** The operators the English names that the translation names by none of their names. */
export function missingOperators(english: string, value: string, roster: readonly NamedOperator[]): string[] {
  return namedOperators(english, roster).filter(operator => !operator.names.some(name => value.includes(name))).map(operator => operator.english);
}
