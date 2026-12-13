import { translationProblem } from '../../lib/i18n/siteText';
import { CLIENT_TERM_LANGUAGES, isEnglishClientLanguage, KEPT_WHEN_MEANT, OPERATOR_TERMS, termProblems, type GameTerms } from '../../lib/i18n/gameTerms';

/*
 * What a translated interface message must keep from its English, beyond what Admin asks of a
 * person's edit (translationProblem: the same placeholders, braces that close). These are the
 * checks every shipped AI translation passes, so a translator working on one language at a time
 * gets the same answer as test-site-languages:
 *
 * - every number the English writes is still there (more are fine: "ten" may become 10), apart
 *   from codes such as E2, M3 and T1, which a language may spell its own way;
 * - rarity is written 6★, number first, in every language (the owner's rule, 2026-12-09);
 * - where a comma or a dot is the decimal mark, thousands are grouped with a space, never
 *   "3,800" or "3.800", which read as decimals there.
 */

/** Rarity written any way but 6★: spelled out, turned around (★6), or in a language's own word for stars. */
export const RARITY_IN_ENGLISH = /\b(?:one|two|three|four|five|six)[- ]?(?:star(?!t)|★)|\b[1-6][- ]stars?\b|★[1-6]/i;
export const RARITY_IN_TRANSLATION = new RegExp([
  '★[1-6]', '[1-6]\\s?성', '[一二三四五六]つ星', '[一二三四五六1-6]\\s?星(?!期)', '\\b[1-6]\\s?étoiles?\\b', '\\b(?:six|cinq|quatre|trois|deux)\\s+étoiles\\b',
  'звёздочн', '[1-6]-звёзд', '\\b[1-6]\\s?(?:sterne?|estrellas?|estrelas?|stelle|sao|bintang)\\b', '\\bbintang\\s?[1-6]\\b', '[1-6]\\s?ดาว', '[1-6]\\s?स्टार',
  '(?:sechs|fünf|vier|seis|cinco|sei|cinque)[- ]?(?:sterne?|estrellas?|estrelas?|stelle)',
].join('|'), 'i');

/** Languages whose decimal mark is a comma (or, for these, where a dot groups nothing a reader expects). */
export const SPACE_GROUPED = new Set(['fr', 'ru', 'de', 'es', 'pt-BR', 'pt-PT', 'it', 'id', 'vi']);

const withoutPlaceholders = (text: string) => text.replace(/\{[^{}]*\}/g, ' ');
const ungrouped = (text: string) => text.replace(/(\d)[,\u00a0\u202f ](?=\d{3}\b)/g, '$1');
/** A decimal comma (62,5 in German, French, Spanish…) is the English's 62.5; a comma before three
 *  digits groups thousands and is taken out first (ungrouped). */
const pointed = (text: string) => text.replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
const numbers = (text: string): string[] => pointed(ungrouped(withoutPlaceholders(text))).match(/\d+(?:\.\d+)?/g) ?? [];
/** E2, M3, T1 in the English are codes a language may spell its own way (精英二, 专三, Stufe 1 as
 *  S1), not numbers it must keep. A code in the translation still counts ("Elite 2" as E2). */
const codesAside = (english: string) => english.replace(/\b[A-Z]\d\b/g, ' ');

/* "100 million" is 1億 in Japanese, 1억 in Korean and 1亿 in Chinese: a number with a scale word
   or unit also counts by its value, so either form of it keeps the English's number. */
const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, '万': 1e4, '만': 1e4, '百万': 1e6, '千万': 1e7, '億': 1e8, '亿': 1e8, '억': 1e8 };
const SCALED = /(\d+(?:\.\d+)?)\s*(thousand|million|billion|百万|千万|万|만|億|亿|억)/gi;
const values = (text: string): Map<string, string> => {
  const found = new Map<string, string>();
  for (const [, number, unit] of ungrouped(withoutPlaceholders(text)).matchAll(SCALED)) found.set(number, String(Math.round(Number(number) * SCALES[unit.toLowerCase()])));
  return found;
};

