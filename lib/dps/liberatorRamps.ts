import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { lightningProfile } from './lightningWindow';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond } from './skillCasts';
import { laterRank } from './timing';
import type { Calculation, Ramp } from './timelineRamps';

// https://prts.wiki/w/玛恩纳 — +5% per whole idle second, snapshotted
// when a skill starts. LIB-X grants its +100% only on deployment.
export function liberatorRamp(
  b: Build, target: Target, _normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  const plan = active.timing;
  if (b.character.subclass !== 'Liberator' || !plan) return;
  const rank = laterRank(b, b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1]);
  const gear = moduleData(b);
  const mlynar = b.operator === 'mlynar';
  const targets = primaryOnly ? 1 : active.targetCount;
  const idleCharge = {
    initial: (gear?.extra.init_atk ?? 0) * 20, duration: 40,
    retainCharge: mlynar && b.skill === 2 && !!b.contacts,
    stored: rank.charges,
  };
  const clock = { period: plan.period, windup: plan.first };

  if (b.operator === 'leizi2') {
    // https://prts.wiki/w/司霆惊蛰 — S1 takes 0.5 s. S2 and S3 use
    // independently enrolled tiles with a 31-frame lightning clock.
    // S3 travelling currents require a path and remain separate events.
    const base = active.atk / 3;
    const strength = (seconds: number) => base * (1 + seconds / 20);
    const profiles = new Map<number, ReturnType<typeof lightningProfile>>();
    function profile(seconds: number) {
      let value = profiles.get(seconds);
      if (!value) {
        value = lightningProfile(1 + (b.contacts ?? 0), strength(seconds), rank.atk_scale,
          b.elite === 2 ? 1 : .8, target, b.skill === 2 ? base : 0);
        profiles.set(seconds, value);
      }
      return value;
    }
    const extraTicks: NonNullable<Ramp['extraTicks']> = [];
    const opening = (seconds: number) => b.elite === 2 && !b.position ? mitigate(strength(seconds), 'Arts', target) : 0;
    if (b.elite === 2 && !b.position) extraTicks.push({ frame: 0, damage: seconds => targets * opening(seconds) });
    for (let i = 1; i * 31 < plan.duration; i++)
      extraTicks.push({ frame: i * 31, damage: seconds => targets * profile(seconds).strike(i) });
    const short = b.skill === 1;
    return { cap: 0, idleCharge, extraTicks, skillDuration: short ? .5 : undefined, perSecond: true,
      action: ({ elapsed, chargeTime = 40, impact }) => {
        const tick = Math.floor(frame(elapsed) / 31);
        const p = profile(chargeTime);
        const period = short ? 15 : clock.period;
        let damage = p.physical(tick);
        if (!impact) {
          // Display the expected lightning rate alongside the attack.
          // HP instead takes each discrete event on its own frame.
          if (elapsed < 1) damage += opening(chargeTime) * period / (short ? 15 : framesPerSecond);
          if (!short && (tick + 1) * 31 < plan.duration) damage += p.strike(tick + 1) * period / 31;
        }
        return { period, windup: clock.windup, stacks: 0, damage: targets * damage };
      } };
  }

  const wanderer = mlynar && b.elite ? secondaryTalent(b, 0) : undefined;
  const multiplier = wanderer ? wanderer[b.damageCondition ? 'atk_scale_up' : 'atk_scale_base'] : 1;
  const loss = mlynar && b.skill === 3 ? (b.contacts ?? 0) * secondarySkill(b).per_kill_reduce : 0;
  const follow = b.operator === 'wscoot' && b.elite
    ? gear?.talents[0]?.atk_scale ?? ((b.elite === 2 ? .40 : .25) + (b.potential >= 5 ? .03 : 0)) : 0;
  const chargedAtk = (seconds: number, on: boolean) => active.base * (1 + (on
    ? Math.max(0, seconds / 20 * (rank.trait_bonus ?? 1) + loss) : seconds / 20));
  const reflected = mlynar && b.elite === 2 ? secondaryTalent(b, 1).atk_scale
    : b.operator === 'takila' && b.elite
      ? gear?.talents[0]?.atk_scale ?? ((b.elite === 2 ? .2 : .1) + (b.potential >= 5 ? .03 : 0)) : 0;
  return { cap: 0, idleCharge,
    reactive: reflected ? {
      when: mlynar ? 'always' : 'inactive',
      damage: ({ chargeTime = 0, active: on }) =>
        mitigate(chargedAtk(chargeTime, on) * reflected, mlynar ? 'True' : 'Arts', target),
    } : undefined,
    spCost: b.operator === 'takila' && b.skill === 2 && b.activationIndex ? rank.sp * 2 : rank.sp,
    action: ({ chargeTime = 40 }) => {
      const atk = chargedAtk(chargeTime, true);
      let damage = (rank.hits ?? 1) * mitigate(atk * (rank.atk_scale ?? 1) * multiplier, 'Physical', target);
      if (mlynar && b.skill === 3) damage += atk * rank.followup_scale;
      if (follow && chargeTime === 40) damage += mitigate(atk * follow, 'Physical', target);
      return { ...clock, stacks: 0, damage: targets * damage };
    } };
}
