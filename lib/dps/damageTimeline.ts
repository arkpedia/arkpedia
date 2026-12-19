import { personalRecovery } from './personalUtility';
import { utilityKind } from './utilitySkills';
import { encounterActivation } from './encounterRamps';
import { geometryActivation } from './geometryRamps';
import { hasCastTarget, rampClock, skillRamp, timelineRamp, traitCharge, type Ramp, type RampStep } from './timelineRamps';
import { executorShot, statusShot } from './ammoRamps';
import { indigoActivation } from './indigoRamp';
import { hornShots, delphineTotal } from './attackRamps';
import { repeatScales } from './activationScales';
import { secondaryTalent } from './secondaryData';
import { skillRecovery } from './skillRecovery';
import { moduleData } from './moduleData';
import { calculate, mitigate, normalize, type Build, type Target } from './calculator';
import { activationOptions, laterRank, timingFields, type ActionTiming } from './timing';
import { named, say, type ModelText } from './strings';
import type { EnemyFightPhase } from './enemyFightPhases';
import type { EnemyDefenseForm } from './enemyDefenseForms';
import { hpAt, type HealthPoint } from './survival';
import { eventCastClock, frame, framesPerSecond, planCasts, type Cast, type DamageRecovery } from './skillCasts';

export interface DamageEnemy {
  name: string;
  hp: number;
  fight?: EnemyFightPhase[];
  forms?: EnemyDefenseForm[];
  selectedForm?: string;
}

export interface DamageTargetPhase {
  start: number;
  /** The enemy form's name from its record; empty once the HP is gone (`defeated`). */
  name: string;
  defeated?: true;
  woundEnd?: number;
  restoredHp?: number;
  /** A hit at this timestamp belongs to the preceding form. */
  afterHit?: boolean;
  target: Target;
  state: 'active' | 'invulnerable' | 'wounded' | 'depleted';
}

interface HealthTrace {
  maxHp: number;
  hitInterval?: number;
  points: HealthPoint[];
}

export interface DamageTimeline {
  deploymentSkill?: boolean;
  health?: HealthTrace;
  hitInterval?: number;
  ramp?: Ramp;
  penetration?: ReturnType<typeof exusiaiPenetration>;
  attackDps: number;
  attackInterval: number;
  skill: {
    duration: number;
    dps: number;
    retreats: boolean;
    /** Finite releases, in seconds relative to the cast. Graphs may still
     * show the steady DPS rate, but HP changes only on the release. */
    releases?: { offset: number; damage: number }[];
  } | null;
  opening: { label: ModelText; damage: number; replacesAttack?: boolean } | null;
  recovery?: DamageRecovery;
  phases?: { start: number; woundEnd?: number; restoredHp?: number; afterHit?: boolean; model: DamageTimeline; state: DamageTargetPhase['state'] }[];
}

export function fullFightDamageTimeline(build: Build, phases: DamageTargetPhase[], health?: HealthTrace): DamageTimeline | null {
  if (!phases.length) return null;
  const models = new Map<string, DamageTimeline>();
  const timeline = [];
  for (const { start, target, state, afterHit, woundEnd, restoredHp } of phases) {
    const key = target.def + '/' + target.res;
    const model = models.get(key) ?? damageTimeline(build, target);
    if (!model) return null;
    models.set(key, model);
    // Other builds can finish the selected source's wounded target.
    timeline.push({ start, model, woundEnd, restoredHp, state: state === 'wounded' && !model.ramp?.wound ? 'active' as const : state, afterHit });
  }
  return { ...timeline[0].model, phases: timeline, hitInterval: health?.hitInterval, health: build.operator === 'demetr' || timeline[0].model.ramp?.trackHp ? health : undefined };
}

