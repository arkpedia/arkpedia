import type { Operator } from '../../lib/operators/operatorTypes';
import type { RecordTextTerm } from '../../lib/i18n/officialRecordText';

export type DraftTerms = Record<string, RecordTextTerm & { aliases?: string[] }>;
export type TermMatch = (source: string, term: string, linked: boolean) => void;
type Variant = { term: string; text: string };
const inflections: Record<string, string[]> = {
  'ba.sluggish': ['Slows'], 'ba.root': ['Binds'], 'ba.stun': ['Stuns'], 'ba.frozen': ['Freezes'],
  'ba.levitate': ['Levitated', 'Levitates', 'Levitating'], 'ba.liftoff': ['Takes Off', 'Taking Off'],
  'ba.tremble': ['Frightened'], 'ba.weaken': ['Enfeebled'],
};
const ordinary = new Set(['move', 'charged', 'tied', 'bound', 'cold', 'fear', 'sleep', 'steal', 'replenish']);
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
  // Chinese and Thai have no spaces between words. Still require Latin word boundaries.
  const boundary = lang === 'zh-TW' || lang === 'th' ? '[\\p{Script=Latin}\\p{N}_]' : '[\\p{L}\\p{M}\\p{N}_]';
  const pattern = new RegExp(`(?<!${boundary})(${namesPattern})(?!${boundary})`, 'giu');
  return (text: string) => [...text.matchAll(pattern)].flatMap(match => {
    const found = match[0];
    if (lang === 'en' && ordinary.has(found)) return [];
    return [{ term: names.get(found.toLowerCase())!, start: match.index, length: found.length }];
  });
}

function namesFor(terms: DraftTerms, variants: Variant[]) {
  return [...variants, ...Object.entries(terms).flatMap(([term, { name, aliases }]) =>
    [name, ...(aliases ?? [])].map(text => ({ text, term })))];
}

/** An operator's English line decides which status it explains. Find only those names
 * in its translation. Never infer a status from translated prose or use English offsets. */
export function operatorLinker(lang: string, keywords: Variant[], terms: DraftTerms, translations: Record<string, string>, report?: TermMatch) {
  const variants = [...keywords, ...Object.entries(inflections).flatMap(([term, names]) => names.map(text => ({ text, term })))];
  const sourceMatches = matches(variants, 'en');
  const translatedMatches = matches(namesFor(terms, variants), lang);
  return (op: Pick<Operator, 'baseSkills'>, sections: Record<string, string[]>, text: Record<string, string>) => {
    const links: Record<string, string> = {};
    const used: Record<string, RecordTextTerm> = {};
    const attach = (source: string, candidates: ReturnType<typeof translatedMatches>, glossary: DraftTerms) => {
      const value = text[source];
      if (!value || !candidates.length) return;
      const entries: string[] = [];
      for (const { term, start, length } of candidates) {
        const row = glossary[term];
        if (!row) continue;
        used[term] = { name: row.name, description: row.description, ...(row.enemies ? { enemies: row.enemies } : {}) };
        entries.push(`${start}:${length}:${term}`);
      }
      if (entries.length) links[value] = entries.join(' ');
    };
    for (const section of ['traits', 'skills', 'talents', 'potentials', 'modules', 'summons', 'synergies']) {
      for (const source of sections[section] ?? []) {
        if (!Object.hasOwn(text, source)) continue;
        const ids = new Set(sourceMatches(source).map(match => match.term));
        if (!ids.size) continue;
        const found = translatedMatches(text[source]).filter(match => ids.has(match.term));
        for (const id of ids) report?.(source, id, !!terms[id] && found.some(mark => mark.term === id));
        attach(source, found, terms);
      }
    }
    // Base Skills have their own context-dependent keywords. A repeated word in a
    // different building can mean a different thing, so use only this buff's terms.
    for (const skill of op.baseSkills ?? []) {
      const source = skill.description;
      if (!source || !Object.hasOwn(text, source) || !skill.keywords?.length) continue;
      const base: DraftTerms = {};
      for (const { term, name, text: label, definition } of skill.keywords) {
        const description = definition.startsWith(rosterHeading)
          ? definition.replace(rosterHeading, rosterLabels[lang] + (lang === 'zh-TW' ? '：' : ':'))
          : translations[definition] || definition;
        base[term] = { name: translations[name] || name, aliases: [label, name, translations[label] || label], description };
      }
      const found = matches(namesFor(base, []), lang)(text[source]);
      for (const id of Object.keys(base)) report?.(source, id, found.some(mark => mark.term === id));
      attach(source, found, base);
    }
    return Object.keys(links).length ? { links, terms: used } : {};
  };
}
