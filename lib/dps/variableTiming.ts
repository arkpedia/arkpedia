import type { Build } from './calculator';
import { moduleData } from './moduleData';
import { secondaryTalent } from './secondaryData';
import { frame, framesPerSecond } from './skillCasts';
import type { ActionTiming } from './timing';

type Release = (at: number, probability: number) => void;
type Fields = (name: string) => number;
type Values = Record<string, number>;

// Scenario choices change either the actual attack packet or how many
// releases fit in a window. Preserve the archived rank for other builds.
export function variableModes(b: Build) {
  switch (b.operator + ':' + b.skill) {
    case 'angel2:1': case 'angel2:2': case 'angel2:3': return ['shots', 'bombardment'] as const;
    case 'lemuen:2': return ['ordinary', 'wanted'] as const;
    case 'catap2:1': return ['opening', 'five', 'ten'] as const;
    case 'gdglow:1': case 'gdglow:2': case 'gdglow:3':
      return b.elite && !(b.skill !== 3 && b.actors === 2) ? ['instant', 'locked'] as const : undefined;
  }
}
export function variableRank(b: Build, original: Values, field: Fields) {
  if (!b.variableMode) return original;
  if (b.operator === 'lemuen' && b.skill === 2 && b.variableMode === 1)
    return { ...original, atk_scale: field('aimed'), skip_scope: 1 };
  if (b.operator === 'catap2' && b.skill === 1 && b.variableMode === 2)
    return { ...original, hits: 10, followup_hits: 10, skip_scope: 1 };
  return original;
}

// https://prts.wiki/w/蕾缪安 — on a continuously Wanted, high-HP target the
// aim always reaches its last 0.25s step, then a 1.2s enforced recovery.
export function aimedRelease(field: Fields) {
  const step = field('aimStep');
  const aim = frame(Math.round(field('aim') / step) * step);
  return { aim, interval: aim + frame(1.2) };
}

// https://prts.wiki/w/空构 — one stun roll on the frame after projectile
// creation. The next attack waits for both normal cooldown and stun expiry.
// Propagate probability, not a rounded average stun after each shot.
function stunned(plan: ActionTiming, field: Fields, emit?: Release) {
  const { period, first, duration } = plan;
  const chance = field('chance');
  const interrupted = Math.max(period, first + 1 + frame(field('stun')));
  const mass = new Float64Array(duration + interrupted + 1);
  mass[first] = 1;
  let expected = 0;
  for (let i = first; i < duration; i++) {
    if (mass[i]) emit?.(i, mass[i]);
    expected += mass[i];
    mass[i + period] += mass[i] * (1 - chance);
    mass[i + interrupted] += mass[i] * chance;
  }
  return expected;
}

// https://prts.wiki/w/薇薇安娜 — one successful double attack steals the
// full ASPD allowance. Sample ASPD at the start of the next attack. The
// weighted release count multiplies the per-attack expected damage because
// whether attack n occurs depends only on the outcomes of attacks 1..n-1.
function speedTheft(b: Build, plan: ActionTiming, field: Fields, speed: number, emit?: Release) {
  const { period, duration, count } = plan;
  const fast = Math.max(1, Math.round(b.character.phases[b.elite].interval * 3000 /
    Math.min(600, speed + field('gain')) + 1e-9));
  const windup = Math.min(fast - 1, Math.round(fast * field('release') / field('length')));
  const chance = field('proc');
  let expected = 0;
  for (let n = 1; n <= count; n++) {
    const ordinary = (1 - chance) ** (n - 1);
    emit?.(plan.first + (n - 1) * period, ordinary);
    const firstSuccess = chance * ordinary;
    const subsequent = Math.max(0, Math.ceil((duration - n * period - windup) / fast));
    if (emit) for (let j = 0; j < subsequent; j++) emit(n * period + windup + j * fast, firstSuccess);
    expected += firstSuccess * (n + subsequent);
  }
  return expected + (1 - chance) ** count * count;
}