export function damageTimeline(
  build: Build, target: Target, active = calculate(build, target), primaryOnly = false,
): DamageTimeline | null {
  const b = normalize(build);
  const skill = b.character.skills.find(s => s.slot === b.skill);
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  const dps = active.interval ? damage / active.interval : null;
  const incantation = b.character.subclass === 'Incantation Medic';
  // A combined Reed activation has two clocks with a shared Cinder process.
  const companion = active.effects.some(e => 'key' in e.label && e.label.key.startsWith('companion.') && e.activation);
  if (b.operator === 'reed2' && b.skill === 2 && b.includeCaster) return null;
  if (b.operator === 'weedy' && (b.contacts || b.actors) || b.operator === 'nothin' && (b.contacts ?? 0) >= 2) return null;
  const utage = b.operator === 'utage' && b.skill;
  if (active.custom) return null;
  const normal = skill ? calculate({ ...b, skill: 0 }, target) : active;
  const ramp = timelineRamp(b, target, normal, active, primaryOnly);
  if (companion && !(ramp && ['kazema:2', 'tecno:2', 'dusk:3', 'bgsnow:2'].includes(b.operator + ':' + b.skill))) return null;
  if (!ramp && b.operator === 'etlchi' && b.skill === 3 && b.enemyCurrentHp) return null;
  if ((b.operator === 'ju' || b.operator === 'lolxh') && !ramp) return null;
  // Saga S1 grants only DP and leaves the ordinary attack clock unchanged.
  if (b.operator === 'saga' && b.skill === 1 && ramp) return { ramp, attackDps: normal.dps!, attackInterval: normal.attackInterval, skill: null, opening: null };
  if (!ramp?.summon && (skill?.token || b.plotSummon || active.damage <= 0 && !utage)) return null;
  if (!ramp?.summon && !ramp?.skillDuration && !ramp?.fromDeployment && !ramp?.castPackets && !(b.operator === 'mlyss' && !b.copyForm) && active.hps !== null && !incantation && !(ramp && (b.operator === 'excu2' || b.operator === 'zumama' || b.operator === 'kalts2' || utage))) return null;
  const token = ramp?.persistent && (ramp.summon || ramp.fromDeployment && utilityKind(b) === 'personal')
    && ramp.action({ active: false, stacks: ramp.initial ?? 0, hits: 0, time: 0, elapsed: 0 });
  if (ramp?.fromDeployment && token) return {
    ramp, attackDps: token.damage * framesPerSecond / token.period, attackInterval: token.period / framesPerSecond,
    skill: null, opening: null,
  };
  if (ramp?.fromDeployment) return {
    ramp, attackDps: normal.dps ?? normal.damage / normal.attackInterval, attackInterval: normal.attackInterval, skill: null, opening: null,
  };
  if (!skill) {
    if (dps === null) return null;
    return { ramp, penetration: exusiaiPenetration(b, target, active, active), attackDps: dps, attackInterval: active.attackInterval, skill: null, opening: null };
  }

  // Unsupported Hunter actions lack a magazine clock between skill windows.
  if (!ramp && b.character.subclass === 'Hunter' && skill.useArchiveAction) return null;
  const rank = laterRank(b, skill.ranks[b.rank - 1]);
  const plan = active.timing;
  // These profiles describe a snapshot (opening or full-charge attack), not
  // a constant rate throughout the activation. Keep them out of HP forecasts.
  if (!ramp && skill.useArchiveAction && (plan?.kind === 'variable' || plan?.kind === 'trigger'
    || plan?.kind === 'ammo' || plan?.releases || skill.archive?.actions[b.rank - 1]?.snapshot || rank.downtime || b.operator === 'surfer' && b.skill === 2 ||
    b.operator === 'ghost2' && b.skill === 2 || b.operator === 'nearl2' && b.skill === 2 ||
    b.operator === 'absin' && b.skill === 2 || b.operator === 'gnosis' && b.skill === 3 ||
    b.operator === 'surtr' && b.skill === 3 || b.operator === 'bgsnow' && b.skill === 1 ||
    b.character.subclass === 'Soloblade' || b.character.subclass === 'Liberator')) return null;
  const retreats = !!ramp?.retreats || b.operator === 'amiya' && b.skill === 3;
  const field = timingFields(b);
  const automatic = b.operator === 'angel' && b.skill === 3 || skill.useArchiveAction && field('auto');
  const timing = b.character.skillTiming?.[b.skill] ?? (automatic ? 'auto' : undefined);
  const nextAttack = skill.useArchiveAction && skill.archive?.actions[b.rank - 1]?.nextAttack;
  // Manual charge storage and later activations with new stats cannot
  // be forecast as repetitions of this single selected action.
  const stored = ramp?.stored ?? ramp?.idleCharge?.stored;
  const single = ramp?.deploymentSkill || ramp?.oneCast || b.operator === 'zuole' || !!utage || !ramp?.idleCharge && !stored && !ramp?.spCost && (!!activationOptions(b) && !ramp?.permanentAfterFirst || rank.charges > 1 || field('charges') > 1);
  let recovery: DamageRecovery | undefined = !retreats && !single && (skill.eventRecovery || timing || skill.manual || ramp?.idleCharge)
    && rank.sp > 0 && Number.isFinite(rank.initialSp)
    ? skillRecovery(b, target, { cost: ramp?.spCost ?? rank.sp, initial: rank.initialSp, ...(stored && { stored }), limit: rank.skill_max_trigger_time > 0 ? rank.skill_max_trigger_time : undefined,
      ...(skill.eventRecovery ?? { kind: 'time', automatic: timing === 'auto', ...(nextAttack && { nextAttack }) }) })
    : undefined;
  if (recovery) recovery = personalRecovery(b, recovery);
  if (recovery && ramp?.replaceAttack) recovery.nextAttack = true;
  const cannotAttack = !!ramp?.manualTrigger || !!ramp?.summon && !ramp.persistent || !!ramp?.idleCharge
    || b.operator === 'aglina' && b.skill === 3 || b.operator === 'iana' && b.skill === 2;
  const normalInterval = normal.interval ?? (ramp?.persistent && normal.attackInterval);
  const basic = token || (ramp?.persistent && (ramp.bombardment || ramp.keepAttackClock || ramp.castPackets && ['nightm', 'sntlla', 'orchd2', 'yato2'].includes(b.operator))
    ? ramp.action({ active: false, stacks: ramp.initial ?? 0, hits: 0, time: 0, elapsed: 0 }) : undefined);
  const attackDps = basic ? basic.damage * framesPerSecond / basic.period : !cannotAttack && normalInterval ? (primaryOnly ? normal.primaryDamage : normal.damage) / normalInterval : 0;
  const attackInterval = token ? token.period / framesPerSecond : ramp?.persistent && recovery?.kind === 'attack'
    ? ramp.action({ active: false, stacks: ramp.initial ?? 0, hits: 0, time: 0, elapsed: 0 }).period / framesPerSecond
    : !cannotAttack && (normal.damage > 0 || ramp?.persistent) ? normal.attackInterval : 0;
  if (!attackInterval && (recovery?.kind === 'attack' || recovery?.nextAttack)) return null;
  const base = { ...((utage === 2 || ramp?.deploymentSkill) && { deploymentSkill: true }), ramp, attackDps, attackInterval, recovery, penetration: exusiaiPenetration(b, target, normal, active) };
  if (!ramp?.castPackets && skill.eventRecovery?.nextAttack && active.empowered) {
    return { ...base, skill: null, opening: {
      label: named(skill.name), damage: active.empowered.hits * active.empowered.damagePerHit, replacesAttack: true,
    } };
  }
  if (ramp?.instant || !ramp?.skillDuration && active.dps === null && (['attack', 'volley', 'cast'].includes(active.damageUnit)
    || ramp?.summon && ['activation', 'detonation'].includes(active.damageUnit))) {
    return { ...base, skill: null, opening: {
      label: active.source, damage: b.operator === 'ray' && b.skill === 1 && ramp
        ? ramp.action({ active: true, stacks: ramp.initial ?? 0, hits: 0, time: 0, elapsed: 0 }).damage : damage,
      replacesAttack: skill.eventRecovery?.nextAttack ?? skill.archive?.actions[b.rank - 1]?.nextAttack,
    } };
  }
  const permanent = b.activationIndex && plan?.kind === 'unbounded' || b.operator === 'hsgma2' && b.skill === 1 && rank.duration === -1
    || skill.useArchiveAction && skill.archive?.actions[b.rank - 1]?.permanent;
  const duration = ramp?.skillDuration ?? (permanent ? Infinity : plan?.duration ? plan.duration / framesPerSecond
    : rank.duration > 0 ? rank.duration : rank.max_duration);
  if (!(duration > 0) || dps === null && !ramp?.skillDuration) return null;

  return {
    ...base,
    skill: { duration, dps: ramp?.pausesAttacks ? 0 : dps ?? 0, retreats,
      ...(!ramp && plan?.count && { releases: releaseEvents(b, target, active, plan, primaryOnly) }),
    },
    // S3 applies the ATK buff before launching the anchor. The throw uses the
    // rank's atk_scale and is separate from the attacks during the stance.
    opening: rank.amiya_opening
      ? { label: say('effect.opening'), damage: mitigate(active.base * rank.amiya_opening, 'Arts', target) * (primaryOnly ? 1 : active.openingTargets) }
      : b.operator === 'ulpia' && b.skill === 3
      ? { label: say('source.anchorThrow'), damage: mitigate(active.atk * rank.atk_scale, 'Physical', target) * (primaryOnly ? 1 : active.openingTargets) }
      : null,
  };
}

