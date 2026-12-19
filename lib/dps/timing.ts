import { hunterWindow, overloadWindow } from './branchSchedules';
import { bonusAmmo, talentOptions } from './baseTalents';
import { secondarySkill } from './secondaryData';
import { moduleData } from './moduleData';
import { aimedRelease, variableRank, variableWindow } from './variableTiming';
import table from '../../config/dps-timing.json';
import type { Build } from './calculator';
import type { HealingOutput } from './healing';
import { frame, framesPerSecond } from './skillCasts';
import { say, type ModelText } from './strings';

const records: Record<string, Record<string, number | number[]>> = table;
export function timingFields(b: Build) {
  const row = records[b.operator + ':' + b.skill];
  return (field: string) => {
    const value = row?.[field];
    return (Array.isArray(value) ? value[b.rank - 1] : value) ?? 0;
  };
}

const transitions = new Set(['thorns:3', 'typhon:2', 'headb2:2', 'dminon:2']);
const charged = new Set(['takila:2', 'chen2:2']);
export function activationOptions(b: Build) {
  const key = b.operator + ':' + b.skill;
  if (transitions.has(key) || key === 'orchd2:3') return ['first', 'later'] as const;
  if (charged.has(key)) return ['uncharged', 'charged'] as const;
  if (key === 'pepe:2') return ['first', 'second', 'thirdPlus'] as const;
  if (key === 'pinecn:2') return ['first', 'second', 'third', 'fourthPlus'] as const;
}

export function laterRank(b: Build, original: Record<string, number>) {
  if (b.variableMode) return variableRank(b, original, timingFields(b));
  if (!b.activationIndex) return original;
  const key = b.operator + ':' + b.skill;
  const field = timingFields(b);
  if (transitions.has(key)) return {
    ...original, duration: -1,
    ...(field('laterAtk') && { atk: field('laterAtk') }),
    ...(field('laterSpeed') && { attack_speed: field('laterSpeed') }),
  };
  if (key === 'takila:2') return { ...original, duration: field('charged'), atk_scale: field('chargedScale') };
  if (key === 'pepe:2') return { ...original, attack_speed: original.attack_speed + field('extraSpeed') * b.activationIndex };
  if (key === 'pinecn:2') return { ...original, atk: field('atk' + b.activationIndex) };
  return original;
}

export interface ActionTiming {
  kind: 'attack' | 'tick' | 'ammo' | 'regeneration' | 'cast' | 'trigger' | 'unbounded' | 'variable';
  /** All values are 30 Hz frames from activation, including any scripted delay. */
  first: number;
  period: number;
  duration: number;
  delay: number;
  count: number;
  ammo: number;
  expectedHits?: number;
  bombardments?: number;
  cue: boolean;
  releases?: number[];
  packets?: number[];
  droneLock?: {
    cap: number;
    overload?: { start: number; period: number; windup: number; packets: number[] };
  };
  auraDamage?: number;
  /** Probability-weighted count. count keeps the reference no-proc sequence. */
  expectedCount?: number;
  overloadCount?: number;
  overloadDamage?: number;
  mainBasis?: ModelText;
}

// Sample changing speed at the start of each attack. Shared by finite
// activation estimates and the live timeline, including interrupted attacks.
export function speedCycle(b: Build, speed: number, duration: number) {
  const key = b.operator + ':' + b.skill;
  const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
  const field = timingFields(b);
  const base = b.character.phases[b.elite].interval + (rank.base_attack_time ?? 0);
  return (n: number, cursor: number) => {
    const bonus = key === 'ines:2' ? Math.min(n * field('gain'), field('speedCap'))
      : key === 'veen:2' ? Math.min(n, field('cap')) * field('gain')
      : key === 'qiubai:3' ? (Math.min(n, rank.max_stack_cnt) - (b.stacked ? rank.max_stack_cnt : 0)) * rank.attack_speed
      : -field('initialSpeed') * cursor / duration;
    const period = Math.max(1, Math.round(base * 3000 / Math.max(10, Math.min(speed + bonus, 600)) + 1e-9));
    const length = field('length');
    // Qiubai's Skill_3_Loop animation does not speed up above 100 ASPD.
    const windup = key === 'qiubai:3' ? field('release')
      : length ? Math.min(period - 1, Math.round(period * field('release') / length)) : 0;
    return { period, windup };
  };
}

const perContact = new Set(['wang:1', 'hsgma2:2']);

/**
 * Count releases on [0, duration), assuming a ready attack and a persistent
 * valid target. Ammo is consumed per volley, never per target. A tick field
 * begins on contact. Animation events are a cue for the first release only,
 * not evidence for a controller's reset behaviour, projectile travel or SP.
 */
