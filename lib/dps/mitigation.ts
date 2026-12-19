// Resolve a single packet against an already adjusted target. No operator,
// module or skill data is needed once its effective defense is known.
export type DamageType = 'Physical' | 'Arts' | 'True' | 'Elemental';

export interface Target {
  def: number;
  res: number;
  elementalRes: number;
  injuryRes: number;
  thresholdOverride?: number;
  moveSpeed?: number;
  massLevel?: number;
  frozenImmune?: boolean;
  stunImmune?: boolean;
  tier: 'Grunt' | 'Elite' | 'Boss';
  burst: string;
}
export const initialTarget: Target = {
  def: 400,
  res: 20,
  elementalRes: 0,
  injuryRes: 0,
  tier: 'Boss',
  burst: 'None',
};

// Resistance is a percentage. Injury buildup and healing from damage use
// the same minimum as Arts and elemental packets.
export function resist(amount: number, resistance: number) {
  return amount * Math.max(0.05, 1 - resistance / 100);
}
// https://prts.wiki/w/赤刃明霄陈 — choose per packet, after penetration,
// before final damage bonuses. The original Arts type wins ties.
export function weaknessType(raw: number, target: Target) {
  return mitigate(raw, 'Physical', target) > mitigate(raw, 'Arts', target) + 1e-9 ? 'Physical' : 'Arts';
}

export function mitigate(amount: number, type: DamageType, target: Target) {
  switch (type) {
    case 'Physical':
      return Math.max(amount * 0.05, amount - target.def);
    case 'Arts':
      return resist(amount, target.res);
    case 'Elemental':
      return resist(amount, target.elementalRes);
    case 'True':
      return amount;
  }
}

export const threshold = (tier: Target['tier']) => (tier === 'Boss' ? 2000 : 1000);
export function burstThreshold(target: Target) {
  return target.thresholdOverride ?? threshold(target.tier);
}
export const hitsRequired = (gauge: number, amount: number) =>
  amount > 0 ? Math.ceil(gauge / amount - 1e-10) : null;
