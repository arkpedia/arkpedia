/*
 * The site's text layer: reader-facing text as named messages, so a language can replace it.
 *
 * A feature keeps its English in one catalogue (`defineText`). A component reads a message
 * through `useSiteText` (lib/i18n/useSiteText.tsx), which answers with the reader's language
 * where a translation exists and with the English here otherwise. English is the source every
 * translation is compared against: a translation records the hash of the English it was made
 * from, so one whose English has since changed is never shown as current.
 *
 * A message is a plain string. `{name}` is replaced by a value, and
 * `{count, plural, one {# tile} other {# tiles}}` picks a form by the language's own plural
 * rule, `#` standing for the number. No functions: text in that shape can be stored, compared
 * and edited in Admin.
 *
 * Admin itself stays English and keeps its text out of these catalogues.
 */

export type TextParams = Record<string, string | number>;
export type Messages = Record<string, string>;

export interface TextCatalogue<M extends Messages = Messages> {
  /** The key's prefix, and how Admin groups the messages: `chrome`, `nav`. */
  feature: string;
  /** What an editor calls this group. */
  title: string;
  messages: M;
}

export const SOURCE_LANGUAGE = 'en';

export function defineText<M extends Messages>(feature: string, title: string, messages: M): TextCatalogue<M> {
  if (!/^[a-z][a-z0-9-]*$/.test(feature)) throw new Error(`A text catalogue's feature is lower-case letters, digits and hyphens: ${feature}`);
  for (const [key, message] of Object.entries(messages)) {
    if (!key || /\s/.test(key)) throw new Error(`${feature}: a message key holds no space: "${key}"`);
    parseMessage(message);
  }
  return { feature, title, messages };
}

/**
 * One feature's catalogue from a part kept in a file of its own and the rest. A component every
 * page loads (the nav, the music player, a consent prompt) imports only its part, so the shared
 * bundle does not carry the feature's whole page text; the feature's pages, Admin and
 * lib/i18n/catalogues.ts use the joined catalogue. Keys stay `feature:key` either way, so
 * translations made before the split still match. scripts/tests/test-site-text.ts holds the
 * shared bundle's catalogues to a budget.
 */
export function joinText<A extends Messages, B extends Messages>(part: TextCatalogue<A>, rest: TextCatalogue<B>): TextCatalogue<A & B> {
  if (part.feature !== rest.feature) throw new Error(`joinText joins one feature's parts: ${part.feature} and ${rest.feature}`);
  const both = Object.keys(part.messages).filter(key => Object.hasOwn(rest.messages, key));
  if (both.length) throw new Error(`${rest.feature}: a key is in one part only: ${both.join(', ')}`);
  return { feature: rest.feature, title: rest.title, messages: { ...part.messages, ...rest.messages } };
}

/** A message's address across the whole site: `chrome:settings.title`. */
export const textKey = (feature: string, key: string) => `${feature}:${key}`;

type Part = string | { name: string; forms?: Record<string, Part[]> };
const parsed = new Map<string, Part[]>();
const PLURAL_FORMS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** Reads a message into its parts. Throws on text that is not a message: an unclosed brace, a
 *  plural with no `other` form. */
export function parseMessage(message: string): Part[] {
  const known = parsed.get(message);
  if (known) return known;
  let at = 0;
  const fail = (why: string): never => { throw new Error(`Not a message (${why}): ${message}`); };
  const parts = (nested: boolean): Part[] => {
    const out: Part[] = [];
    let text = '';
    while (at < message.length) {
      const char = message[at];
      if (char === '}') {
        if (!nested) fail('a closing brace with no opening one');
        break;
      }
      if (char !== '{') { text += char; at++; continue; }
      if (text) { out.push(text); text = ''; }
      at++;
      const end = message.slice(at).search(/[,}]/);
      if (end < 0) fail('an unclosed brace');
      const name = message.slice(at, at + end).trim();
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) fail(`"${name}" is not a placeholder name`);
      at += end;
      if (message[at] === '}') { at++; out.push({ name }); continue; }
      const kind = /^,\s*plural\s*,/.exec(message.slice(at));
      if (!kind) fail('only "plural" may follow a placeholder name');
      at += kind![0].length;
      const forms: Record<string, Part[]> = {};
      for (;;) {
        const form = /^\s*([a-z]+)\s*\{/.exec(message.slice(at));
        if (!form) break;
        if (!PLURAL_FORMS.has(form[1])) fail(`"${form[1]}" is not a plural form`);
        at += form[0].length;
        forms[form[1]] = parts(true);
        if (message[at] !== '}') fail('an unclosed plural form');
        at++;
      }
      if (!forms.other) fail('a plural needs an "other" form');
      if (!/^\s*\}/.test(message.slice(at))) fail('an unclosed plural');
      at += message.slice(at).indexOf('}') + 1;
      out.push({ name, forms });
    }
    if (text) out.push(text);
    return out;
  };
  const result = parts(false);
  parsed.set(message, result);
  return result;
}

/** The values a message asks for: `["count:plural", "server"]`, sorted. A translation must
 *  ask for exactly what its English asks for. */
export function messagePlaceholders(message: string): string[] {
  const names = new Set<string>();
  const walk = (parts: Part[]) => {
    for (const part of parts) {
      if (typeof part === 'string') continue;
      names.add(part.forms ? `${part.name}:plural` : part.name);
      if (part.forms) Object.values(part.forms).forEach(walk);
    }
  };
  walk(parseMessage(message));
  return [...names].sort();
}

/** Why a translation cannot stand for its English, or null when it can. */
export function translationProblem(english: string, translation: string): string | null {
  let asked: string[];
  try { asked = messagePlaceholders(translation); } catch { return 'The braces do not close, or a plural has no "other" form.'; }
  const wanted = messagePlaceholders(english);
  const missing = wanted.filter(name => !asked.includes(name));
  const extra = asked.filter(name => !wanted.includes(name));
  if (!missing.length && !extra.length) return null;
  const say = (names: string[]) => names.map(name => `{${name.replace(':plural', '')}}`).join(', ');
  return [missing.length ? `Missing ${say(missing)}.` : '', extra.length ? `${say(extra)} is not in the English.` : ''].filter(Boolean).join(' ');
}

const pluralRules = new Map<string, Intl.PluralRules>();
function pluralForm(lang: string, count: number): string {
  let rules = pluralRules.get(lang);
  if (!rules) {
    try { rules = new Intl.PluralRules(lang); } catch { rules = new Intl.PluralRules(SOURCE_LANGUAGE); }
    pluralRules.set(lang, rules);
  }
  return rules.select(count);
}

export function formatMessage(message: string, params: TextParams | undefined, lang: string): string {
  const render = (parts: Part[], number?: number): string => parts.map(part => {
    if (typeof part === 'string') return number === undefined ? part : part.replaceAll('#', String(number));
    const value = params?.[part.name];
    if (!part.forms) return value === undefined ? `{${part.name}}` : String(value);
    const count = Number(value);
    return render(part.forms[pluralForm(lang, count)] ?? part.forms.other, count);
  }).join('');
  return render(parseMessage(message));
}

/** A short fingerprint of an English message. A translation stores the one it was made from. */
export function sourceHash(english: string): string {
  // cyrb53: 53 bits is far more than a few thousand short strings need.
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < english.length; i++) {
    const code = english.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
