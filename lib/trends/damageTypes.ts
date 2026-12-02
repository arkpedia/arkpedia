import { basicAttack } from '@/lib/dps/basicAttack';
import type { Profile } from '@/lib/dps/calculator';

/**
 * The damage types an operator deals: its normal attack (the calculator's class and branch
 * rule), plus every type one of its skills is described as dealing. Phalanx Casters count as
 * Arts: they only attack while a skill is active, and those attacks deal Arts damage. A skill that only
 * blocks, absorbs or reacts to a damage type does not count, and talents are not read.
 */
export const DAMAGE_TYPES = ['Physical', 'Arts', 'True'] as const;
export type TrendDamage = typeof DAMAGE_TYPES[number];

const MENTION = /\b(physical|arts|true)(?: and (physical|arts|true))? damage\b|\bdamage (?:type )?(?:changes to|becomes) (physical|arts|true)\b/gi;
// Damage the operator or its allies take, avoid or shield, and damage other operators deal.
const RECEIVED = /\b(?:taken|received|absorbs?|resists?|dodges?|immun\w+|would be|dealt by other|barrier|shield|sanctuary)\b/i;
const label = (word: string) => (word[0].toUpperCase() + word.slice(1).toLowerCase()) as TrendDamage;

export function skillDamageTypes(description: string): TrendDamage[] {
  const types = new Set<TrendDamage>();
  for (const clause of description.replace(/<[^>]+>/g, '').split(/\n|;|,|\s\/\/\s|(?<=[a-z0-9%)])\.\s+/)) {
    if (RECEIVED.test(clause)) continue;
    for (const match of clause.matchAll(MENTION)) {
      for (const word of match.slice(1)) if (word) types.add(label(word));
    }
  }
  return [...types];
}

const cache = new WeakMap<Profile, ReadonlySet<TrendDamage>>();

export function operatorDamageTypes(operator: { class?: string | null; branch?: string | null }, profile?: Profile): ReadonlySet<TrendDamage> {
  const cached = profile && cache.get(profile);
  if (cached) return cached;
  const types = new Set<TrendDamage>();
  const normal = profile?.basicAttack ?? basicAttack(operator);
  if (normal === 'Physical' || normal === 'Arts') types.add(normal);
  // Phalanx Casters do not attack until a skill is active, and then deal Arts damage.
  if ((operator.branch ?? profile?.subclass ?? profile?.branch) === 'Phalanx Caster') types.add('Arts');
  for (const skill of profile?.skills ?? []) {
    for (const type of skillDamageTypes(skill.archive?.descriptions.at(-1) ?? '')) types.add(type);
  }
  if (profile) cache.set(profile, types);
  return types;
}
