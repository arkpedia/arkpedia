import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { droneRamp } from './droneRamps';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { solobladeRamp } from './solobladeRamps';
import type { Calculation, Ramp } from './timelineRamps';

export function offskillRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  if (b.character.subclass === 'Mech-Accord Caster') return droneRamp(b, target, normal, active);
  if (b.character.subclass === 'Soloblade') return solobladeRamp(b, target, normal, active, primaryOnly);
  if (b.operator !== 'halo2') return;
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  const gear = moduleData(b);

  if (!b.elite) return;
  // https://prts.wiki/w/溯光星源 — assumes the target can be Slowed.
  // S1 can return to the first of two enemies. S2 pull damage and S3
  // transmitted damage do not themselves apply a Slow.
  const talent = secondaryTalent(b, 0);
  const cap = talent.max_stack_cnt;
  const weak = secondaryTalent(b, 1);
  const linger = weak['halo2_t_1[weak].interval'];
  const amplification = gear?.extra.damage_scale ?? 1;
  const share = secondarySkill(b)['attack@atk_share'] ?? 0;
  return { cap, persistent: true, initial: Math.min(cap, b.talentStacks ?? 0), perSecond: !!linger,
    action: ({ active: on, time, stacks }) => {
      const skill = on ? rank : undefined;
      const count = on ? active.targetCount : 1;
      const bounce = on && b.skill === 1 && count === 2 ? 1 : 0;
      const slows = count + bounce;
      const speed = normal.attackSpeed + stacks * talent.attack_speed;
      const interval = b.character.phases[b.elite].interval + (skill?.base_attack_time ?? 0);
      const period = Math.max(1, Math.round(interval * 3000 / speed + 1e-9));
      const bonus = stacks >= cap ? gear?.extra.atk ?? 0 : 0;
      const atk = normal.atk + normal.base * ((skill?.atk ?? 0) + bonus);
      const lingered = b.damageCondition || time >= linger;
      const fragile = weak[lingered ? 'halo2_t_1[weak].damage_scale_max' : 'halo2_t_1[weak].damage_scale'] ?? 1;
      const direct = mitigate(atk * (skill?.atk_scale ?? 1), 'Arts', target) * fragile * amplification;
      // The other linked enemy transmits a portion of raw Arts damage,
      // before damage modifiers. Price each recipient's RES only once.
      const transmitted = count > 1 && share ? mitigate(atk * share, 'Arts', target) : 0;
      return { period, windup: 0, stacks: Math.min(cap, stacks + slows),
        damage: direct * (primaryOnly ? 1 + bounce : slows) + transmitted * (primaryOnly ? 1 : count) };
    } };
}