// Use the same outcome tree as the finite activation total. Several
// distinct first-success paths can share a release frame.
export function expectedReleases(b: Build, plan: ActionTiming, field: Fields, speed: number) {
  const mass = new Map<number, number>();
  const emit: Release = (at, probability) => mass.set(at, (mass.get(at) ?? 0) + probability);
  if (b.operator === 'spuria') stunned(plan, field, emit);
  if (b.operator === 'vvana') speedTheft(b, plan, field, speed, emit);
  return [...mass].sort(([a], [b]) => a - b);
}

// https://prts.wiki/w/澄闪 — independent self-destruction rolls. A successful
// detonation replaces a contact, uses its own scale, and resets lock and pity.
// This calculation assumes no travel time at deployment or on return.
export function droneContact(
  state: readonly number[] = [1], initial: number, step: number, cap: number,
  explosion: number,
) {
  // Keep the original drone's lock when a skill starts or ends. Its
  // detonation counter and its lock can differ after off-skill attacks.
  // Each entry is the probability of one (misses, lock) pair. Only
  // skill contacts roll for detonation. Basics preserve the counter.
  const limit = Math.ceil((cap - initial) / step - 1e-8);
  const width = limit + 1;
  const next: number[] = [0];
  let scale = 0;
  state.forEach((mass, index) => {
    if (!mass) return;
    const lock = index % width;
    const misses = Math.floor(index / width);
    const chance = !explosion ? 0 : misses === 39 ? 1 : .015 * (misses + 1);
    const proc = mass * chance;
    const normal = mass - proc;
    scale += proc * explosion + normal * Math.min(cap, initial + step * lock);
    next[0] += proc;
    if (normal) {
      const to = width * (misses + (explosion ? 1 : 0)) + Math.min(limit, lock + 1);
      next[to] = (next[to] ?? 0) + normal;
    }
  });
  return { scale, state: next, explosions: next[0] };
}

export function droneExpectation(contacts: number, initial: number, step: number, cap: number, explosion: number) {
  let state = [1];
  let scale = 0, explosions = 0;
  for (let contact = 0; contact < contacts; contact++) {
    const roll = droneContact(state, initial, step, cap, explosion);
    state = roll.state;
    scale += roll.scale;
    explosions += roll.explosions;
  }
  return { scale, explosions };
}

export function droneAverage(b: Build, contacts: number) {
  const trait = moduleData(b)?.trait;
  const initial = trait?.init_atk_scale ?? .2;
  const step = trait?.delta_atk_scale ?? .15;
  const cap = trait?.max_atk_scale ?? 1.1;
  const blast = secondaryTalent(b, 0)['attack@atk_scale_2'];
  if (contacts) {
    const roll = droneExpectation(contacts, initial, step, cap, blast);
    return { scale: roll.scale / contacts, explosions: roll.explosions };
  }
  // Unlimited S2. Average reward per reset cycle divided by the expected
  // length of one cycle. A detonation replaces the ordinary contact.
  let reach = 1, length = 0, damage = 0;
  for (let i = 0; i < 40; i++) {
    length += reach;
    reach *= i === 39 ? 0 : 1 - .015 * (i + 1);
    damage += reach * Math.min(cap, initial + i * step);
  }
  return { scale: (damage + blast) / length, explosions: 1 / length };
}

export function variableWindow(b: Build, plan: ActionTiming, field: Fields, speed?: number): ActionTiming {
  switch (b.operator + ':' + b.skill) {
    case 'angel2:1': case 'angel2:2': case 'angel2:3':
      if (b.variableMode === 1) return { ...plan, bombardments: plan.ammo * secondaryTalent(b, 0).prob };
      return plan;
    case 'spuria:2': return { ...plan, expectedCount: stunned(plan, field) };
    case 'vvana:2': return { ...plan, expectedCount: speedTheft(b, plan, field, speed ?? 100) };
    case 'wisdel:2': {
      // https://prts.wiki/w/维什戴尔 — phase sampled at the start of a shot.
      // Never multiply the four random shots by the opening target cap.
      const opening = Math.min(plan.count, Math.ceil(plan.duration / (2 * plan.period)));
      return { ...plan, overloadCount: plan.count - opening };
    }
    default: return plan;
  }
}

export function aimSeconds(field: Fields) {
  return aimedRelease(field).interval / framesPerSecond;
}
