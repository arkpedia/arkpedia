import { talentOptions } from './baseTalents';
import type { Build } from './calculator';
import { moduleData } from './moduleData';
import { framesPerSecond } from './skillCasts';

// Opening hits and subsequent hits can have different damage against
// the same targets. These skills have no damage over time.
export function repeatScales(b: Build, period: number) {
  if (b.operator === 'svash2' && b.skill === 3 && period < 2 * framesPerSecond)
    return { first: 1, later: talentOptions(b, moduleData(b))?.rank ?? 1 };
  if (b.operator === 'aroma' && b.skill === 2 && b.moduleTalentActive)
    return { first: talentOptions(b, moduleData(b))?.a.damage_scale ?? 1, later: 1 };
}
