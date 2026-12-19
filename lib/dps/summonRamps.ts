import { tokenStats } from './archiveTokens';
import type { Build } from './build';
import { summonStats } from './buildStats';
import { mitigate, type Target } from './mitigation';
import { moduleData } from './moduleData';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// Only the source priced by the selected action is present. A selected
// group is already included in the packet, including primary-only damage.
// No automatic replacement, merge, or detached owner attack is assumed.
export function summonRamp(
  b: Build, target: Target, _normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  const skill = b.character.skills.find(s => s.slot === b.skill);
  if (!skill || !active.available || !active.damage) return;
  const rank = skill.ranks[b.rank - 1];
  const key = b.operator + ':' + b.skill;
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  const packet = (period: number, damage: number, windup = 0) => ({ period, damage, windup, stacks: 0 });
  const only = { cap: 0, summon: true as const };
  const timed = (period: number, duration: number): Ramp => ({
    ...only, skillDuration: duration, summonTotal: damage * Math.ceil(frame(duration) / period),
    action: () => packet(period, damage),
  });

  if (b.plotSummon) {
    if (key !== 'phatm2:2' || !active.summon || !active.interval) return;
    return { ...timed(frame(active.interval), active.summon.ticks * active.interval), oneCast: true };
  }
  if (skill.token) {
    // Ling S3 selects the aura, not the Thunderer's ordinary strike. It
    // uses Ling's own boosted ATK and has no off-skill component.
    if (key === 'ling:3') return timed(frame(rank.interval), rank.duration);
    const token = summonStats(b, skill.token);
    const count = 1 + (b.actors ?? 0);
    const arts = key === 'ling:2' || key === 'mgllan:2' || b.operator === 'lasher';
    const victims = key === 'mgllan:3' && !primaryOnly ? active.targetCount : 1;
    const basic = packet(frame(token.interval), count * victims * mitigate(token.atk, arts ? 'Arts' : 'Physical', target));
    // Robotter S1 grants dodge passively. Its ordinary attacks are the
    // selected source from deployment, with no skill window or SP clock.
    if (key === 'otter:1') return { ...only, persistent: true, fromDeployment: true, action: () => basic };
    const burst = key === 'otter:2' || key === 'ling:2';
    const recall = key === 'otter:2' || b.operator === 'mgllan';
    const period = frame(active.interval ?? token.interval);
    const duration = rank.duration < 0 ? Infinity : rank.duration;
    return {
      ...only, persistent: true,
      ...(burst || recall ? { oneCast: true } : {}),
      downtime: recall ? Infinity : rank.stun,
      skillDuration: burst ? undefined : duration,
      summonTotal: burst ? damage : Number.isFinite(duration) ? Math.ceil(frame(duration) / period) * damage : undefined,
      action: ({ active: on }) => on ? packet(period, damage) : basic,
    };
  }

  // These archived packets select the token as their only source. Remove
  // the skill modifiers when reconstructing the same token's ordinary hit.
  if (!rank.token_case || !['radian', 'bstalk', 'blkngt', 'kalts', 'vigil'].includes(b.operator)) return;
  const token = tokenStats(b, { token_case: 1 }, active.base);
  if (!token) return;
  const plan = active.timing;
  if (!plan) return;
  const arts = key === 'radian:3';
  const count = b.operator === 'radian' ? 1 + (b.actors ?? 0) : 1;
  const base = mitigate(token.atk, arts ? 'Arts' : 'Physical', target);
  const basic = packet(b.operator === 'kalts' ? plan.period : frame(token.interval), base * count);
  if (key === 'vigil:1') return { ...only, persistent: true, fromDeployment: true,
    action: () => packet(basic.period, damage) };
  if (key === 'vigil:2') {
    const gear = moduleData(b);
    const ignore = (gear?.talents[1]?.def_penetrate_fixed ?? (b.elite === 2 ? b.potential >= 5 ? 200 : 175 : 0))
      + (b.moduleActive ? gear?.extra.vigil_def_max ?? 0 : 0);
    const first = mitigate(token.atk, 'Physical', { ...target, def: Math.max(0, target.def - ignore) });
    return { ...only, persistent: true, oneCast: true, action: ({ active: on }) =>
      packet(basic.period, on ? damage : first + base * (active.strikes - 1)) };
  }
  if (!plan.duration || !plan.period) return;
  return { ...only, persistent: true, perSecond: !!rank.decay, skillDuration: plan.duration / framesPerSecond,
    // Blacknight S1 starts at the selected wake-up event. S2 assumes
    // sleeping enemies for one use of the charged skill.
    ...(b.operator === 'blkngt' && { oneCast: true }),
    action: ({ active: on, elapsed }) => {
      if (!on) return basic;
      // archiveTokens prices the mean of Mon3tr's releases for S3.
      // Here decay is sampled each second at the individual strike.
      const hit = rank.decay ? token.atk * (1 + rank.decay * (1 - Math.floor(elapsed + 1e-8) / rank.duration)) : damage;
      return packet(plan.period, hit, plan.first);
    } };
}