type Calculation = ReturnType<typeof calculate>;

// The static calculator prices all hits at the selected stack count. On the
// timeline the selection seeds the first shot and each hit benefits the next.
function exusiaiPenetration(b: Build, target: Target, normal: Calculation, active: Calculation) {
  if (b.operator !== 'angel' || !b.alternateModule || b.stage < 2) return;
  const talent = moduleData(b)?.talents[0];
  if (!talent?.def_penetrate_fixed || !normal.hit || !active.hit) return;
  const { def_penetrate_fixed: perHit, max_stack_cnt: cap, duration } = talent;
  const initial = Math.min(cap, Math.max(0, b.penetrationStacks ?? 0));
  function volley(stacks: number, empowered: boolean) {
    const action = empowered ? active : normal;
    let damage = 0;
    for (let i = 0; i < action.strikes; i++) {
      const def = Math.max(0, target.def - perHit * Math.min(cap, stacks + i));
      damage += mitigate(action.hit!.beforeDefense, 'Physical', { ...target, def });
    }
    return { damage, interval: action.attackInterval, stacks: Math.min(cap, stacks + action.strikes) };
  }
  return { initial, cap, perHit, duration, volley };
}

function reapIncrement(b: Build, target: Target) {
  if (b.operator !== 'cerber' || b.skill < 2 || b.stage < 2) return;
  const gear = moduleData(b);
  const reap = gear?.talents[0];
  if (!reap?.delta_atk_scale || !gear) return;
  const res = Math.max(0, target.res - (gear.trait.magic_resist_penetrate_fixed ?? 0));
  // Reap is already included at its opening scale. On S3 the follow-up
  // keeps its own RES check even though the main attack is Physical.
  const gain = reap.max_atk_scale - reap.basic_atk_scale;
  return (i: number) => mitigate(target.def * Math.min(gain, i * reap.delta_atk_scale), 'Arts', { ...target, res });
}

function releaseEvents(b: Build, target: Target, active: Calculation, timing: ActionTiming, primaryOnly: boolean) {
  const { count, first, duration, period } = timing;
  const extra = reapIncrement(b, target);
  const scales = repeatScales(b, period);
  const dot = active.periodicDamage * (primaryOnly ? 1 : active.targetCount);
  const direct = (primaryOnly ? active.primaryDamage : active.damage) - dot * (active.interval ?? 0);
  const events = Array.from({ length: count }, (_, i) => ({
    offset: (first + i * period) / framesPerSecond, damage: timing.packets
      ? timing.packets[i] / (primaryOnly ? active.targetCount : 1)
      : direct * (scales ? i ? scales.later : scales.first : 1) + (extra?.(i) ?? 0),
  }));
  if (dot > 0) {
    for (let tick = first + framesPerSecond; tick < duration; tick += framesPerSecond)
      events.push({ offset: tick / framesPerSecond, damage: dot });
  }
  // Poison stacks share a clock. The same frames are priced in the skill
  // total and replayed against the primary enemy in HP forecasts.
  for (const effect of active.effects) {
    if (!effect.activation?.frames) continue;
    for (const time of effect.activation.frames) events.push({
      offset: time / framesPerSecond, damage: effect.amount * (primaryOnly ? 1 : effect.activation.targets ?? 1),
    });
  }
  return events.sort((a, b) => a.offset - b.offset);
}

// A finite skill total is the sum of released actions and guaranteed extra
// events. Keep periodic damage on its own clock instead of summing an
// interval's worth of DoT for each attack (including the last partial one).
function releasedDamage(b: Build, target: Target, active: Calculation, timing: ActionTiming) {
  const { count, first, duration } = timing;
  const { damage, atk, targetCount } = active;
  if (b.operator === 'ray' && b.skill === 1) return damageTimeline(b, target, active)?.opening?.damage ?? damage;
  if (timing.packets) return timing.packets.reduce((sum, value) => sum + value, timing.auraDamage ?? 0);
  if (timing.overloadCount != null && timing.overloadDamage != null)
    return damage * (count - timing.overloadCount) + timing.overloadDamage * timing.overloadCount;
  if (timing.bombardments != null) {
    const shot = active.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.angel2');
    return damage * count + (shot?.amount ?? 0) * timing.bombardments;
  }
  const scales = repeatScales(b, timing.period);
  if (scales) return damage * (scales.first + (count - 1) * scales.later);
  if (timing.expectedCount != null) return damage * timing.expectedCount;
  const key = b.operator + ':' + b.skill;
  const field = timingFields(b);
  const ramp = skillRamp(b, target, active, false);
  const sum = (value: (index: number) => number) => {
    let total = 0;
    for (let i = 0; i < count; i++) total += value(i);
    return total;
  };
  switch (key) {
    case 'ash:2': case 'aurora:2': {
      const shot = statusShot(b, target, active);
      return sum(i => shot((timing.first + i * timing.period) / framesPerSecond, i % 3 === 2));
    }
    case 'gnosis:3': {
      if (b.gnosisStatus && b.gnosisStatus !== 'auto') break;
      // A fresh enemy takes Cold damage on the first hit. Use the same
      // module, talents and defense pipeline as the explicit Cold scenario.
      return calculate({ ...b, gnosisStatus: 'cold' }, target).damage + (count - 1) * damage;
    }
    case 'cerber:2': case 'cerber:3': {
      const extra = reapIncrement(b, target);
      return count * damage + (extra ? sum(extra) : 0);
    }
    case 'hamoni:2':
      return count * (damage - active.periodicDamage * active.attackInterval * targetCount)
        + Math.floor(duration / framesPerSecond) * active.periodicDamage * targetCount;
    case 'nearl2:2': case 'nearl2:3': case 'dminon:3': {
      const label = key === 'dminon:3' ? 'extra.event.dminon' : key === 'nearl2:2' ? 'extra.event.nearl2' : 'extra.event.sun';
      const event = active.effects.find(e => 'key' in e.label && e.label.key === label);
      return count * damage + (event?.amount ?? 0) * (key === 'dminon:3' ? Math.floor(duration / framesPerSecond) * targetCount : 1);
    }
    case 'horn:3': {
      const { early, late, change } = hornShots(target, active, timing, false);
      const opening = Math.min(count, change / timing.period);
      return early * opening + late * (count - opening);
    }
    case 'delphn:2': return delphineTotal(b, target, timing);
    case 'iana:2': {
      if (!b.contacts) break;
      const a = secondaryTalent(b, 0);
      return sum(i => damage * (first + i * timing.period < frame(a['weak[limit]']) ? a.damage_scale : 1));
    }
    case 'puzzle:2': {
      const tick = mitigate(atk * field('dot'), 'Arts', target);
      let total = active.components.Physical * count;
      // One shared DoT clock. Reapplying adds a stack and does not advance
      // the next tick. Each stack lasts longer than this skill window.
      for (let age = framesPerSecond; age < duration - first; age += framesPerSecond) {
        const stacks = Math.min(count, 1 + Math.floor(age / timing.period), field('cap'));
        total += stacks * tick;
      }
      return total;
    }
    case 'excu2:1': case 'excu2:2': case 'excu2:3':
      return sum(executorShot(b, target, active, false));
  }
  if (ramp) {
    let stacks = ramp.initial ?? 0;
    return sum(i => {
      const elapsed = (timing.releases?.[i] ?? first + i * timing.period) / framesPerSecond;
      const hit = ramp.action({ active: true, hits: i, stacks, time: elapsed, elapsed });
      stacks = hit.stacks;
      return hit.damage;
    });
  }
  if (!active.periodicDamage || !active.interval) return count * damage;
  const dot = active.periodicDamage * targetCount;
  const direct = damage - dot * active.interval;
  return count * direct + dot * Math.floor(Math.max(0, duration - first - 1) / framesPerSecond);
}

