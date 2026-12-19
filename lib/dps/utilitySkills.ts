import { isPersonalUtility } from './personalUtility';
import type { Build } from './calculator';
import { frame } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// These skills have no direct damage action. Limit fallback to reviewed
// slots rather than silently turning future unknown actions into attacks.
const pauses = new Set([
  'bison:2', 'cathy:2', 'chilc:1', 'skgoat:2', 'elysm:1', 'elysm:2',
  'zebra:2', 'jcinta:1', 'myrtle:1', 'robrta:2', 'sleach:1', 'wanqin:1',
]);
const continues = new Set([
  'glaze:1', 'beagle:1', 'bison:1', 'bubble:1', 'cement:2', 'chiave:1',
  'closur:1', 'blackd:1', 'blackd:2', 'moeshd:1', 'snakek:1', 'deepcl:2',
  'fang:1', 'grani:1', 'gravel:1', 'gravel:2', 'rfalcn:1', 'liskam:1',
  'mgllan:1', 'makiri:1', 'yak:2', 'mudrok:1', 'phatom:1', 'buildr:1',
  'scave:1', 'yuki:1', 'siege:1', 'svash2:1', 'swire:1', 'texas:1',
  'vrdant:1', 'branch:1', 'mortis:1', 'headbr:1',
]);

export function utilityKind(b: Build): 'pause' | 'continue' | 'personal' | undefined {
  if (!b.skill) return;
  const key = b.operator + ':' + b.skill;
  if (pauses.has(key)) return 'pause';
  if (continues.has(key)) return 'continue';
  if (isPersonalUtility(b)) return 'personal';
}

// Continuous contact with the same target. Preserve the attack already
// in progress across non-interrupting buffs. A channel instead consumes the
// whole window, then the next ordinary hit takes one full attack interval.
export function utilityRamp(b: Build, normal: Calculation, primaryOnly: boolean): Ramp | undefined {
  const kind = utilityKind(b);
  if (!kind || kind === 'personal') return;
  const rank = b.character.skills.find(skill => skill.slot === b.skill)!.ranks[b.rank - 1];
  const pause = kind === 'pause';
  const period = frame(normal.attackInterval);
  const damage = primaryOnly ? normal.primaryDamage : normal.damage;
  return {
    cap: 0, persistent: true,
    ...(rank.duration > 0 ? { skillDuration: rank.duration } : { fromDeployment: true }),
    ...(pause ? { pausesAttacks: true, finishChargingAttack: b.operator === 'chilc' } : { keepAttackClock: true }),
    action: ({ active }) => ({
      stacks: 0, windup: 0, period: pause && active ? 0 : period, damage: pause && active ? 0 : damage,
    }),
  };
}
