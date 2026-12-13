import { sourceHash } from '../i18n/siteText';
import { combatSpelling, combatVariants, matches, type CombatKeyword } from './combatMatches';
import { getSkillList, type BaseSkillKeyword, type Operator } from './operatorTypes';

type Scope = Partial<Record<string, string[]>>;
export interface CombatKeywordSupplement {
  version: number;
  terms: (BaseSkillKeyword & { aliases: string[]; scopes: Scope })[];
}

// These are specific uses of existing client statuses, not synonyms for arbitrary
// resistance, flight, or movement. Keep them out of the general-purpose lexicon.
const aliases: [string, string, Scope][] = [
  ['ba.buffres', 'Resist', { char_206_gnosis: ['talents', 'modules'], char_422_aurora: ['skills'] }],
  ['ba.liftoff', 'Flying', { char_1052_kalts2: ['skills'] }],
  ['ba.liftoff', 'Glides forward', { char_1015_aglna2: ['skills'] }],
  ['ba.addash', 'move', { char_1015_aglna2: ['skills'] }],
  ['ba.debuff', 'abnormal status', { char_436_whispr: ['skills'] }],
];

function descriptions(op: Operator): Record<string, (string | null | undefined)[]> {
  return {
    skills: getSkillList(op).flatMap(skill => skill.levels.map(rank => rank.description)),
    traits: typeof op.trait === 'string' ? [op.trait] : Object.values(op.trait ?? {}),
    talents: (op.talents ?? []).flatMap(talent => talent.rows.map(row => row.description)),
    modules: (op.modules ?? []).flatMap(mod => mod.stages.flatMap(stage => {
      const lines = stage.effectText?.split('\n') ?? [];
      const count = stage.effectLabel?.split(' · ').length;
      return count && count > 1 && lines.length === count ? lines : [stage.effectText];
    })),
  };
}

/** Only the actual effects can introduce scoped terms. Keep the exact source while
 * compiling translations, and ship small fingerprints instead of a second copy of
 * every paragraph with the operator. Names, potentials and missions never qualify. */
export function scopedCombatWords(op: Operator, keywords: BaseSkillKeyword[], supplement?: CombatKeywordSupplement) {
  const id = op.internalName ?? '';
  const bySource = new Map<string, BaseSkillKeyword[]>();
  let sections: ReturnType<typeof descriptions> | undefined;
  function include(keyword: BaseSkillKeyword, names: string[], scopes: Scope) {
    const targets = scopes[id];
    if (!targets) return;
    sections ??= descriptions(op);
    const { term, name, definition } = keyword;
    for (const text of names) {
      const find = matches([{ text, term }], null);
      for (const section of targets) for (const source of sections[section] ?? []) {
        if (!source || !find(source).length) continue;
        const rows = bySource.get(source) ?? [];
        if (!rows.some(row => row.text === text)) rows.push({ text, term, name, definition });
        bySource.set(source, rows);
      }
    }
  }
  for (const row of supplement?.terms ?? []) include(row, [row.text, ...row.aliases], row.scopes);
  for (const [term, text, scopes] of aliases) {
    if (!scopes[id]) continue;
    const canonical = keywords.find(row => row.term === term);
    if (canonical) include(canonical, [text], scopes);
  }
  return bySource;
}

export function combatKeywordsFor(op: Operator, keywords: BaseSkillKeyword[], supplement?: CombatKeywordSupplement): CombatKeyword[] {
  const mechanics = combatSpelling(JSON.stringify([op.trait, op.skills, op.talents, op.modules, op.potential])).toLowerCase();
  const common = combatVariants(keywords).filter(row => mechanics.includes(combatSpelling(row.text).toLowerCase()));
  return [...common, ...packScopedWords(scopedCombatWords(op, keywords, supplement))];
}

export function packScopedWords(bySource: ReadonlyMap<string, BaseSkillKeyword[]>): CombatKeyword[] {
  const restricted = new Map<string, CombatKeyword & { sources: string[] }>();
  for (const [source, rows] of bySource) {
    for (const row of rows) {
      const entry = restricted.get(row.text) ?? { ...row, sources: [] as string[] };
      entry.sources.push(sourceHash(source));
      restricted.set(row.text, entry);
    }
  }
  return [...restricted.values()];
}
