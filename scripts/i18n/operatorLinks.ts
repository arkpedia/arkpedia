import type { OperatorDraft } from '../../lib/i18n/operatorDraft';
import type { Operator } from '../../lib/operators/operatorTypes';
import { Converter } from 'opencc-js';
import { recordTextMarks, type OperatorRecordText, type RecordTextTerm } from '../../lib/i18n/officialRecordText';

export type DraftTerms = Record<string, RecordTextTerm & { aliases?: string[] }>;
export type LinkStatus = 'linked' | 'unchanged' | 'missing' | 'unmatched';
type TermMatch = (source: string, term: string, status: LinkStatus) => void;
type Variant = { term: string; text: string };
const inflections: Record<string, string[]> = {
  'ba.shield': ['Shields'], 'ba.sluggish': ['Slows', 'Slowing'], 'ba.root': ['Binds', 'Binding'], 'ba.stun': ['Stuns'], 'ba.frozen': ['Freezes'],
  'ba.levitate': ['Levitated', 'Levitates', 'Levitating'], 'ba.liftoff': ['Takes Off', 'Taking Off'],
  'ba.tremble': ['Frightened', 'Frightens', 'Frightening'], 'ba.weaken': ['Enfeebled'],
  'ba.sleep': ['Sleeping'], 'ba.addash': ['Moves'], 'ba.addbullet': ['Replenishes'],
  'ba.fear': ['Feared'], 'ba.debuff': ['Negative Statuses'], 'ba.steal': ['Steals'], 'ba.attract': ['Lures'],
};
const ordinary = new Set(['move', 'moves', 'replenishes', 'tied', 'cold', 'fear', 'sleep', 'steal', 'replenish', 'burn', 'damage reduction']);

/** English records use the same nouns for equipment and effects. Only Shield stacks
 * negate damage. A launched shield or a deployable summon has no such property. */
function sourceEffect(term: string, found: string, line: string, start: number) {
  if (ordinary.has(found)) return false;
  const before = line.slice(0, start);
  const after = line.slice(start + found.length);
  switch (term) {
    case 'ba.shield':
      return !/\b(?:riot|deployable|objective|massive|her|his) $/i.test(before)
        && (found.startsWith('S') || /^ is broken\b/i.test(after));
    case 'ba.root':
      return found !== 'bound' || /\bstunned or $/i.test(before) || /^ enemies\b/i.test(after);
    case 'ba.charged':
      return found !== 'charged' || /\bskill is used while $/i.test(before);
    case 'ba.barrier':
      return !/\bCrystal $/i.test(before);
    case 'ba.sluggish':
      // The Slow debuff always reduces movement speed by 80%.
      return !/\bSP recovery is $/i.test(before)
        && !/^ (?:the movement speed|enemies hit by -\d+%)/i.test(after);
    default:
      return true;
  }
}

const rosterHeading = 'Includes the following Operators:';
const rosterLabels: Record<string, string> = {
  de: 'Zugehörige Operatoren', es: 'Operadores incluidos', fr: 'Opérateurs concernés', hi: 'शामिल Operator',
  id: 'Operator yang termasuk', it: 'Operatori inclusi', ms: 'Operator yang terlibat', 'pt-BR': 'Operadores incluídos',
  'pt-PT': 'Operadores incluídos', ru: 'Входящие оперативники', th: 'รายชื่อ Operator', vi: 'Các Operator sau đây', 'zh-TW': '包含以下幹員',
};

function matches(variants: Variant[], lang: string) {
  const names = new Map<string, string>();
  for (const { text, term } of variants) if (text) names.set(text.toLowerCase(), term);
  if (!names.size) return () => [];
  const namesPattern = [...names.keys()].sort((a, b) => b.length - a.length).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // Local terms can abut numbers and other words (e.g. 目標停頓1秒).
  // Only require a boundary on an edge that itself uses Latin script, numbers or '_'.
  const joined = lang === 'zh-TW' || lang === 'th';
  const word = joined ? '[\\p{Script=Latin}\\p{N}_]' : '[\\p{L}\\p{M}\\p{N}_]';
  const left = joined ? `(?:(?<!${word})|(?!${word}))` : `(?<!${word})`;
  const right = joined ? left : `(?!${word})`;
  const pattern = new RegExp(`${left}(${namesPattern})${right}`, 'giu');
  return (text: string) => [...text.matchAll(pattern)].flatMap(match => {
    const found = match[0];
    const term = names.get(found.toLowerCase())!;
    if (lang === 'en' && !sourceEffect(term, found, text, match.index)) return [];
    return [{ term, start: match.index, length: found.length }];
  });
}

