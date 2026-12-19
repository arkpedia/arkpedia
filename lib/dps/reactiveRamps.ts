import { calculate, mitigate, type Build, type Target } from './calculator';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// A hit means an eligible event from the selected attacker. Dodges, Arts
// hits and barrier uptime are explicit conditions, not a survival simulation.
export function reactiveRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  const amount = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  const basic = { period: frame(normal.attackInterval), windup: 0, stacks: 0, damage: amount(normal) };
  const key = b.operator + ':' + b.skill;
  if (key === 'hsguma:2') {
    // Passive Thorns does not replace Hoshiguma's ordinary attacks.
    return { cap: 0, fromDeployment: true, persistent: true, action: () => basic,
      reactive: { when: 'always', damage: () => amount(active) } };
  }
  if (rank && ['bubble:2', 'nian:2', 'thorns:2', 'philae:2', 'jaksel:2'].includes(key)) {
    // EN archive, Thorns / Jackie S2 levels 1–10. Their timing clauses
    // are text-only in the current public roster.
    const cooldown = key === 'jaksel:2' ? [1, 1, 1, .8, .8, .8, .6, .6, .6, .5][b.rank - 1] * active.attackInterval
      : key === 'thorns:2' ? [.8, .8, .8, .8, .8, .8, .8, .7, .7, .6][b.rank - 1] : rank.aoe_cd;
    return { cap: 0, skillDuration: rank.duration, persistent: true, action: () => basic,
      reactive: { when: 'active', only: true, cooldown, damage: () => amount(active) } };
  }

  const plan = active.timing;
  if (b.operator === 'yu' && plan && rank && (b.skill === 2 || b.skill === 3) && b.elite) {
    // Direct damage to one blocked enemy. Burn is elemental injury and
    // cannot be counted as immediate HP damage.
    const effect = (name: string) => active.effects.find(e => 'key' in e.label && e.label.key === name)?.amount ?? 0;
    const opening = effect('effect.opening');
    return { cap: 0, perSecond: true, skillDuration: rank.duration,
      aura: effect(b.skill === 2 ? 'effect.aura' : 'extra.event.yu'),
      extraTicks: opening ? [{ frame: 0, damage: () => opening }] : undefined,
      action: ({ elapsed, impact }) => ({ period: plan.period, windup: plan.first, stacks: 0,
        damage: amount(active) + (!impact && elapsed < 1 ? opening * plan.period / framesPerSecond : 0) }) };
  }
  if (b.operator !== 'judge' && b.operator !== 'pianst') return;
  const penance = b.operator === 'judge';
  const scale = secondaryTalent(b, penance ? 1 : 0).atk_scale;
  if (!scale && key !== 'pianst:2') return;
  const reflect = (atk: number) => scale ? mitigate(atk * scale, 'Arts', target) : 0;
  if (!b.skill) return { cap: 0, persistent: true, fromDeployment: true, action: () => basic,
    reactive: { when: 'always', damage: () => reflect(normal.atk) } };
  if (!plan || !rank) return;
  if (key === 'pianst:2') {
    // 车尔尼 S2 ends its attack sequence with a blast at 18.6 s.
    // Price the archived swing, module and blast once for each stack.
    const stats = secondarySkill(b);
    const timing = active.effects.find(e => 'key' in e.label && e.label.key === 'packet.swings')?.activation;
    if (!timing?.period) return;
    const values = new Map<number, Calculation>();
    function price(stacks: number) {
      let value = values.get(stacks);
      if (!value) {
        value = calculate({ ...b, contacts: stacks }, target);
        values.set(stacks, value);
      }
      return value;
    }
    return { cap: stats.max_stack_cnt, persistent: true, basicCap: 0,
      skillDuration: rank.duration, finishOffset: stats.interval,
      closingDamage: stacks => amount(price(stacks)), onEndStacks: () => 0,
      reactive: { when: 'always', damage: s => reflect(s.active ? price(s.stacks).atk : normal.atk),
        stacks: s => s.active ? Math.min(stats.max_stack_cnt, s.stacks + 1) : 0 },
      action: ({ stacks, active: on, elapsed }) => {
        if (!on) return basic;
        const swing = price(stacks).effects.find(e => 'key' in e.label && e.label.key === 'packet.swings');
        return { period: timing.period!, windup: timing.first, stacks,
          damage: frame(elapsed) < frame(stats.interval) ? swing?.amount ?? 0 : 0 };
      } };
  }
  if (!['judge:2', 'judge:3', 'pianst:1'].includes(key)) return;
  return { cap: 0, persistent: true, skillDuration: rank.duration,
    reactive: { when: 'always', damage: s => reflect(s.active ? active.atk : normal.atk) },
    action: s => s.active
      ? { period: plan.period, windup: plan.first, damage: amount(active), stacks: 0 } : basic };
}
