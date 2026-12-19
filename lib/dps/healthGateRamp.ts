import { calculate, type Build, type Target } from './calculator';
import { frame } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// skill_table skchr_dusk_2 damage_scale, SL1 through M3. Andreana and
// Provence encode their thresholds in skill text, identical at all ranks.
const duskScale = [1.15, 1.15, 1.15, 1.2, 1.2, 1.2, 1.25, 1.3, 1.3, 1.3];

export function healthGateRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const { operator: id, skill } = b;
  const fragile = id === 'vodfox' || id === 'slbell' && b.elite > 0;
  if (fragile ? skill > 1 : skill !== 2 || !['cuttle', 'prove', 'dusk'].includes(id)) return;
  const plan = active.timing;
  if (active.custom || skill && plan?.kind !== 'attack' && plan?.kind !== 'unbounded') return;

  // Static views already price the selected low-HP condition. Substitute
  // only the tracked enemy's contribution. Neighbours keep that selection.
  const price = (result: Calculation) => primaryOnly ? result.primaryDamage : result.damage;
  const other = price(active) - active.primaryDamage;
  const high = fragile && skill && b.damageCondition ? calculate({ ...b, damageCondition: false }, target) : active;
  const low = fragile && skill && !b.damageCondition ? calculate({ ...b, damageCondition: true }, target) : active;
  // character_table: Shamare's S1 amplifier only applies while active.
  const baseFragile = fragile ? (id === 'vodfox' ? [.1, .2, .3][b.elite] : b.elite === 2 ? .3 : .15)
    + (b.potential >= 5 ? .03 : 0) : 0;
  // Fractional damage can put a mathematically exact boundary one ulp
  // below its threshold after subtraction (notably Dusk’s Arts hits).
  const tolerance = 1e-12;
  const basic = { period: frame(normal.attackInterval), windup: 0, stacks: 0 };
  const powered = { period: plan?.period || frame(active.attackInterval), windup: plan?.first ?? 0, stacks: 0 };
  return {
    cap: 0, persistent: true, trackHp: true, perSecond: true,
    action: ({ active: on, hpRatio }) => {
      if (!on) {
        const bonus = hpRatio !== undefined && hpRatio < .4 - tolerance ? baseFragile * normal.primaryDamage : 0;
        return { ...basic, damage: price(normal) + bonus };
      }
      if (hpRatio === undefined) return { ...powered, damage: price(active) };
      if (fragile) return { ...powered, damage: other + (hpRatio < .4 - tolerance ? low : high).primaryDamage };
      if (id === 'cuttle' && hpRatio < .5 - tolerance || id === 'prove' && hpRatio > .8 + tolerance)
        return { ...powered, damage: 0 };
      const scale = id === 'dusk' && hpRatio < .5 - tolerance ? duskScale[b.rank - 1] : 1;
      return { ...powered, damage: other + active.primaryDamage * scale };
    },
  };
}
