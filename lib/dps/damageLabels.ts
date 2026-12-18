import type { Build, calculate } from './calculator';
import { inEnglish, say, type ModelText } from './strings';

type DamageSource = Pick<ReturnType<typeof calculate>, 'damageUnit' | 'empowered'> & Partial<Pick<ReturnType<typeof calculate>, 'timing'>>;

export function damageBasis(source: DamageSource): ModelText {
  if (source.timing?.mainBasis) return source.timing.mainBasis;
  return source.empowered ? say('basis.cycleAverage') : say(`basis.${source.damageUnit}`);
}

export function sharedDamageBasis(sources: DamageSource[]): ModelText {
  const bases = new Set(sources.map(source => inEnglish(damageBasis(source))));
  return bases.size === 1 ? damageBasis(sources[0]) : say('basis.mixed');
}

export function dpsLabel(builds: readonly Pick<Build, 'skill'>[]): ModelText {
  if (builds.every(build => build.skill > 0)) return say('dps.skill');
  if (builds.every(build => build.skill === 0)) return say('dps.attack');
  return say('dps.mixed');
}