function namesFor(terms: DraftTerms, variants: Variant[]) {
  return [...variants, ...Object.entries(terms).flatMap(([term, { name, aliases }]) =>
    [name, ...(aliases ?? [])].map(text => ({ text, term })))];
}

// Base skill names can differ from the words linked in the description. Convert
// only client-provided terms and spans. English buff ids still decide eligibility.
export function traditionalBaseTerms(records: Iterable<OperatorRecordText>): DraftTerms {
  const convert = Converter({ from: 'cn', to: 'tw' });
  const terms: DraftTerms = {};
  for (const record of records) {
    for (const [term, { name, description }] of Object.entries(record.terms ?? {})) {
      if (term.startsWith('cc.')) terms[term] ??= { name: convert(name), description: convert(description) };
    }
    for (const [text, marks] of recordTextMarks(record)) {
      for (const { term, start, length } of marks) {
        const row = terms[term];
        if (!row) continue;
        const alias = convert(text.slice(start, start + length));
        if (alias !== row.name && !row.aliases?.includes(alias)) (row.aliases ??= []).push(alias);
      }
    }
  }
  return terms;
}

/** An operator's English line decides which status it explains. Find only those names
 * in its translation. Never infer a status from translated prose or use English offsets. */
export function operatorLinker(lang: string, keywords: Variant[], terms: DraftTerms, translations: Record<string, string>, report?: TermMatch, baseTerms: DraftTerms = {}) {
  const variants = [...keywords, ...Object.entries(inflections).flatMap(([term, names]) => names.map(text => ({ text, term })))];
  const sourceMatches = matches(variants, 'en');
  const translatedMatches = matches(namesFor(terms, variants), lang);
  return (op: Pick<Operator, 'baseSkills'>, effects: Iterable<string>, text: Record<string, string>): Pick<OperatorDraft, 'links' | 'terms' | 'baseLinks'> => {
    const links: Record<string, string> = {};
    const baseLinks: Record<string, string> = {};
    const used: Record<string, RecordTextTerm> = {};
    const attach = (source: string, candidates: ReturnType<typeof translatedMatches>, glossary: DraftTerms, buffId?: string) => {
      const value = text[source];
      if (!value || !candidates.length) return;
      const entries: string[] = [];
      for (const { term, start, length } of candidates) {
        const row = glossary[term];
        if (!row) continue;
        used[term] = { name: row.name, description: row.description, ...(row.enemies ? { enemies: row.enemies } : {}) };
        entries.push(`${start}:${length}:${term}`);
      }
      if (!entries.length) return;
      const spec = entries.join(' ');
      // Two buffs can print the same sentence with different bonuses (Gladiia).
      if (buffId && links[value] && links[value] !== spec) baseLinks[buffId] = spec;
      else links[value] = spec;
    };
    const inspect = (source: string, ids: Iterable<string>, glossary: DraftTerms, find: typeof translatedMatches, buffId?: string) => {
      const eligible = new Set(ids);
      if (!eligible.size) return;
      if (!Object.hasOwn(text, source)) {
        const status = translations[source] === source ? 'unchanged' : 'missing';
        for (const id of eligible) report?.(source, id, status);
        return;
      }
      const found = find(text[source]).filter(mark => eligible.has(mark.term));
      for (const id of eligible) {
        const linked = glossary[id] && found.some(mark => mark.term === id);
        report?.(source, id, linked ? 'linked' : 'unmatched');
      }
      attach(source, found, glossary, buffId);
    };
    for (const source of effects) {
      inspect(source, sourceMatches(source).map(match => match.term), terms, translatedMatches);
    }
    // Base Skills have their own context-dependent keywords. A repeated word in a
    // different building can mean a different thing, so use only this buff's terms.
    for (const skill of op.baseSkills ?? []) {
      const source = skill.description;
      if (!source || !skill.keywords?.length) continue;
      const base: DraftTerms = {};
      for (const { term, name, text: label, definition } of skill.keywords) {
        const description = definition.startsWith(rosterHeading)
          ? definition.replace(rosterHeading, rosterLabels[lang] + (lang === 'zh-TW' ? '：' : ':'))
          : translations[definition] || definition;
        const local = baseTerms[term];
        base[term] = {
          name: local?.name || translations[name] || name,
          aliases: [label, name, translations[label] || label, ...(local?.aliases ?? [])],
          description: local?.description || description,
        };
      }
      inspect(source, Object.keys(base), base, matches(namesFor(base, []), lang), skill.buffId);
    }
    return Object.keys(links).length ? { links, terms: used, ...(Object.keys(baseLinks).length ? { baseLinks } : {}) } : {};
  };
}
