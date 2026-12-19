import { calculate, mitigate, type Build, type Target } from './calculator';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

/** Scripted attacks and a separate closing hit. The skill timer continues
 * through any gap between the last release and the end of the SP lockout. */
export function skillWindow(b: Build, t: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  if (!b.skill || !active.timing) return;
  const damage = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  const plan = active.timing;
  const skill = b.character.skills.find(s => s.slot === b.skill)!;
  const rank = skill.ranks[b.rank - 1];
  // The archive parser preserves each rank's self-stun or attack lockout.
  // Auto Recovery still earns SP, but there are no attacks during the pause.
  if (rank.downtime && plan.kind === 'attack' && plan.period && !active.periodicDamage && !active.effects.some(e => e.activation)) {
    return { cap: 0, persistent: true, downtime: rank.downtime,
      action: ({ active: on }) => ({
        period: on ? plan.period : frame(normal.attackInterval),
        windup: on ? plan.first : 0,
        damage: damage(on ? active : normal), stacks: 0,
      }),
    };
  }
  if (b.skill !== 3) return;
  if (b.operator === 'huang') {
    // https://prts.wiki/w/煌 — update ATK before the cuts at 1..8 s,
    // then apply the full-ATK explosion at 9 s. ASPD does not affect them.
    const increase = active.base * active.moduleScale * rank.atk;
    const targets = primaryOnly ? 1 : active.targetCount;
    return {
      cap: 0, skillDuration: rank.duration, perSecond: true,
      finishOffset: 9, finishDamage: damage(active),
      action: ({ elapsed, impact }) => {
        const second = Math.floor(elapsed + 1e-8) + (impact ? 0 : 1);
        const raw = active.atk - increase * (1 - second / 9);
        return { stacks: 0, period: framesPerSecond, windup: framesPerSecond,
          damage: b.position || second > 8 ? 0 : targets * mitigate(raw, 'Physical', t) };
      },
    };
  }
  if (b.operator === 'gnosis') {
    // https://prts.wiki/w/灵知 — two Cold applications freeze a fresh
    // target. Hypothermia maintains Freeze and shatters it on expiry.
    const status = b.gnosisStatus ?? 'auto';
    const first = status === 'auto' ? damage(calculate({ ...b, gnosisStatus: 'cold' }, t)) : damage(active);
    const end = active.effects.find(e => 'key' in e.label && e.label.key === 'effect.frozen');
    return {
      cap: 2, initial: status === 'frozen' ? 2 : status === 'cold' ? 1 : 0,
      expiry: status === 'auto' ? 1 : undefined, holdAtCap: true,
      finishDamage: end && end.amount * (primaryOnly ? 1 : end.activation?.targets ?? 1),
      finishRequiresStacks: 2,
      action: ({ stacks }) => ({
        period: plan.period, windup: plan.first, damage: stacks ? damage(active) : first,
        stacks: status === 'auto' ? Math.min(2, stacks + 1) : stacks,
      }),
    };
  }
}
