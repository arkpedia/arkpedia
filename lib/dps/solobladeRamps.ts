import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { selfHp } from './healing';
import { moduleData } from './moduleData';
import { frame, framesPerSecond } from './skillCasts';
import { timingFields } from './timing';
import type { Calculation, Ramp } from './timelineRamps';

// https://prts.wiki/w/左乐 — the trait restores HP per damaging hit, not
// per attack. Sample Tenacity for each new cycle using actual missing HP.
// No incoming damage or ally healing is implied by an enemy attack clock.
export function solobladeRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  const max = selfHp(b, {});
  if (!max) return;
  const gear = moduleData(b);
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  const { operator: id, skill: slot, elite } = b;
  const key = id + ':' + slot;
  const reduced = id === 'zuole' || id === 'noirc2';
  const talent = gear?.talents[0];
  const peak = talent?.min_attack_speed ?? (reduced ? [30, 40, 50] : [50, 75, 100])[elite];
  const threshold = talent?.min_hp_ratio ?? [.5, .4, .3][elite];
  const field = timingFields(b);
  const recovery = gear?.trait.value ?? [30, 50, 70][elite];
  const heal = (hp: number, hits: number) => Math.min(max, hp + recovery * hits);
  const cadence = (hp: number, on: boolean) => {
    const speed = normal.attackSpeed + peak * Math.min(1, (1 - hp / max) / (1 - threshold));
    const period = Math.max(1, Math.round(3000 * b.character.phases[elite].interval / speed + 1e-9));
    const windup = on && field('length') ? Math.min(period - 1, Math.round(period * field('release') / field('length'))) : 0;
    return { period, windup };
  };
  const initial = max * (b.initialHp ?? 100) / 100;
  const payHalf = slot === 2 && ['akafyu', 'utage', 'zuole'].includes(id);
  // The solo melee target is assumed blocked. Hellagur SBL-Y can
  // regenerate even while blocking below the module's HP threshold.
  const regen = id === 'helage' ? gear?.talents[2] : undefined;
  const self: NonNullable<Ramp['self']> = {
    max, initial, onCast: payHalf ? hp => hp / 2 : undefined,
    onSecond: key === 'utage:1' ? (hp, on) => on ? Math.min(max, hp + max * rank!.regen_hp) : hp
      : regen ? hp => hp < max * regen.hp_ratio ? Math.min(max, hp + regen.hp_recovery_per_sec) : hp : undefined,
  };

  // https://prts.wiki/w/火龙S黑角 — the partial five-attack counter is
  // cleared on interruption or cast. S1 gains a stack on its first hit.
  // A trigger is possible only after the sword is fully sheathed.
  if (id === 'noirc2') {
    const gain = gear?.talents[1]?.atk ?? [.03, .05, .07][elite];
    const every = gear?.talents[1]?.hit_num ?? 5;
    const duration = active.timing?.duration;
    const slash = (stacks: number) => mitigate((normal.atk + normal.base * gain * stacks) * (rank?.atk_scale ?? 1), 'Physical', target);
    const counter = slot === 1;
    if (counter) self.onReact = hp => heal(hp, active.strikes);
    return { cap: 3, persistent: true, self, initial: b.damageCondition ? 3 : 0, resetHitsOnInterrupt: true,
      skillDuration: duration && duration / framesPerSecond,
      onEndStacks: slot === 2 ? n => Math.max(0, n - 1) : undefined,
      reactive: counter ? {
        when: 'active', only: true, once: true, delay: .4, endDelay: (active.strikes - 1) * .2,
        damage: ({ stacks }) => slash(stacks) + (active.strikes - 1) * slash(Math.min(3, stacks + 1)),
        stacks: ({ stacks }) => Math.min(3, stacks + 1),
      } : undefined,
      action: ({ active: on, hits, stacks, selfHp: hp = initial }) => {
        if (on && duration) return { period: duration, windup: 0, stacks,
          damage: counter ? 0 : active.strikes * slash(stacks), selfHp: counter ? hp : heal(hp, active.strikes) };
        return { ...cadence(hp, false), damage: mitigate(normal.atk + normal.base * gain * stacks, 'Physical', target),
          stacks: (hits + 1) % every === 0 ? Math.min(3, stacks + 1) : stacks, selfHp: heal(hp, 1) };
      } };
  }

  const proc = id === 'zuole' ? gear?.talents[1] : undefined;
  const skillDuration = id === 'utage' && slot && active.timing ? active.timing.duration / framesPerSecond : undefined;
  return { cap: 0, persistent: true, self, skillDuration,
    action: ({ active: on, selfHp: hp = initial }) => {
      if (on && key === 'utage:1') return { period: frame(skillDuration!), windup: 0, stacks: 0, damage: 0 };
      const skill = on ? rank : undefined;
      const targets = on ? active.targetCount : 1;
      const hits = on && key === 'zuole:1' ? hp < .5 * max ? 3 : hp < .8 * max ? 2 : 1 : skill?.hits ?? 1;
      const extra = id === 'utage' && hp < max * .5 ? gear?.extra.atk ?? 0 : 0;
      const atk = normal.atk + normal.base * ((skill?.atk ?? 0) + extra);
      const chance = proc?.atk_scale ? hp < .5 * max ? proc.prob_2 : proc.prob_1 : 0;
      const packet = (scale: number) => {
        if (on && key === 'utage:2') return mitigate(atk * scale, 'Arts', target);
        const direct = mitigate(atk * scale, 'Physical', target);
        return chance ? (1 - chance) * direct + chance * mitigate(atk * scale * proc!.atk_scale, 'Physical', target) : direct;
      };
      const barrier = on && key === 'zuole:3';
      const damage = hits * packet(skill?.atk_scale ?? 1) + (barrier ? packet(rank!.followup_scale) : 0);
      return { ...cadence(hp, on), stacks: 0, damage: damage * (primaryOnly ? 1 : targets),
        selfHp: barrier ? hp : heal(hp, targets * hits) };
    } };
}