export function actionTiming(b: Build, interval: number | null, healing?: HealingOutput | null, tick = false, speed?: number, attackInterval?: number): ActionTiming | null {
  const skill = b.character.skills.find(s => s.slot === b.skill);
  const action = skill?.useArchiveAction && skill.archive?.actions[b.rank - 1];
  if (!action || !skill) return null;
  const key = b.operator + ':' + b.skill;
  const rank = laterRank(b, skill.ranks[b.rank - 1]);
  const field = timingFields(b);
  const delay = frame(field('start') + (key === 'marcil:3' && b.contacts ? secondarySkill(b).extra_chant_duration : 0));
  const heal = !interval && healing;
  const cadence = interval ?? healing?.direct?.interval ?? 0;
  const period = frame(cadence);
  const ammo = key === 'chen2:2' && b.activationIndex ? field('charged') : field('ammo') + field('extra') + (field('ammo') ? bonusAmmo(b, moduleData(b)) : 0);
  const span = (heal && rank.heal_duration ? rank.heal_duration + field('start') : 0)
    || field('window') || field('duration') || rank.duration || rank.max_duration || 0;
  const duration = Math.max(0, frame(span));
  const empty = { first: delay, period, delay, duration, ammo, count: 0, cue: false };
  if (key === 'firwhl:2') {
    const span = frame(rank.duration);
    const impact = Math.round(frame(attackInterval ?? b.character.phases[b.elite].interval)
      * field('release') / field('length'));
    const first = b.contacts ? impact : impact + framesPerSecond;
    // Continuous fire on an adjacent tile until expiry. Never stack overlapping fields.
    return { ...empty, kind: b.contacts ? 'attack' : 'tick', first, duration: span,
      cue: !!b.contacts, count: Math.max(0, Math.ceil((span - first) / period)) };
  }
  if (key === 'ray:2') return { ...empty, kind: 'unbounded' };
  if (key === 'ray:3' || b.operator === 'coldst') {
    const step = frame(interval ?? b.character.phases[b.elite].interval);
    const cue = field('length') > 0;
    return hunterWindow(b, step, duration, cue ? Math.min(step - 1, Math.round(step * field('release') / field('length'))) : 0, cue);
  }
  if (heal && healing.triggered || action.kind === 'trigger' || perContact.has(key)) return { ...empty, kind: 'trigger' };
  if (heal && healing.cast && b.operator === 'sensi') return { ...empty, first: duration, kind: 'cast', count: 1 };
  if (heal && healing.cast || action.kind === 'cast') return { ...empty, kind: 'cast', count: 1 };
  if (key === 'catap2:1') return { ...empty, kind: 'trigger' };
  if (key === 'lemuen:2') {
    if (b.variableMode !== 1) return { ...empty, ammo: 0, duration: 0, kind: 'unbounded' };
    const { aim, interval } = aimedRelease(field);
    return { ...empty, kind: 'ammo', first: aim, period: interval, count: ammo, duration: aim + (ammo - 1) * interval };
  }
  if (b.operator === 'gdglow' && b.variableMode === 1 || key === 'wisdel:2' && (b.targetCount ?? 1) > 1
      || b.character.subclass === 'Hunter' || rank.no_heal_total && heal)
    return { ...empty, kind: 'variable' };
  if (action.permanent && !ammo || !duration && !ammo) return { ...empty, kind: 'unbounded' };
  if (heal && !healing.direct) return { ...empty, kind: 'regeneration' };
  if (!period) return { ...empty, kind: 'variable' };
  const periodic = tick || action.kind === 'tick' || !!(heal && rank.heal_tick);
  const cue = !periodic && !rank.token_case && !rank.drone && field('length') > 0;
  // Ambriel uses the shorter Attack clip inside her normal range.
  const ratio = key === 'glaze:2' && !b.position ? 18 / 40 : field('release') / field('length');
  const windup = cue ? Math.min(period - 1, Math.round(period * ratio)) : 0;
  const first = delay + windup;
  if (speed && ['ines:2', 'veen:2', 'vulpis:3'].includes(key)) {
    const releases: number[] = [];
    // Sample ASPD at attack start. Speed stolen on impact can only
    // shorten the next cycle. Viy starts with no stored shots.
    const cycle = speedCycle(b, speed, duration);
    let cursor = delay;
    while (cursor < duration) {
      const { period: length, windup } = cycle(releases.length, cursor);
      const release = cursor + windup;
      if (release >= duration) break;
      releases.push(release);
      cursor += length;
    }
    return { ...empty, kind: 'attack', first: releases[0] ?? first, cue, count: releases.length, releases };
  }
  const spent = key === 'angel2:3' ? 5 : key === 'chen2:3' ? 2 : key === 'veen:3' && b.damageCondition ? 3 : 1;
  const count = ammo ? Math.floor(ammo / spent)
    : Math.max(0, Math.ceil((duration - first) / period));
  const probability = b.operator === 'excu2' && talentOptions(b, moduleData(b))?.a;
  const expectedHits = probability ? Array.from({ length: count }, (_, i) =>
    1 + Math.min(1, probability.prob + probability.prob_add * i)).reduce((a, b) => a + b, 0) : undefined;
  return overloadWindow(b, variableWindow(b, {
    ...(expectedHits && { expectedHits }),
    first, delay, period, count, ammo, cue, kind: ammo ? 'ammo' : periodic ? 'tick' : 'attack',
    // An ammo skill has no fixed duration. This is only the last release.
    duration: ammo ? first + (count - 1) * period : duration,
  }, field, speed), speed ?? 100, field('length'), field('release'));
}