/** Total modeled output for one activation. Permanent stances and effects
 * without a supported activation window have no finite total. */
export function damagePerActivation(build: Build, target: Target, active: ReturnType<typeof calculate>) {
  // Normal attacks during a utility skill do not become a skill packet.
  if (utilityKind(build)) return null;
  const timing = active.timing;
  if ((build.operator === 'catap2' && build.skill === 1 || build.operator === 'clemnt' && build.skill === 3) && !active.custom && !build.plotSummon)
    return encounterActivation(normalize(build), target, active);
  if (build.skill && ['orchd2', 'sntlla', 'nightm', 'yato2'].includes(build.operator) && !active.custom && !build.plotSummon) {
    const expected = geometryActivation(normalize(build), target, active);
    if (expected !== undefined) return expected;
  }
  if (build.operator === 'indigo' && build.skill) {
    const expected = indigoActivation(build, target, active);
    if (expected !== undefined) return expected;
  }
  if (timing) {
    if (build.operator === 'lemuen' && build.skill === 3 && active.targetCount === 1 && timing.ammo && !active.custom && !build.plotSummon)
      return active.damage * timing.ammo;
    if (active.damage <= 0 || !timing.count || active.custom || build.plotSummon) return null;
    const extra = active.effects.reduce((total, { activation, amount, type }) =>
      !activation || type === 'Injury' ? total : total + amount * (activation.count ?? 1) * (activation.targets ?? 1), 0);
    return releasedDamage(normalize(build), target, active, timing) + extra;
  }
  const model = damageTimeline(build, target, active);
  if (!model) return null;
  if (model.ramp?.manualTrigger) return null;
  if (model.ramp?.summon) return model.ramp.summonTotal ?? null;
  if (model.ramp?.fromDeployment) {
    if (build.operator !== 'phatom' || !build.skill) return null;
    // Phantom's S2 expenditure is finite even though ordinary attacks continue.
    const { cap, action } = model.ramp;
    let total = 0;
    for (let hits = 0; hits < cap; hits++)
      total += action({ active: false, hits, stacks: cap - hits, time: 0, elapsed: 0 }).damage;
    return total;
  }
  if (!model.skill) return model.opening?.damage ?? null;
  if (model.ramp?.reactive?.only) return null;
  if (!Number.isFinite(model.skill.duration)) return null;
  if (model.ramp?.aura && build.operator === 'cairn') return Math.floor(model.skill.duration) * model.ramp.aura;
  if (model.ramp && build.operator === 'skadi') {
    const { period, windup, damage } = model.ramp.action({ active: true, stacks: 0, hits: 0, time: 0, elapsed: 0 });
    return Math.max(0, Math.ceil((frame(model.skill.duration) - windup) / period)) * damage;
  }
  return model.skill.dps * model.skill.duration + (model.opening?.damage ?? 0);
}

function damageEventClock(timeline: DamageTimeline, start: number, repeat: boolean, hitInterval: number) {
  const recovery = timeline.recovery;
  if (!repeat && timeline.ramp?.persistent && timeline.ramp.ammoCap && timeline.recovery?.nextAttack)
    return eventCastClock({ kind: 'time', cost: 0, initial: 0, automatic: false, nextAttack: true, limit: 1 },
      start, 0, timeline.attackInterval, hitInterval);
  if (timeline.ramp?.bombardment || timeline.ramp?.ammoCap && timeline.ramp.maxAttacks || timeline.ramp?.reactive?.endDelay !== undefined) {
    const charge: DamageRecovery = repeat && recovery ? recovery
      : { kind: 'time', cost: 0, initial: 0, automatic: false, limit: 1 };
    return eventCastClock(charge, start, timeline.skill!.duration, timeline.attackInterval, hitInterval, timeline.ramp.repeatDuration);
  }
  return repeat && recovery && (recovery.kind !== 'time' || recovery.nextAttack || recovery.attackBonus)
    ? eventCastClock(recovery, start, timeline.skill?.duration ?? 0, timeline.attackInterval, hitInterval)
    : undefined;
}

