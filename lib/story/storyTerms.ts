import terms from './storyTermsData.json';

// Byte-identical projection of arkpedia-data importer/story-reader-terms.json.
// Only known topic IDs are retained locally. No passage, route or name is saved.
export const STORY_TERMS_KEY = 'arkpedia.story-terms.local.v1';
export const STORY_TERM_MODE = 'arkpedia.story-term-mode.local.v1';
export const termModes = ['first', 'new', 'every', 'off'] as const;
export type TermMode = typeof termModes[number];
export type Topic = typeof terms.terms[number];
export const topics = new Map(terms.terms.map(row => [row.id, row]));
const languages:Record<string,keyof Topic['aliases']> = { en:'en', ja:'jp', ko:'kr', 'zh-Hans':'cn', 'zh-Hant':'tw' };
const matchers = new Map<string,{ names:Map<string,Topic>; pattern:RegExp }>();

export function termMode(value:unknown):TermMode {
  return termModes.find(mode => mode === value) ?? 'first';
}

export function knownTerms(raw:string | null) {
  if (!raw || raw.length > 1024) return [];
  try {
    const values:unknown = JSON.parse(raw);
    return Array.isArray(values) ? Array.from(topics.keys()).filter(id => values.includes(id)) : [];
  } catch { return []; }
}

export interface Mention { start:number; end:number; topic:Topic }

/** Only match the copy being shown. A longer name such as the full police
 * department takes precedence over the city contained within it. */
export function storyMentions(text:string, tag:string) {
  const language = languages[tag];
  const result:Mention[] = [];
  if (!Object.hasOwn(languages, tag)) return result;
  let match = matchers.get(tag);
  if (!match) {
    const names = new Map<string,Topic>();
    for (const topic of topics.values()) for (const name of topic.aliases[language]) names.set(name, topic);
    const aliases = [...names.keys()].sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    match = { names, pattern:new RegExp(aliases.join('|'), 'gu') };
    matchers.set(tag, match);
  }
  for (const { 0:name, index:start } of text.matchAll(match.pattern)) {
    const end = start + name.length;
    const before = text[start - 1] ?? '';
    const after = text[end] ?? '';
    const topic = match.names.get(name)!;
    if (language === 'en' && /[\p{L}\p{N}_]/u.test(before + after)) continue;
    if (language === 'jp' && /^\p{Script=Katakana}/u.test(name) && /\p{Script=Katakana}/u.test(before)) continue;
    if (language === 'kr' && /\p{Script=Hangul}/u.test(before)) continue;
    if (topic.id === 'infected' && /[非未]/u.test(before)) continue;
    result.push({ start, end, topic });
  }
  return result;
}
