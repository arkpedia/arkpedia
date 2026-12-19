import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { additionalRamp } from './additionalRamps';
import { moduleData } from './moduleData';
import { frame, framesPerSecond as fps, type DamageRecovery } from './skillCasts';
import { say } from './strings';
import type { Calculation, Ramp } from './timelineRamps';

// These utility skills modify the operator's own ordinary attacks. The
// archive omits their non-damaging actions, so use skill_table values
// (SL1 to M3) for the Flash Shield window and Natural Deterrent debuff.
const stun = [2.5, 2.5, 2.5, 3, 3, 3, 3.5, 3.8, 4.1, 4.5];
const resReduction = [.2, .2, .2, .23, .23, .23, .26, .26, .26, .3];

export function isPersonalUtility(b: Build) {
  return b.operator === 'slbell' ? b.skill === 2
    : b.skill === 1 && ['aurora', 'brownb', 'blitz', 'mantic', 'sophia'].includes(b.operator);
}

function fragile(b: Build) {
  return (b.elite === 2 ? .30 : .15) + (b.potential >= 5 ? .03 : 0);
}

function instructorSpeed(b: Build) {
  return 2 + 2 * b.elite + (b.potential >= 5 ? 2 : 0);
}

function period(b: Build, speed: number) {
  return Math.max(1, Math.round(b.character.phases[b.elite].interval * fps * 100 / speed + 1e-9));
}

// Called on a fresh Basic result. A snapshot describes a single attack
// during the selected effect, never a separate damaging activation.
export function personalSnapshot(b: Build, target: Target, result: Calculation): void {
  if (!isPersonalUtility(b)) return;
  const gear = moduleData(b);
  const type = b.operator === 'slbell' ? 'Arts' : 'Physical';
  let raw = result.atk;
  let multiplier = 1;
  switch (b.operator) {
    case 'slbell':
      result.targetCount = Math.min(b.targetCount ?? 1, b.elite === 2 ? 2 : 1);
      target = { ...target, res: target.res * (1 - resReduction[b.rank - 1]) };
      if (b.damageCondition) multiplier += fragile(b);
      break;
    case 'sophia':
      // S1 scales the existing talent by 2.1 through 3.0. Whislash has
      // two Block unless the scenario supplies an additional point.
      result.attackSpeed += instructorSpeed(b) * (2 + b.rank / 10) * (b.extraBlock ? 1 : .5);
      if (!b.damageCondition) raw *= gear?.trait.atk_scale ?? 1.2;
      break;
    case 'blitz':
      if (!b.elite || (b.stunImmune ?? target.stunImmune)) return;
      raw *= gear?.talents[0]?.atk_scale ?? ((b.elite === 2 ? 1.6 : 1.3) + (b.potential >= 5 ? .05 : 0));
      break;
    case 'brownb': {
      // First stack applies before damage. See additionalRamp for the
      // corresponding per-hit schedule on Basic and S2.
      if (!b.elite) return;
      const gain = gear?.talents[0]?.atk ?? ((b.elite === 2 ? .05 : .03) + (b.potential >= 5 ? .01 : 0));
      raw += result.base * gain * (b.damageCondition ? 5 : 1);
      result.atk = result.sourceAtk = raw;
      if (gear?.code === 'FGT-Y' && b.moduleActive) result.attackSpeed += gear.trait.attack_speed;
      break;
    }
    default: return;
  }
  result.interval = result.attackInterval = period(b, result.attackSpeed) / fps;
  // The formula disclosure can only display one uniform, pre-mitigation
  // hit. A post-mitigation Fragile bonus or multiple victims need totals.
  result.hit = multiplier === 1 && result.targetCount === 1 ? {
    type, multiplier: raw / result.atk, beforeDefense: raw, def: target.def, res: target.res,
  } : undefined;
  result.primaryDamage = mitigate(raw, type, target) * multiplier;
  result.damage = result.damagePerHit = result.components[type] = result.primaryDamage * result.targetCount;
  result.dps = result.damage / result.attackInterval;
}