export function damageCasts(timeline: DamageTimeline, start: number, duration: number, repeat = false, hitInterval = timeline.hitInterval ?? 0): Cast[] {
  if (!timeline.opening && !timeline.skill) return [];
  if (timeline.deploymentSkill) return [{ start: 0, end: timeline.skill?.duration ?? 0 }];
  if (!repeat && timeline.recovery?.stored && timeline.skill) {
    const cycle = timeline.recovery;
    const banked = cycle.initial + start * (cycle.rate ?? 1) >= 2 * cycle.cost;
    return [{ start, end: start + timeline.skill.duration, ...(banked && { banked }) }];
  }
  if ((!repeat || !timeline.recovery) && !timeline.phases && !timeline.ramp?.reactive && !timeline.ramp?.ammoCap) return [{ start, end: start + (timeline.skill?.duration ?? 0) }];
  const clock = damageEventClock(timeline, start, repeat, hitInterval);
  if (clock) {
    const ramp = timeline.ramp;
    const live = ramp && (ramp.persistent || ramp.ammoCap) ? rampClock(ramp, clock.casts, clock.extend, hitInterval, timeline.phases) : undefined;
    const basicShot = () => ramp?.persistent ? live?.basicShot : undefined;
    const phases = timeline.phases ?? [{ start: 0, state: 'active', model: timeline }];
    for (const [i, phase] of phases.entries()) {
      const active = phase.state === 'active';
      const end = Math.min(duration, phases[i + 1]?.start ?? duration);
      let time = phase.start;
      while (time < end) {
        const charge = active || clock.timed ? clock.next(time, basicShot()) : Infinity;
        time = Math.min(charge, live?.next ?? Infinity);
        // HP includes a release on the final chart frame. A phase boundary
        // that follows a damaging shot also belongs to the preceding form.
        const inclusive = phases[i + 1]?.afterHit || (end === duration && phases[i + 1]?.start !== end);
        if (time > end || (time === end && !(inclusive && (live?.next === time || timeline.penetration)))) break;
        if (charge === time) clock.advance(time, basicShot());
        if (live?.next === time) live.advance(time, phase.model.ramp!, active);
      }
    }
    return clock.casts;
  }
  if (!repeat || !timeline.recovery) return [{ start, end: start + (timeline.skill?.duration ?? 0) }];
  return planCasts(timeline.recovery.automatic ? 0 : start, timeline.skill?.duration ?? 0, frame(duration) - 1, timeline.recovery, timeline.ramp?.permanentAfterFirst)
    .map(cast => ({ ...cast, start: cast.start / framesPerSecond, end: cast.end / framesPerSecond }));
}

export function openingWindow(timeline: DamageTimeline) {
  return timeline.opening?.replacesAttack && timeline.attackInterval > 0 ? Math.min(1, timeline.attackInterval) : 1;
}

function openingBonus(timeline: DamageTimeline) {
  const opening = timeline.opening;
  if (!opening) return 0;
  return opening.damage - (opening.replacesAttack ? timeline.attackDps * timeline.attackInterval : 0);
}

// Use one clock for the HP forecast and the graph. Shots within a volley
// resolve in order at one timestamp. A timed skill changes the next attack's
// payload without cancelling an attack already on cooldown.
function penetrationClock(timeline: DamageTimeline, casts: readonly Cast[]) {
  const ramp = timeline.penetration;
  if (!ramp) return;
  let stacks = ramp.initial;
  let expires = ramp.duration;
  let next = ramp.volley(stacks, !!timeline.skill && casts[0]?.start === 0).interval;
  // A manually placed S1 volley replaces the next normal. Repeating S1
  // is already on the attack clock, including when charged during the fight.
  function schedule(time: number) {
    if (timeline.opening) next = Math.min(next, casts.find(c => c.start > time)?.start ?? Infinity);
  }
  schedule(-1);
  return {
    get next() { return next; },
    get expires() { return expires; },
    fire(model: DamageTimeline, active: boolean) {
      const time = next;
      const cast = casts.findLast(c => c.start <= time);
      const opening = !!model.opening && cast?.start === time;
      const volley = model.penetration!.volley(time >= expires ? 0 : stacks, opening || !!cast && time < cast.end);
      next = (frame(time) + frame(volley.interval)) / framesPerSecond;
      schedule(time);
      if (!active) return;
      stacks = volley.stacks;
      expires = time + ramp.duration;
      return { time, stacks, damage: volley.damage, opening };
    },
  };
}

type TimelineStep = Pick<RampStep, 'time' | 'stacks'> & Partial<RampStep>;

export function timelineSteps(timeline: DamageTimeline, casts: readonly Cast[], duration: number): TimelineStep[] | undefined {
  if (timeline.ramp) {
    const live = rampClock(timeline.ramp, casts, undefined, timeline.hitInterval, timeline.phases);
    const steps = [live.now(0)];
    const health = timeline.health;
    let point = 0;
    while (live.next <= duration) {
      const time = live.next;
      const phase = timeline.phases?.findLast(p => p.afterHit ? p.start < time : p.start <= time);
      // The first point on an impact frame precedes its damage. Between
      // releases, another HP source may be dealing continuous damage.
      let hpRatio: number | undefined;
      if (health) {
        while (point < health.points.length && health.points[point].time < time) point++;
        const next = health.points[point];
        // A revival can share the timestamp with a release. Restoration
        // precedes that release unless the hit itself changed the form.
        const hp = phase?.start === time && phase.restoredHp !== undefined ? phase.restoredHp
          : next?.time === time ? next.hp : hpAt(health.points, time);
        hpRatio = hp / health.maxHp;
      }
      const step = live.advance(time, phase?.model.ramp ?? timeline.ramp, !phase || phase.state === 'active',
        hpRatio, health?.maxHp);
      const last = steps.at(-1)!;
      if (step.queued !== last.queued || step.dotStacks !== last.dotStacks || step.packetDamage || step.lastEnd !== last.lastEnd || step.chargeStart !== last.chargeStart || step.castIndex !== last.castIndex || step.selfHp !== last.selfHp
          || step.stacks !== last.stacks || step.droneLock !== last.droneLock || step.ammo !== last.ammo || step.finishDamage || step.reactionDamage || step.period !== last.period || step.openingDamage !== undefined
          || timeline.ramp.keepCycleAfter || timeline.ramp.perSecond || timeline.ramp.changeAt || timeline.ramp.delay || step.hits === timeline.ramp.maxAttacks || (step.hits <= 2 && step.hits !== last.hits)) steps.push(step);
    }
    // Idle Liberators reflect damage using their growing attack power,
    // including on seconds between enemy hits.
    if (timeline.ramp.idleCharge && timeline.ramp.reactive && timeline.hitInterval) {
      const extras: TimelineStep[] = [];
      for (const start of [0, ...casts.map(c => c.end)]) {
        for (let i = 1; i <= timeline.ramp.idleCharge.duration && start + i <= duration; i++) {
          const time = start + i;
          if (casts.some(c => c.start <= time && time < c.end)) break;
          const prior = stepAt(steps, time);
          if (prior.time < time) extras.push({ ...prior, time });
        }
      }
      return [...steps, ...extras].sort((a, b) => a.time - b.time);
    }
    return steps;
  }
  const clock = penetrationClock(timeline, casts);
  if (!clock) return;
  const steps: TimelineStep[] = [{ time: 0, stacks: timeline.penetration!.initial }];
  while (clock.next <= duration) {
    const phase = timeline.phases?.findLast(p => p.afterHit ? p.start < clock.next : p.start <= clock.next);
    if (steps.at(-1)!.stacks && clock.expires <= clock.next)
      steps.push({ time: clock.expires, stacks: 0 });
    const hit = clock.fire(phase?.model ?? timeline, !phase || phase.state === 'active');
    if (hit && (hit.stacks !== steps.at(-1)!.stacks || hit.opening))
      steps.push({ time: hit.time, stacks: hit.stacks, openingDamage: hit.opening ? hit.damage : undefined });
  }
  if (steps.at(-1)!.stacks && clock.expires <= duration) steps.push({ time: clock.expires, stacks: 0 });
  return steps;
}

