import coefficients from '../../config/dps-actions.json';
import type { ArchivedAction } from './archivedSkills';
import { damageRules } from './damageRules';

const tables: Record<string, Record<string, number | number[]>> = coefficients;

export function damageActionForRank(key: string, index: number, original: Record<string, number>): {
  rank: Record<string, number>; action: ArchivedAction | null;
} | undefined {
  const rule = damageRules[key];
  if (!rule) return;
  if (!tables[key]) return { rank: original, action: null };
  // Only carry timing and charges. The description parser may assign ATK or
  // ASPD to the wrong actor or mistake a finisher for the repeating attack.
  const rank: Record<string, number> = { duration: original.duration, sp: original.sp, initialSp: original.initialSp };
  for (const field of ['charges', 'skill_max_trigger_time', 'downtime']) {
    if (original[field]) rank[field] = original[field];
  }
  for (const [field, value] of Object.entries(rule.rank)) {
    if (typeof value === 'number') rank[field] = value;
  }
  for (const [field, value] of Object.entries(tables[key])) {
    const v = typeof value === 'number' ? value : value[index];
    if (!Number.isFinite(v)) return { rank, action: null };
    rank[field] = v;
  }
  if (rule.complete) rank.damage_model = 1;
  const targets = rule.targets === 'area' || rule.targets === 'block' || typeof rule.targets === 'number'
    ? rule.targets : rank.targets;
  return { rank, action: {
    kind: rule.kind === 'next' ? 'cast' : rule.kind,
    ...(rule.kind === 'next' && { nextAttack: true }),
    ...(rule.melee && { melee: true }),
    ...(rule.permanent && { permanent: true }),
    ...(rule.followupType && { followupType: rule.followupType }),
    ...(rule.type && { type: rule.type }),
    ...(targets && { targets }),
    ...(rule.note && { scope: rule.note }),
    // Contextual snapshots are real actions, but not necessarily a complete
    // skill rotation. Don't extrapolate through ammo, ramp or downtime.
    ...(rule.note && { snapshot: true }),
  } };
}