export function timingNotes(b: Build, plan: ActionTiming): ModelText[] {
  const { first, period, delay, kind, duration, count, ammo, cue } = plan;
  const notes: ModelText[] = [];
  const seconds = (frames: number) => Number((frames / framesPerSecond).toFixed(2));
  const key = b.operator + ':' + b.skill;
  const field = timingFields(b);
  if (key === 'catap2:1') return [say('timing.volley')];
  if (key === 'lemuen:2' && b.variableMode === 1)
    return [say('timing.wantedShots', { aim: field('aim') }), say('timing.ammo', { count, ammo })];
  if (b.operator === 'coldst' || key === 'ray:3' || key === 'tmslot:2') return [];
  if (key === 'haak:3') notes.push(say('timing.buff'));
  if (key === 'wisdel:2') {
    if (plan.overloadCount === undefined) return [say('timing.random')];
    notes.push(say('timing.overload', { early: count - plan.overloadCount, late: plan.overloadCount,
      percent: Math.round(field('overloadScale') * 100) }));
  }
  if (plan.expectedCount != null) {
    const average = Number(plan.expectedCount.toFixed(2));
    return [key === 'spuria:2' ? say('timing.stun', { count: average, chance: Math.round(field('chance') * 100),
      seconds: field('stun') }) : say('timing.stolen', { count: average, speed: field('gain') })];
  }
  if (ammo && count && ammo !== count) notes.push(say('timing.spent', { n: ammo / count }));
  if (b.operator === 'angel2') notes.push(plan.bombardments == null ? say('timing.angel')
    : say('timing.bombard', { n: Number(plan.bombardments.toFixed(2)) }));
  if (key === 'veen:3') notes.push(say('timing.transposed'));
  if (delay > 0) notes.push(say('timing.delay', { delay: seconds(delay) }));
  switch (kind) {
    case 'cast': notes.push(say('timing.cast')); break;
    case 'trigger': notes.push(say('timing.trigger')); break;
    case 'regeneration': notes.push(say('timing.regen', { seconds: seconds(duration - delay) })); break;
    case 'variable': notes.push(say('timing.variable')); break;
    case 'unbounded': notes.push(say('timing.unbounded')); break;
    case 'tick': notes.push(say('timing.tick', { count, period, seconds: seconds(duration) })); break;
    case 'attack':
    case 'ammo':
      if (ammo) notes.push(say('timing.ammo', { ammo, count }));
      notes.push(say(plan.releases ? 'timing.ramp' : cue ? 'timing.release' : 'timing.ready', { first, period, count }));
      break;
  }
  if (key === 'kichi:1' || key === 'pepe:3') notes.push(say('timing.atkRamp', { cap: timingFields(b)('cap') }));
  if (key === 'ines:2') notes.push(say(b.moduleTalentActive ? 'timing.stolenAlready' : 'timing.ines'));
  if (key === 'veen:2') notes.push(say('timing.viy'));
  if (key === 'vulpis:3') notes.push(say('timing.vulpis'));
  if (key === 'billro:3') notes.push(say('timing.carnelian'));
  if (key === 'puzzle:2') notes.push(say('timing.puzzle'));
  if (key === 'gnosis:3' && (!b.gnosisStatus || b.gnosisStatus === 'auto')) notes.push(say('timing.freeze'));
  if (key === 'surfer:2') notes.push(say('timing.steal'));
  if (key === 'yato2:1') notes.push(say('timing.third'));
  if (key === 'kroos2:2') notes.push(say('timing.double', { hits: timingFields(b)('double') }));
  if (key === 'excu2:3') notes.push(say('timing.ammoRamp'));
  if (key === 'thorn2:3') notes.push(say('timing.resRamp'));
  if (transitions.has(key)) notes.push(say(b.activationIndex ? 'note.archive.later' : 'note.archive.first'));
  if (charged.has(key)) notes.push(say(b.activationIndex ? 'note.packet.charged' : 'note.packet.uncharged'));
  if (key === 'takila:2') notes.push(say('timing.liberator'));
  if (key === 'pepe:2' || key === 'pinecn:2') notes.push(say('timing.uses', { prior: b.activationIndex ?? 0 }));
  if (key === 'hsgma2:2') notes.push(say('timing.shield'));
  if (key === 'marcil:1') notes.push(say('timing.mana'));
  return notes;
}