/** The numbers the English writes that the translation leaves out. */
export function missingNumbers(english: string, translation: string): string[] {
  // The English layout calls the robot Gallus2. Count the client's superscript
  // only for that exact name, once per matching occurrence in the source.
  let gallus = english.match(/\bGallus2\b/g)?.length ?? 0;
  const left = numbers(gallus ? translation.replace(/\bGALLUS²(?![\p{Script=Latin}\p{N}_])/gu, name => gallus-- > 0 ? 'Gallus2' : name) : translation);
  const scaled = [...values(translation).values()];
  const englishValues = values(codesAside(english));
  return numbers(codesAside(english)).filter(number => {
    const at = left.indexOf(number);
    if (at >= 0) { left.splice(at, 1); return false; }
    const value = englishValues.get(number);
    const same = value ? scaled.indexOf(value) : -1;
    if (same < 0) return true;
    scaled.splice(same, 1);
    return false;
  });
}

/** What is wrong with one translated message, or null. */
export function draftProblem(lang: string, english: string, translation: string | undefined): string | null {
  if (typeof translation !== 'string' || !translation.trim()) return 'No translation.';
  const placeholders = translationProblem(english, translation);
  if (placeholders) return placeholders;
  const lost = missingNumbers(english, translation);
  if (lost.length) return `Leaves out ${lost.join(', ')}.`;
  if (RARITY_IN_TRANSLATION.test(translation)) return 'Write rarity as 6★.';
  if (SPACE_GROUPED.has(lang) && /\d[,.]\d{3}\b/.test(withoutPlaceholders(translation))) return 'Group thousands with a no-break space, not a comma or dot.';
  return null;
}

/**
 * The game terms a Japanese, Korean or Simplified Chinese translation writes without its
 * client's word (the glossary, lib/i18n/gameTerms.ts, as site text): "Outfit" is コーデ in the
 * game, never スキン. A note, not a problem: a sentence may leave the word out ("Pull one
 * operator" is 1回スカウト), and a short label may use the community's form (E2 as 精二). Whoever
 * translates reads each note and changes the word where the translation names the term another
 * way. Every caller passes the glossary, or null where the data has none yet.
 */
export function draftTermNotes(lang: string, english: string, translation: string, glossary: GameTerms | null): string[] {
  if (glossary && Object.hasOwn(OPERATOR_TERMS, lang)) {
    return termProblems(english, translation, lang, glossary, 'site', {}).filter(term => KEPT_WHEN_MEANT.has(term.id))
      .map(term => Object.hasOwn(OPERATOR_TERMS[lang], term.id) ? `Use "${term.expected[0]}" for an operator’s ${term.en}.`
        : `"${term.en}" stays in English where it means the game's ${term.en}; translate it where it does not.`);
  }
  if (!glossary || !(CLIENT_TERM_LANGUAGES as readonly string[]).includes(lang)) return [];
  return termProblems(english, translation, lang, glossary, 'site', {})
    .map(term => `"${term.en}" is ${term.expected.map(form => `"${form}"`).join(' or ')} in the game.`);
}

/** Labels that are a game word alone: an enemy status names itself in the game's English. */
const KEPT_LABELS = /^enemies:statusName\./;

/**
 * For a language whose readers play the Global client in English (ENGLISH_CLIENT_LANGUAGES), the
 * game's words a draft does not keep in English: the class and base room names, Sanity, Orundum,
 * Elite, the damage types and the rest (lib/i18n/gameTermCheck.ts), and the
 * status labels whole. A problem, not a note: the English word is the one the reader meets in the
 * game, so a draft that translates it sends them looking for a word the game never prints.
 */
export function draftKeptTermProblem(lang: string, key: string, english: string, translation: string, glossary: GameTerms | null): string | null {
  if (!Object.hasOwn(OPERATOR_TERMS, lang)) return null;
  if (isEnglishClientLanguage(lang) && KEPT_LABELS.test(key)) return translation === english ? null : `Keep the game's word: "${english}".`;
  if (!glossary) return null;
  const scope = key.startsWith('record-') ? 'game' : 'site';
  const lost = termProblems(english, translation, lang, glossary, scope, {}).filter(term => !KEPT_WHEN_MEANT.has(term.id));
  const local = lost.find(term => Object.hasOwn(OPERATOR_TERMS[lang], term.id));
  if (local) return `Use "${local.expected[0]}" for ${local.en}.`;
  return lost.length ? `Keep the game's English: ${lost.map(term => `"${term.en}"`).join(', ')}.` : null;
}
