import { talentOptions } from './baseTalents';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { skillRecovery } from './skillRecovery';
import { moduleData } from './modules';
import { calculate, mitigate, normalize, type Build, type Target } from './calculator';
import { activationOptions, laterRank, timingFields, type ActionTiming } from './timing';
import { named, say, type ModelText } from './strings';
import type { EnemyFightPhase } from './enemyFightPhases';
import type { EnemyDefenseForm } from './enemyDefenseForms';
import type { HealthPoint } from './survival';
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
  target: Target;
  state: 'active' | 'invulnerable' | 'depleted';
}

export interface DamageTimeline {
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
  phases?: { start: number; model: DamageTimeline; state: DamageTargetPhase['state'] }[];
}

export function fullFightDamageTimeline(build: Build, phases: DamageTargetPhase[]): DamageTimeline | null {
  if (!phases.length) return null;
  const models = new Map<string, DamageTimeline>();
  const timeline = [];
  for (const { start, target, state } of phases) {
    const key = target.def + '/' + target.res;
    const model = models.get(key) ?? damageTimeline(build, target);
    if (!model) return null;
    models.set(key, model);
    timeline.push({ start, model, state });
  }
  return { ...timeline[0].model, phases: timeline };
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
  if (active.effects.some(e => 'key' in e.label && e.label.key.startsWith('companion.') && e.activation)) return null;
  if (b.operator === 'reed2' && b.skill === 2 && b.includeCaster) return null;
  if (b.operator === 'etlchi' && b.skill === 3 && b.enemyCurrentHp) return null;
  if (b.operator === 'weedy' && (b.contacts || b.actors) || b.operator === 'nothin' && (b.contacts ?? 0) >= 2) return null;
  if (active.custom || skill?.token || b.plotSummon || (active.hps !== null && !incantation) || active.damage <= 0) return null;
  if (!skill) {
    if (dps === null) return null;
    return { attackDps: dps, attackInterval: active.attackInterval, skill: null, opening: null };
  }

  // Hunter activation totals start from a chosen magazine. A full-fight
  // trace would also need the magazine state carried across skill windows.
  if (b.character.subclass === 'Hunter' && skill.useArchiveAction) return null;
  const rank = laterRank(b, skill.ranks[b.rank - 1]);
  const plan = active.timing;
  // These profiles describe a snapshot (opening or full-charge attack), not
  // a constant rate throughout the activation. Keep them out of HP forecasts.
  if (skill.useArchiveAction && (plan?.kind === 'variable' || plan?.kind === 'trigger'
    || plan?.kind === 'ammo' || plan?.releases || skill.archive?.actions[b.rank - 1]?.snapshot || rank.downtime || b.operator === 'surfer' && b.skill === 2 ||
    b.operator === 'ghost2' && b.skill === 2 || b.operator === 'nearl2' && b.skill === 2 ||
    b.operator === 'absin' && b.skill === 2 || b.operator === 'gnosis' && b.skill === 3 ||
    b.operator === 'surtr' && b.skill === 3 || b.operator === 'bgsnow' && b.skill === 1 ||
    b.character.subclass === 'Soloblade' || b.character.subclass === 'Liberator')) return null;
  const retreats = b.operator === 'amiya' && b.skill === 3;
  const field = timingFields(b);
  const timing = b.character.skillTiming?.[b.skill] ?? (skill.useArchiveAction && field('auto') ? 'auto' : undefined);
  const nextAttack = skill.useArchiveAction && skill.archive?.actions[b.rank - 1]?.nextAttack;
  // Manual charge storage and later activations with new stats cannot
  // be forecast as repetitions of this single selected action.
  const single = !!activationOptions(b) || rank.charges > 1 || field('charges') > 1;
  const recovery: DamageRecovery | undefined = !retreats && !single && (skill.eventRecovery || timing || skill.manual)
    && rank.sp > 0 && Number.isFinite(rank.initialSp)
    ? skillRecovery(b, target, { cost: rank.sp, initial: rank.initialSp, limit: rank.skill_max_trigger_time || undefined,
      ...(skill.eventRecovery ?? { kind: 'time', automatic: timing === 'auto', ...(nextAttack && { nextAttack }) }) })
    : undefined;
  const normal = calculate({ ...b, skill: 0 }, target);
  const cannotAttack = b.operator === 'aglina' && b.skill === 3;
  const attackDps = !cannotAttack && normal.interval ? (primaryOnly ? normal.primaryDamage : normal.damage) / normal.interval : 0;
  const attackInterval = !cannotAttack && normal.damage > 0 ? normal.attackInterval : 0;
  if (!attackInterval && (recovery?.kind === 'attack' || recovery?.nextAttack)) return null;
  const base = { attackDps, attackInterval, recovery };
  if (skill.eventRecovery?.nextAttack && active.empowered) {
    return { ...base, skill: null, opening: {
      label: named(skill.name), damage: active.empowered.hits * active.empowered.damagePerHit, replacesAttack: true,
    } };
  }
  if (active.dps === null && ['attack', 'volley', 'cast'].includes(active.damageUnit)) {
    return { ...base, skill: null, opening: {
      label: active.source, damage, replacesAttack: skill.eventRecovery?.nextAttack ?? skill.archive?.actions[b.rank - 1]?.nextAttack,
    } };
  }
  const permanent = b.activationIndex && plan?.kind === 'unbounded' || b.operator === 'hsgma2' && b.skill === 1 && rank.duration === -1
    || skill.useArchiveAction && skill.archive?.actions[b.rank - 1]?.permanent;
  const duration = permanent ? Infinity : plan?.duration ? plan.duration / framesPerSecond
    : rank.duration > 0 ? rank.duration : rank.max_duration;
  if (!(duration > 0) || dps === null) return null;

  return {
    ...base,
    skill: { duration, dps, retreats,
      ...(plan?.count && { releases: releaseEvents(b, target, active, plan, primaryOnly) }),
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

// Opening hits and subsequent hits can have different damage against
// the same targets. These skills have no damage over time.
function repeatScales(b: Build, period: number) {
  if (b.operator === 'svash2' && b.skill === 3 && period < 2 * framesPerSecond)
    return { first: 1, later: talentOptions(b, moduleData(b))?.rank ?? 1 };
  if (b.operator === 'aroma' && b.skill === 2 && b.moduleTalentActive)
    return { first: talentOptions(b, moduleData(b))?.a.damage_scale ?? 1, later: 1 };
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
  const { damage, atk, base, targetCount } = active;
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
  const sum = (value: (index: number) => number) => {
    let total = 0;
    for (let i = 0; i < count; i++) total += value(i);
    return total;
  };
  switch (key) {
    case 'closur:3': {
      // The attack that completes a block of N still uses the old target cap.
      // The build has already clamped the group to the maximum at this rank.
      const { attack_trigger_cnt } = secondarySkill(b);
      return sum(i => damage * Math.min(b.targetCount ?? 1, 1 + Math.floor(i / attack_trigger_cnt)));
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
    case 'iana:2': {
      if (!b.contacts) break;
      const a = secondaryTalent(b, 0);
      return sum(i => damage * (first + i * timing.period < frame(a['weak[limit]']) ? a.damage_scale : 1));
    }
    case 'billro:3': {
      // One-second ATK steps, reaching maximum at t=20 in the 21 s window.
      const bonus = base * b.character.skills.find(s => s.slot === 3)!.ranks[b.rank - 1].atk;
      const increment = b.contacts ? secondarySkill(b)['attack@damage_scale'] : 0;
      return sum(i => damage * (1 + Math.min(5, i) * increment)
        * (atk - bonus * (1 - Math.floor((first + i * timing.period) / framesPerSecond) / 20)) / atk);
    }
    case 'ines:2': {
      // character_table talent 1: steal once per new enemy, after the first hit.
      if (b.moduleTalentActive) return count * damage;
      const stolen = calculate({ ...b, moduleTalentActive: true }, target).damage;
      return damage + (count - 1) * stolen;
    }
    case 'veen:2':
      return sum(i => damage * (atk + base * field('increment') * Math.min(field('cap'), i)) / atk);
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
    case 'yato2:1': return damage * (count + 2 * Math.floor(count / 3));
    case 'kroos2:2': return damage * (count + Math.max(0, count - Math.ceil(field('double') / 2)));
    case 'surfer:2':
      return sum(i => mitigate(atk, 'Physical', { ...target, def: Math.max(0, target.def - Math.min(field('limit'), i * field('steal'))) }));
    case 'excu2:1': case 'excu2:2': case 'excu2:3': {
      const a = talentOptions(b, moduleData(b))?.a;
      const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
      const defense = { ...target, def: Math.max(0, target.def - (rank.def_ignore ?? 0)) };
      const bonus = { ...target, def: Math.max(0, defense.def - (a?.def_penetrate_fixed ?? 0)) };
      return targetCount * sum(i => {
        const raw = atk + base * field('increment') * Math.min(i, field('cap'));
        const chance = a ? Math.min(1, a.prob + i * a.prob_add) : 0;
        return mitigate(raw, 'Physical', defense) + chance * mitigate(raw, 'Physical', bonus);
      });
    }
    case 'pepe:3': case 'kichi:1': {
      // ATK gained per step is scaled by the trait before DEF. Apply a
      // damage talent to the mitigated packet, even at the minimum floor.
      const ramp = active.ramp!;
      const step = base * field('increment') * ramp.attack;
      return sum(i => targetCount * ramp.damage *
        mitigate(atk + step * Math.min(i, field('cap')), 'Physical', target));
    }
    case 'thorn2:3': {
      const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
      return sum(i => {
        const stacks = Math.min(field('cap'), i);
        const res = Math.max(0, target.res * (1 + field('resistance') + stacks * field('resistanceStep')));
        return targetCount * mitigate(atk * (rank.atk_scale + stacks * field('increment')), 'Arts', { ...target, res });
      });
    }
  }
  if (!active.periodicDamage || !active.interval) return count * damage;
  const dot = active.periodicDamage * targetCount;
  const direct = damage - dot * active.interval;
  return count * direct + dot * Math.floor(Math.max(0, duration - first - 1) / framesPerSecond);
}

/** Total modeled output for one activation. Permanent stances and effects
 * without a supported activation window have no finite total. */
export function damagePerActivation(build: Build, target: Target, active: ReturnType<typeof calculate>) {
  const timing = active.timing;
  if (timing) {
    if (active.damage <= 0 || !timing.count || active.custom || build.plotSummon) return null;
    const extra = active.effects.reduce((total, { activation, amount, type }) =>
      !activation || type === 'Injury' ? total : total + amount * (activation.count ?? 1) * (activation.targets ?? 1), 0);
    return releasedDamage(normalize(build), target, active, timing) + extra;
  }
  const model = damageTimeline(build, target, active);
  if (!model) return null;
  if (!model.skill) return model.opening?.damage ?? null;
  if (!Number.isFinite(model.skill.duration)) return null;
  return model.skill.dps * model.skill.duration + (model.opening?.damage ?? 0);
}

function damageEventClock(timeline: DamageTimeline, start: number, repeat: boolean, hitInterval: number) {
  const recovery = timeline.recovery;
  return repeat && recovery && (recovery.kind !== 'time' || recovery.nextAttack || recovery.attackBonus)
    ? eventCastClock(recovery, start, timeline.skill?.duration ?? 0, timeline.attackInterval, hitInterval)
    : undefined;
}

export function damageCasts(timeline: DamageTimeline, start: number, duration: number, repeat = false, hitInterval = 0): Cast[] {
  if (!timeline.opening && !timeline.skill) return [];
  if (!repeat || !timeline.recovery) return [{ start, end: start + (timeline.skill?.duration ?? 0) }];
  const clock = damageEventClock(timeline, start, repeat, hitInterval);
  if (clock) {
    const phases = timeline.phases ?? [{ start: 0, state: 'active' }];
    for (const [i, phase] of phases.entries()) {
      if (phase.state !== 'active') continue;
      const end = Math.min(duration, phases[i + 1]?.start ?? duration);
      for (let time = clock.next(phase.start); time < end; time = clock.next(time)) clock.advance(time);
    }
    return clock.casts;
  }
  return planCasts(timeline.recovery.automatic ? 0 : start, timeline.skill?.duration ?? 0, frame(duration) - 1, timeline.recovery)
    .map(cast => ({ start: cast.start / framesPerSecond, end: cast.end / framesPerSecond }));
}

export function openingWindow(timeline: DamageTimeline) {
  return timeline.opening?.replacesAttack && timeline.attackInterval > 0 ? Math.min(1, timeline.attackInterval) : 1;
}

function openingBonus(timeline: DamageTimeline) {
  const opening = timeline.opening;
  if (!opening) return 0;
  return opening.damage - (opening.replacesAttack ? timeline.attackDps * timeline.attackInterval : 0);
}

export function damageAtTime(timeline: DamageTimeline, time: number, casts: readonly Cast[] | number) {
  const phase = timeline.phases?.filter(phase => phase.start <= time).at(-1);
  const invulnerable = phase?.state === 'invulnerable';
  const depleted = phase?.state === 'depleted';
  const model = phase?.model ?? timeline;
  const cast = typeof casts === 'number'
    ? time >= casts ? { start: casts, end: casts + (model.skill?.duration ?? 0) } : undefined
    : casts.findLast(cast => cast.start <= time);
  const skill = model.skill;
  const skillActive = !!skill && !!cast && time < cast.end;
  const retreated = !!skill?.retreats && !!cast && time >= cast.end;
  let openingDamage = 0;
  let openingDps = 0;
  if (!invulnerable && !depleted && cast && time < cast.start + openingWindow(timeline)) {
    const openingPhase = timeline.phases?.findLast(phase => phase.start <= cast.start);
    if (!openingPhase || openingPhase.state === 'active') {
      const openingModel = openingPhase?.model ?? timeline;
      openingDamage = openingModel.opening?.damage ?? 0;
      openingDps = openingBonus(openingModel) / openingWindow(openingModel);
    }
  }
  const dps = invulnerable || depleted || retreated ? 0 : skillActive ? skill.dps : model.attackDps;
  return { dps: Math.max(0, dps + openingDps), skillActive, openingDamage, openingDps, retreated, invulnerable, depleted };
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
  const boundaries = [...new Set(casts.flatMap(cast => [cast.start, cast.end]))].sort((a, b) => a - b);
  const openingHits = new Map<number, number>();
  const phases: DamageTargetPhase[] = [];
  const hpPoints: HealthPoint[] = [{ time: 0, hp: maxHp }];
  let time = 0;
  let hp = maxHp;
  let defeatedAt: number | undefined;
  let lastRelease = -Infinity;

  for (const [index, form] of frames.entries()) {
    const phaseTarget = { ...target, def: form.def, res: form.res };
    const model = damageTimeline(build, phaseTarget, undefined, true);
    if (!model) return null;
    const state = form.invulnerable ? 'invulnerable' : 'active';
    phases.push({ start: time, name: form.name, target: phaseTarget, state });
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
    while (time < limit) {
      if (clock && state === 'active' && hp > threshold && clock.next(time) === time) {
        const count = casts.length;
        clock.advance(time);
        if (casts.length !== count && hpPoints.at(-1)?.time !== time) hpPoints.push({ time, hp });
      }
      const cast = casts.at(-1);
      const startsNow = clock ? cast?.start === time : casts.some(entry => entry.start === time);
      if (model.opening && startsNow && !openingHits.has(time)
        && (state !== 'active' || hp > threshold)) {
        openingHits.set(time, state === 'active' ? model.opening.damage : 0);
        if (state === 'active') hp = Math.max(0, Math.min(maxHp, hp - openingBonus(model)));
        hpPoints.push({ time, hp });
      }
      const current = casts.findLast(entry => entry.start <= time && entry.end > time);
      let nextRelease = Infinity;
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
        phases.push({ start: time, name: form.name, target: phaseTarget, state: 'depleted' });
        time = limit;
        hpPoints.push({ time, hp });
        break;
      }
      const sample = damageAtTime(model, time, casts);
      const rate = state === 'active' ? (sample.retreated ? 0 : sample.skillActive ? model.skill!.releases ? 0 : model.skill!.dps : model.attackDps) : 0;
      const boundary = clock
        ? Math.min(state === 'active' ? clock.next(time) : Infinity, cast && cast.end > time ? cast.end : Infinity)
        : boundaries.find(boundary => boundary > time) ?? Infinity;
      const next = Math.min(limit, boundary, nextRelease);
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
      phases.push({ start: defeatedAt, name: '', defeated: true, target: phaseTarget, state: 'depleted' });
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
  return { points: hpPoints, phases, casts, openingHits, openingDamage: openingHits.get(casts[0]?.start ?? Infinity), defeatedAt, maxHp };
}
