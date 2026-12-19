import { calculate, type Build, type Target } from './calculator';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// EN Luo Xiaohei "Broken Blade" by rank. The follow-up, not the initial
// hit, ignores this much DEF. Both hits use the pre-attack HP condition.
const ignore = [100, 110, 120, 130, 140, 150, 160, 170, 180, 200];

export function woundedRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp {
  const ju = b.operator === 'ju';
  const saga = b.operator === 'saga';
  const amount = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  function prices(skill: number, selected: Calculation) {
    const high = b.moduleTalentActive ? calculate({ ...b, skill, moduleTalentActive: false }, target) : selected;
    const low = b.moduleTalentActive ? selected : calculate({ ...b, skill, moduleTalentActive: true }, target);
    // Only one HP history is known. Keep additional targets at base damage.
    const others = amount(high) - high.primaryDamage;
    return { low: low.primaryDamage, at: (ratio?: number) => ratio === undefined
      ? amount(selected) : ratio < .5 ? others + low.primaryDamage : amount(high) };
  }
  const basic = prices(0, normal);
  const period = frame(normal.attackInterval);
  const off = (hpRatio?: number) => ({ stacks: 0, period, windup: 0, damage: basic.at(hpRatio) });
  const base = { persistent: true, trackHp: true, cap: 0 };
  if (!b.skill || saga && b.skill === 1)
    return { ...base, fromDeployment: true, wound: {}, action: s => off(s.hpRatio) };

  const powered = prices(b.skill, active);
  if (saga && b.skill === 2) {
    // arkpedia-stage-simulator/data/arkpedia-saga-prefabs.json, Skill:
    // impact frame 10 of 25 at 100 ASPD. Disarm and SP lock span the clip.
    const cast = Math.round(25 * 100 / active.attackSpeed);
    const windup = Math.round(10 * 100 / active.attackSpeed);
    const rank = b.character.skills.find(s => s.slot === 2)!.ranks[b.rank - 1];
    return { ...base, skillDuration: cast / framesPerSecond, stored: rank.charges, wound: { execute: true },
      action: s => !s.active ? off(s.hpRatio) : {
        stacks: 0, period: cast, windup, damage: s.impact ? powered.at(s.hpRatio) : 0,
      } };
  }

  const aimed = ju && b.skill === 1;
  const timing = active.timing!;
  const extra = saga ? powered.low : b.operator === 'lolxh' && b.skill === 2
    ? calculate({ ...b, moduleTalentActive: true }, { ...target, def: Math.max(0, target.def - ignore[b.rank - 1]) }).primaryDamage : 0;
  return {
    ...base,
    // Ju S2's secondary attack is 100% ATK at every rank and is checked
    // independently from her shot cycle. One mark lasts for the encounter.
    wound: { aimed, delayed: ju && b.skill === 2 ? powered.low : undefined },
    ...(aimed ? { oneCast: true, instant: true, castPackets: [] }
      : b.skill === 1 ? { skillDuration: Infinity } : { skillDuration: timing.duration / framesPerSecond }),
    action: ({ hpRatio, active: on, queued }) => {
      if (queued) return { stacks: 0, period, windup: 0, damage: hpRatio !== undefined && hpRatio > .5 ? 0 : powered.at(hpRatio) };
      if (!on) return off(hpRatio);
      return { stacks: 0, period: timing.period, windup: timing.first,
        damage: powered.at(hpRatio) + (hpRatio !== undefined && hpRatio < .5 ? extra : 0) };
    },
  };
}
