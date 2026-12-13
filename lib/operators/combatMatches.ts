import { sourceHash } from '../i18n/siteText';
import type { BaseSkillKeyword } from './operatorTypes';

export type CombatKeyword = BaseSkillKeyword & { sources?: string[] };
export type Variant = Pick<CombatKeyword, 'term' | 'text' | 'sources'>;

const inflections: Record<string, string[]> = {
  'ba.shield': ['Shields'], 'ba.sluggish': ['Slows', 'Slowing'], 'ba.root': ['Binds', 'Binding'], 'ba.stun': ['Stuns', 'Stunning'], 'ba.frozen': ['Freezes'],
  'ba.levitate': ['Levitated', 'Levitates', 'Levitating'], 'ba.liftoff': ['Takes Off', 'Taking Off'],
  'ba.tremble': ['Frightened', 'Frightens', 'Frightening'], 'ba.weaken': ['Enfeebled'],
  'ba.sleep': ['Sleeping'], 'ba.addash': ['Moves'], 'ba.addbullet': ['Replenishes'],
  'ba.fear': ['Feared'], 'ba.debuff': ['Negative Statuses'], 'ba.steal': ['Steals'], 'ba.attract': ['Lures'],
};
export function combatVariants<T extends Variant>(keywords: readonly T[]): T[] {
  const result = [...keywords];
  for (const [term, names] of Object.entries(inflections)) {
    const base = keywords.find(row => row.term === term);
    if (base) for (const text of names) result.push({ ...base, text });
  }
  return result;
}

const ordinary = new Set(['move', 'moves', 'replenishes', 'tied', 'cold', 'fear', 'sleep', 'steal', 'replenish', 'burn', 'damage reduction']);

/** English records use the same nouns for equipment and effects. Only Shield stacks
 * negate damage. A launched shield or a deployable summon has no such property. */
function sourceEffect(term: string, found: string, line: string, start: number, scoped: boolean) {
  if (ordinary.has(found) && !(scoped && found === 'move')) return false;
  const before = line.slice(0, start);
  const after = line.slice(start + found.length);
  switch (term) {
    case 'ba.addash':
      return found !== 'move' || /^ to the tile\b/.test(after);
    case 'ba.liftoff':
      return found !== 'Flying' || (/\bother $/.test(before) && /^ allied Operators\b/.test(after));
    case 'ba.protect':
      return !/\bAnti-Air $/i.test(before);
    case 'ba.addbullet':
      return !/^ the Barrier\b/i.test(after);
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

// Ave Mujica is typeset with either a space or a nonbreaking space. Both are one
// UTF-16 unit, so a normalized comparison never changes the original offsets.
export function combatSpelling(text: string) {
  return text.replaceAll('\u00a0', ' ');
}

export function matches(variants: readonly Variant[], lang: string | null) {
  const names = new Map<string, Variant>();
  for (const variant of variants) if (variant.text) names.set(combatSpelling(variant.text).toLowerCase(), variant);
  if (!names.size) return () => [];
  const namesPattern = [...names.keys()].sort((a, b) => b.length - a.length).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // Local terms can abut numbers and other words (e.g. 目標停頓1秒).
  // Only require a boundary on an edge that itself uses Latin script, numbers or '_'.
  const joined = lang === 'zh-TW' || lang === 'th';
  const word = joined ? '[\\p{Script=Latin}\\p{N}_]' : '[\\p{L}\\p{M}\\p{N}_]';
  const left = joined ? `(?:(?<!${word})|(?!${word}))` : `(?<!${word})`;
  const right = joined ? left : `(?!${word})`;
  const pattern = new RegExp(`${left}(${namesPattern})${right}`, 'giu');
  return (text: string) => [...combatSpelling(text).matchAll(pattern)].flatMap(match => {
    const found = match[0];
    const { term, sources } = names.get(found.toLowerCase())!;
    if (sources && !sources.includes(sourceHash(text))) return [];
    if (lang === 'en' && !sourceEffect(term, found, text, match.index, !!sources)) return [];
    return [{ term, start: match.index, length: found.length }];
  });
}