function duelist(b: Build) {
  // Stun prevents blocking. HES-X still recovers 0.2 SP/s during this
  // interval. After Stun, the selected blocking condition applies again.
  const trait = moduleData(b)?.trait.sp_recover_ratio;
  const free = trait == null ? 0 : Number((1 + trait).toFixed(6));
  const rate = b.noBlock ? free : 1;
  const rank = b.character.skills[0].ranks[b.rank - 1];
  const seconds = rank.downtime;
  // Aurora rests at exactly half as well. First frame strictly above it.
  const rest = (credit: number) => {
    const missing = rank.sp / 2 - credit;
    if (!b.elite || missing < 0) return 0;
    return rate ? (Math.floor(missing * fps / rate + 1e-8) + 1) / fps : Infinity;
  };
  return { rate, afterCastSp: seconds * (free - rate), initialPause: rest(rank.initialSp),
    downtime: seconds + rest(seconds * free) };
}

export function personalRecovery(b: Build, recovery: DamageRecovery): DamageRecovery {
  if (!isPersonalUtility(b)) return recovery;
  // Flash Shield's Stun outlasts the instant activation. The next charge
  // begins on cast, so a four-use cycle cannot drift by the Stun duration.
  if (b.operator === 'blitz') return { ...recovery, afterCastSp: stun[b.rank - 1] };
  if (b.operator !== 'aurora') return recovery;
  const { rate, afterCastSp } = duelist(b);
  return { ...recovery, rate, afterCastSp, notes: [...(recovery.notes ?? []), say(b.noBlock ? 'sp.free' : 'sp.blocking')] };
}

export function personalRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  if (!isPersonalUtility(b) || active.custom) return;
  const price = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  const basic = { period: frame(normal.attackInterval), windup: 0, stacks: 0, damage: price(normal) };
  const powered = { period: frame(active.attackInterval), windup: 0, stacks: 0, damage: price(active) };
  const duration = b.character.skills[b.skill - 1].ranks[b.rank - 1].duration;
  const steady = { cap: 0, persistent: true, keepAttackClock: true as const, skillDuration: duration };
  switch (b.operator) {
    case 'aurora': {
      const { initialPause, downtime } = duelist(b);
      return { cap: 0, persistent: true, skillDuration: duration, initialPause, downtime,
        action: () => ({ ...basic, windup: basic.period }) };
    }
    case 'brownb':
      return { cap: 0, persistent: true, action: () => basic,
        ...additionalRamp(b, target, normal, active, primaryOnly), fromDeployment: true };
    case 'mantic': {
      const talent = moduleData(b)?.talents[0];
      const delay = talent?.delay ?? (b.elite === 2 ? 5 : 6);
      const bonus = talent?.atk ?? ((b.elite === 2 ? .5 : .25) + (b.potential >= 5 ? .04 : 0));
      const opening = mitigate(normal.atk + normal.base * bonus, 'Physical', target) * (primaryOnly ? 1 : normal.targetCount);
      // Use expiry as a revealed flag. A missed attack does not postpone
      // invisibility and a fresh deployment always starts hidden after E1.
      return { cap: 0, persistent: true, fromDeployment: true, expiry: delay,
        action: ({ stacks }) => ({ ...basic, damage: !stacks && b.elite ? opening : basic.damage, stacks: 1 }) };
    }
    case 'blitz':
      return { ...steady, requiresCastTarget: true, skillDuration: stun[b.rank - 1], action: state => state.active ? powered : basic };
    case 'sophia': {
      const speed = normal.attackSpeed + (b.extraBlock ? instructorSpeed(b) : 0);
      return { ...steady, action: state => state.active ? powered : { ...powered, period: period(b, speed) } };
    }
    case 'slbell': {
      // Only the primary HP bar is tracked. Other enemies retain the
      // selected Fragile condition, as in healthGateRamp.
      const scale = fragile(b);
      const fixed = b.damageCondition ? 1 + scale : 1;
      const neighbours = primaryOnly ? 0 : (active.targetCount - 1) * fixed;
      return { ...steady, trackHp: true, action: ({ active: on, hpRatio }) => {
        const primary = hpRatio === undefined ? fixed : hpRatio < .4 - 1e-12 ? 1 + scale : 1;
        const hit = on ? active.primaryDamage / fixed : normal.primaryDamage;
        return { ...basic, damage: hit * (primary + neighbours) };
      } };
    }
  }
}
