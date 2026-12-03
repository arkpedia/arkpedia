import type { Profile } from './calculator';

/** What an operator's normal attack does, from its class and branch: the calculator's rule. */
export function basicAttack(op: { class?: string | null; branch?: string | null }): NonNullable<Profile['basicAttack']> {
  if (['Bard', 'Phalanx Caster', 'Liberator'].includes(op.branch ?? '')) return 'None';
  if (op.class === 'Medic') return op.branch === 'Incantation Medic' ? 'Arts' : 'Healing';
  if (op.class === 'Caster' || op.class === 'Supporter' && op.branch !== 'Artificer' || op.branch === 'Arts Fighter') return 'Arts';
  return 'Physical';
}