function stepIndexAt(steps: TimelineStep[], time: number) {
  let lo = 0, hi = steps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function stepAt(steps: TimelineStep[], time: number) {
  return steps[stepIndexAt(steps, time)];
}

// Probability-weighted hits can arrive on many adjacent frames. Inspect
// only the trailing second instead of rescanning the fight for each point.
function recentHits(steps: TimelineStep[], time: number, field: 'finishDamage' | 'packetDamage') {
  let sum = 0;
  for (let i = stepIndexAt(steps, time); i >= 0 && time + 1e-8 < steps[i].time + 1; i--)
    sum += steps[i][field] ?? 0;
  return sum;
}

export function damageAtTime(timeline: DamageTimeline, time: number, casts: readonly Cast[] | number, steps?: TimelineStep[]) {
  const phase = timeline.phases?.filter(phase => phase.start <= time).at(-1);
  const invulnerable = phase?.state === 'invulnerable';
  const depleted = phase?.state === 'depleted';
  const wounded = phase?.state === 'wounded';
  const model = phase?.model ?? timeline;
  if (timeline.ramp?.bombardment && typeof casts === 'number') casts = damageCasts(timeline, casts, time + 1 / framesPerSecond);
  if (timeline.deploymentSkill && typeof casts === 'number') casts = 0;
  const cast = typeof casts === 'number'
    ? time >= casts ? { start: casts, end: casts + (model.skill?.duration ?? 0) } : undefined
    : casts.findLast(cast => cast.start <= time);
  const skill = model.skill;
  const skillActive = !!skill && !!cast && time < cast.end
    && (!model.ramp?.requiresCastTarget || hasCastTarget(cast.start, time, timeline.phases));
  const openingSummon = !!model.ramp?.summon && !!model.opening && !!cast && time < cast.start + openingWindow(model);
  const paused = !!model.ramp?.pausesAttacks && skillActive || !cast && time < (model.ramp?.initialPause ?? 0)
    || !openingSummon && !!cast && !!model.ramp?.downtime && time >= cast.end && time < cast.end + model.ramp.downtime;
  const retreated = !openingSummon && (!!skill?.retreats || model.ramp?.downtime === Infinity && model.ramp.initialPause === undefined) && !!cast && time >= cast.end;
  const ramp = model.penetration;
  const trace = steps ?? ((ramp || model.ramp) && timelineSteps(timeline, typeof casts === 'number'
    ? damageCasts(timeline, casts, time) : casts, time));
  const state = trace && stepAt(trace, time);
  const live = model.ramp;
  const stacks = state?.stacks ?? 0;
  const health = timeline.health;
  const chargeTime = live && traitCharge(live, skillActive ? cast.start : time, state?.chargeStart);
  const laterAmmo = state?.castIndex && live?.ammoAfterFirst;
  const selfMax = live?.self?.atTime && (!skillActive || frame(time - cast.start) < frame(live.delay ?? 0))
    ? live.self.initial : live?.self?.max;
  const selfHp = skillActive && live?.self?.atTime ? live.self.atTime(time - cast.start) : state?.selfHp;
  const action = live && !retreated && (live.persistent || skillActive) ? live.action({
    active: skillActive, queued: state?.queued, chargeTime, castIndex: state?.castIndex, selfHp, lastEnd: state?.lastEnd, stacks, hits: state?.hits ?? 0, time, ammo: state?.ammo,
    lastReload: state?.lastReload, droneLock: state?.droneLock,
    hpRatio: health && hpAt(health.points, time) / health.maxHp, maxHp: health?.maxHp, elapsed: skillActive ? time - cast.start : 0,
  }) : undefined;
  const reactive = live?.reactive;
  const response = reactive && (reactive.when === 'always' || (reactive.when === 'active') === skillActive) ? reactive : undefined;
  const only = !!response?.only;
  const hitPeriod = timeline.hitInterval ? Math.max(1, frame(timeline.hitInterval)) : 0;
  const cooldown = response?.useAction ? action?.period ?? 0 : frame(response?.cooldown ?? 0);
  const reactionInterval = hitPeriod ? Math.max(1, Math.ceil(cooldown / hitPeriod)) * hitPeriod / framesPerSecond : 0;
  const interval = only ? reactionInterval : action ? (live?.gainEvery || live?.keepAttackClock ? action.period : state?.period || action.period) / framesPerSecond : model.attackInterval;
  const progress = live && !paused && (action || stacks || live.idleCharge) ? {
    chargeTime, selfHp, selfMax, ammoCap: laterAmmo || live.ammoCap, stacks, ammo: state?.ammo, reload: action?.reload, cap: skillActive ? live.cap : live.basicCap ?? live.cap,
    ignore: live.penetration && 100 * stacks * live.penetration, interval } : undefined;
  const volley = ramp?.volley(stacks, skillActive);
  let openingDamage = 0;
  let openingDps = 0;
  if (!live?.castPackets && !invulnerable && !depleted && cast && time < cast.start + openingWindow(timeline)) {
    const openingPhase = timeline.phases?.findLast(phase => phase.start <= cast.start);
    if (!openingPhase || openingPhase.state === 'active') {
      const openingModel = openingPhase?.model ?? timeline;
      if (trace && model.opening) {
        openingDamage = trace.find(step => step.time === cast.start && step.openingDamage)?.openingDamage ?? 0;
        openingDps = openingSummon ? 0 : (openingDamage - ((volley ?? action)?.damage ?? 0)) / openingWindow(model);
      } else {
        openingDamage = openingModel.opening?.damage ?? 0;
        openingDps = openingBonus(openingModel) / openingWindow(openingModel);
      }
    }
  }
  const reactionDamage = reactive?.once && trace?.findLast(s => s.time <= time && s.reactionDamage && time < s.time + 1)?.reactionDamage;
  const reactionRate = response && !response.once && reactionInterval ? (response.useAction ? action?.damage ?? 0
    : response.damage?.({ active: skillActive, stacks, hits: state?.hits ?? 0, chargeTime, time, elapsed: skillActive ? time - cast.start : 0 }) ?? 0) / reactionInterval : 0;
  const replacing = !!live?.replaceAttack && !!cast && time < cast.start + openingWindow(model);
  const dps = replacing || action && !interval ? 0 : openingSummon ? openingDamage / openingWindow(model) : only ? 0 : volley ? volley.damage / volley.interval : action ? action.damage / interval : skillActive ? skill.dps : model.attackDps;
  // A closing packet is plotted over one second, like an opening hit.
  // HP changes at the exact impact frame, including the last chart frame.
  const finishDamage = live?.finishSequence
    ? trace && recentHits(trace, time, 'finishDamage')
    : (live?.closingDamage || live?.finishDamage) && trace?.findLast(s => s.time <= time && s.finishDamage && time < s.time + 1)?.finishDamage;
  const packetDamage = live && (live.castPackets || live.deploymentPackets || live.indigo || live.bombardment || live.wound) && trace
    ? recentHits(trace, time, 'packetDamage') : 0;
  const dot = live?.skillDot;
  const tick = dot?.atHp?.(health && hpAt(health.points, time) / health.maxHp) ?? dot?.damage;
  const dotDps = dot ? (state?.dotStacks ?? 0) * (skillActive ? tick! : dot.basic ?? dot.damage) : 0;
  const rate = wounded || invulnerable || depleted || retreated || paused || (skillActive && live?.maxAttacks && state?.hits === (laterAmmo || live.maxAttacks)) ? 0 : dps + dotDps + reactionRate + openingDps + stacks * (live?.dot ?? 0) + (skillActive ? live?.aura ?? 0 : 0);
  const penetration = ramp && { stacks, cap: ramp.cap, ignore: stacks * ramp.perHit };
  return { progress, penetration, wounded, woundEnd: phase?.woundEnd, waiting: state?.queued && action?.damage === 0, paused, packetDamage, finishDamage, reactionDamage, reacting: only, dps: Math.max(0, (live?.wound?.aimed && packetDamage ? 0 : rate) + (invulnerable || depleted || wounded ? 0 : packetDamage + (finishDamage ?? 0) + (reactionDamage || 0))), skillActive, openingDamage, openingDps, retreated, invulnerable, depleted };
}

export function simulateEnemyHp({
  build, target, maxHp, fight, activation, duration, manual, repeat = false, hitInterval = 0,
}: {
  build: Build;
  target: Target;
  maxHp: number;
  fight?: EnemyFightPhase[];
  activation: number;
  duration: number;
  manual?: number;
  repeat?: boolean;
  hitInterval?: number;
}) {
  const frames = fight ?? [{ name: '', def: target.def, res: target.res }];
  const timingModel = damageTimeline(build, target, undefined, true);
  if (!timingModel) return null;
  const clock = damageEventClock(timingModel, activation, repeat, hitInterval);
  const casts = clock?.casts ?? damageCasts(timingModel, activation, duration, repeat, hitInterval);
  const penetration = penetrationClock(timingModel, casts);
  const phases: DamageTargetPhase[] = [];
  const live = timingModel.ramp && rampClock(timingModel.ramp, casts, clock?.extend, hitInterval, phases);
  const basicShot = () => timingModel.ramp?.persistent ? live?.basicShot : undefined;
  const boundaries = [...new Set(casts.flatMap(cast => [cast.start, cast.end]))].sort((a, b) => a - b);
  const openingHits = new Map<number, number>();
  const hpPoints: HealthPoint[] = [{ time: 0, hp: maxHp }];
  let time = 0;
  let hp = maxHp;
  let defeatedAt: number | undefined;
  let woundedUntil = Infinity, execution = Infinity;
  let lastRelease = -Infinity;
  let lastHit = -Infinity;

  for (const [index, form] of frames.entries()) {
    const phaseTarget = { ...target, def: form.def, res: form.res };
    const model = damageTimeline(build, phaseTarget, undefined, true);
    if (!model) return null;
    const state = form.invulnerable ? 'invulnerable' : 'active';
    if (form.restore !== undefined) woundedUntil = execution = Infinity;
    phases.push({ start: time, name: form.name, target: phaseTarget,
      ...(woundedUntil !== Infinity && { woundEnd: woundedUntil }),
      ...(form.restore !== undefined && { restoredHp: maxHp * form.restore }),
      state: state === 'active' && woundedUntil !== Infinity ? 'wounded' : state, afterHit: lastHit === time });
    if (form.restore !== undefined) {
      hp = maxHp * form.restore;
      hpPoints.push({ time, hp });
    }
    const deadline = index === 0 && manual !== undefined && form.ends
      ? manual : form.ends && 'duration' in form.ends
        ? Math.round((time + form.ends.duration) * 1e9) / 1e9
        : Infinity;
    const hasNext = index < frames.length - 1;
    const threshold = deadline === Infinity && form.ends && 'hpRatio' in form.ends
      ? maxHp * form.ends.hpRatio : 0;
    const limit = Math.min(deadline, duration);
    // Integrate constant rates between cast boundaries, applying each opening hit once.
    while (time < limit || (time === duration && (penetration?.next === time || live?.next === time || woundedUntil === time || execution === time) && time < deadline)) {
      // Saga S2 leaves a target-owned check. The target can already
      // be wounded, be wounded by the slash, or become wounded before
      // the check. Natural death grants no SP. A final execution ends
      // this target's trace, so no subsequent kill refund is forecast.
      if (time === execution) {
        execution = Infinity;
        if (woundedUntil !== Infinity) woundedUntil = time;
      }
      if (time === woundedUntil) {
        hpPoints.push({ time, hp });
        hp = 0;
        hpPoints.push({ time, hp });
        woundedUntil = Infinity;
      }
      // Auto Recovery keeps running through a zero-HP revival. If a timed
      // cast is due during it, consume that boundary even with no target.
      const canCharge = clock?.timed || state === 'active' && hp > threshold;
      if (clock && canCharge && clock.next(time, basicShot()) === time) {
        const count = casts.length;
        clock.advance(time, basicShot());
        if (casts.length !== count && hpPoints.at(-1)?.time !== time) hpPoints.push({ time, hp });
      }
      const cast = casts.at(-1);
      const startsNow = clock ? cast?.start === time : casts.some(entry => entry.start === time);
      if (penetration?.next === time) {
        const volley = penetration.fire(model, state === 'active' && hp > threshold);
        if (volley) {
          lastHit = time;
          hpPoints.push({ time, hp });
          hp = Math.max(0, hp - volley.damage);
          hpPoints.push({ time, hp });
        }
        if (startsNow && model.opening) openingHits.set(time, volley?.damage ?? 0);
      }
      if (live?.next === time) {
        const event = live.advance(time, model.ramp!, state === 'active' && woundedUntil === Infinity && hp > threshold,
          hp / maxHp, maxHp, state === 'active' && woundedUntil !== Infinity);
        if (event.execute) execution = (frame(time) + 21) / framesPerSecond;
        if (event.damage) {
          lastHit = time;
          hpPoints.push({ time, hp });
          hp = Math.max(0, hp - event.damage);
          // Ju and Luo Xiaohei cannot finish a Critically Wounded enemy.
          // Natural death ten seconds later grants no killer SP.
          if (model.ramp?.wound && hp <= 1) {
            hp = 1;
            woundedUntil = Math.min(time + 10, execution);
            phases.push({ start: time, name: form.name, target: phaseTarget, state: 'wounded', woundEnd: woundedUntil, afterHit: true });
          }
          hpPoints.push({ time, hp });
        }
        if (event.execute && execution < woundedUntil && woundedUntil !== Infinity) {
          woundedUntil = execution;
          phases.push({ start: time, name: form.name, target: phaseTarget, state: 'wounded', woundEnd: woundedUntil });
        }
        if (event.openingDamage !== undefined) openingHits.set(time, event.openingDamage);
      }
      if (!penetration && !live && model.opening && startsNow && !openingHits.has(time)
        && (state !== 'active' || hp > threshold)) {
        openingHits.set(time, state === 'active' ? model.opening.damage : 0);
        if (state === 'active') hp = Math.max(0, Math.min(maxHp, hp - openingBonus(model)));
        hpPoints.push({ time, hp });
      }
      const current = casts.findLast(entry => entry.start <= time && entry.end > time);
      let nextRelease = penetration?.next ?? live?.next ?? Infinity;
      if (current && model.skill?.releases) {
        const elapsed = time - current.start;
        for (const event of model.skill.releases) {
          if (event.offset < elapsed - 1e-8) continue;
          if (event.offset > elapsed + 1e-8) {
            nextRelease = current.start + event.offset;
            break;
          }
          if (time === lastRelease || state !== 'active' || hp <= threshold) continue;
          hpPoints.push({ time, hp });
          hp = Math.max(0, hp - event.damage);
          hpPoints.push({ time, hp });
        }
        // A form transition at this instant must not consume the same shot twice.
        lastRelease = time;
      }
      if (state === 'active' && hp <= threshold) {
        if (!hasNext) defeatedAt = time;
        if (deadline === Infinity) break;
        phases.push({ start: time, name: form.name, target: phaseTarget, state: 'depleted', afterHit: lastHit === time });
        while (penetration && penetration.next < limit) penetration.fire(model, false);
        while (live && live.next < limit) live.advance(live.next, model.ramp!, false);
        time = limit;
        hpPoints.push({ time, hp });
        break;
      }
      const sample = !penetration && !live && damageAtTime(model, time, casts);
      const rate = live && !model.ramp!.persistent && !current && state === 'active' ? model.attackDps
        : sample && state === 'active' ? (sample.retreated ? 0 : sample.skillActive ? model.skill!.releases ? 0 : model.skill!.dps : model.attackDps) : 0;
      const boundary = clock
        ? Math.min(canCharge ? clock.next(time, basicShot()) : Infinity, cast && cast.end > time ? cast.end : Infinity)
        : boundaries.find(boundary => boundary > time) ?? Infinity;
      const next = Math.min(limit, boundary, nextRelease, woundedUntil, execution);
      const reachesThreshold = rate > 0 && (hp - threshold) / rate <= next - time;
      if (reachesThreshold) {
        time += (hp - threshold) / rate;
        hp = threshold;
      } else {
        hp = Math.max(0, hp - rate * (next - time));
        time = next;
      }
      // Charging events leave the DPS unchanged and need no additional chart points.
      if (!clock || reachesThreshold || time === limit || time === cast?.end) hpPoints.push({ time, hp });
    }
    if (!hasNext && hp === 0 && defeatedAt === undefined) defeatedAt = time;
    if (defeatedAt !== undefined) {
      phases.push({ start: defeatedAt, name: '', defeated: true, target: phaseTarget, state: 'depleted', afterHit: lastHit === time });
      break;
    }
    const phaseEnded = deadline === Infinity ? state === 'active' && hp <= threshold : time >= deadline;
    if (!phaseEnded) break;
    if (index === 0 && manual !== undefined && form.ends && 'hpRatio' in form.ends && form.ends.hpRatio === 0 && hp > 0) {
      hp = 0;
      hpPoints.push({ time, hp });
    }
  }
  if (time < duration) hpPoints.push({ time: duration, hp });
  return { points: hpPoints, phases, casts, hitInterval, openingHits, openingDamage: openingHits.get(casts[0]?.start ?? Infinity), defeatedAt, maxHp };
}
