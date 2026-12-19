import type { ModelText } from './strings';

export interface Cast { start: number; end: number; banked?: boolean }
export interface Cycle {
  cost: number;
  initial: number;
  limit?: number;
  /** Auto Recovery per second while unlocked. */
  rate?: number;
  /** Bonus SP at fixed deployment-relative intervals, discarded during lockout. */
  pulse?: { period: number; amount: number };
  refund?: number;
  /** Auto Recovery gained during a lingering effect or lost to post-skill downtime. */
  afterCastSp?: number;
  /** Stored manual charges remaining after an intentionally delayed first cast. */
  stored?: number;
}
export type DamageRecovery = Cycle & {
  kind: 'time' | 'attack' | 'hit';
  automatic: boolean;
  nextAttack?: boolean;
  attackBonus?: number;
  notes?: ModelText[];
};

export const framesPerSecond = 30;
export const frame = (time: number) => Math.round(time * framesPerSecond);

// First eligible frame at which continuous SP and scheduled pulses cover the
// remaining cost. The deployment frame itself never earns a pulse.
function readyFrame(cycle: Cycle, start: number, credit: number) {
  const missing = cycle.cost - credit;
  if (missing <= 0) return start;
  const rate = cycle.rate ?? 1;
  const span = (sp: number) => rate > 0 ? Math.ceil(sp * framesPerSecond / rate - 1e-8) : Infinity;
  let ready = start + span(missing);
  if (cycle.pulse && cycle.pulse.amount > 0) {
    const step = Math.max(1, frame(cycle.pulse.period));
    let remaining = missing;
    for (let at = (Math.floor(start / step) + 1) * step; at < ready; at += step) {
      remaining -= cycle.pulse.amount;
      ready = remaining <= 0 ? at : Math.max(at, start + span(remaining));
    }
  }
  return ready;
}

// The caller controls the first activation and whether a later cast becomes permanent.
export function planCasts(start: number, duration: number | null, end: number, cycle?: Cycle, permanentAfterFirst = false) {
  const casts: Cast[] = [];
  let ready = cycle ? Math.max(frame(start), readyFrame(cycle, 0, cycle.initial)) : frame(start);
  let credit = cycle?.initial ?? 0;
  let unlocked = 0;
  while (Number.isFinite(ready) && ready <= end && casts.length < (cycle?.limit ?? Infinity)) {
    const stop = duration === null || permanentAfterFirst && casts.length > 0 ? Infinity : ready + frame(duration);
    if (cycle?.stored) {
      const sp = credit + (ready - unlocked) * (cycle.rate ?? 1) / framesPerSecond;
      credit = Math.max(0, Math.min(cycle.stored * cycle.cost, sp) - cycle.cost);
      unlocked = stop;
    }
    casts.push({ start: ready, end: stop, ...(cycle?.stored && credit >= cycle.cost && { banked: true }) });
    if (!cycle || stop === Infinity) break;
    ready = Math.max(stop + 1, readyFrame(cycle, stop, cycle.stored ? credit : (cycle.afterCastSp ?? 0) + (casts.length === 1 ? cycle.refund ?? 0 : 0)));
  }
  return casts;
}

// One SP per eligible event. Cadences are aligned to deployment, with the
// first action after one interval. The caller skips inactive encounter phases.
export function eventCastClock(
  recovery: DamageRecovery, earliest: number, duration: number, attackInterval: number, hitInterval: number, repeatDuration = duration,
) {
  const casts: Cast[] = [];
  const attackPeriod = frame(attackInterval);
  const chargePeriod = recovery.kind === 'attack' ? attackPeriod : hitInterval > 0 ? Math.max(1, frame(hitInterval)) : 0;
  const firstCast = recovery.automatic ? 0 : frame(earliest);
  let sp = Math.min(recovery.initial, recovery.cost);
  let ready = readyFrame(recovery, 0, recovery.initial);
  let credited = recovery.initial;
  let cursor = 0;
  let activeUntil = 0;
  const onCadence = (at: number, period: number) =>
    period > 0 ? Math.max(1, Math.ceil(at / period)) * period : Infinity;

  // A persistent attack model owns its own changing cadence. Only its next
  // normal can charge SP or be replaced, even when an earlier skill just ended.
  function next(time: number, basicShot?: number) {
    if (casts.length >= (recovery.limit ?? Infinity)) return Infinity;
    const at = Math.max(Math.ceil(time * framesPerSecond - 1e-8), cursor, activeUntil);
    const attack = (earliest: number) => basicShot === undefined ? onCadence(earliest, attackPeriod)
      : frame(basicShot) >= earliest ? frame(basicShot) : Infinity;
    // Time recovery keeps charging during invulnerability. An empowered
    // normal must wait for the first eligible attack after it is ready.
    if (recovery.kind === 'time') {
      const release = recovery.nextAttack ? attack(Math.max(at, ready, firstCast)) : Math.max(at, ready, firstCast);
      const earn = recovery.attackBonus && at < ready ? attack(at) : Infinity;
      return Math.min(release, earn) / framesPerSecond;
    }
    if (sp < recovery.cost) {
      const pulse = recovery.pulse ? onCadence(at, frame(recovery.pulse.period)) : Infinity;
      return Math.min(pulse, recovery.kind === 'attack' ? attack(at) : onCadence(at, chargePeriod)) / framesPerSecond;
    }
    return (recovery.nextAttack ? attack(Math.max(at, firstCast)) : Math.max(at, firstCast))
      / framesPerSecond;
  }

  function advance(time: number, basicShot?: number) {
    const tick = frame(time);
    cursor = tick + 1;
    if (recovery.kind === 'time' && tick < ready) {
      // A normal strike can finish charging, but it cannot also be replaced.
      credited += recovery.attackBonus ?? 0;
      ready = Math.max(tick, readyFrame(recovery, activeUntil, credited));
      if (recovery.nextAttack || ready > tick) return;
    }
    const charged = recovery.kind === 'time' || sp >= recovery.cost;
    if (!charged) {
      if (recovery.kind === 'attack' && basicShot !== undefined
        ? frame(basicShot) === tick : chargePeriod && tick % chargePeriod === 0) sp++;
      if (recovery.pulse && tick % frame(recovery.pulse.period) === 0) sp += recovery.pulse.amount;
    }
    // A charged strike replaces the next attack, never the attack that charged it.
    if ((!charged && (sp < recovery.cost || recovery.nextAttack)) || tick < firstCast) return;
    activeUntil = tick + frame(casts.length ? repeatDuration : duration);
    credited = casts.length ? 0 : recovery.refund ?? 0;
    ready = readyFrame(recovery, activeUntil, credited);
    casts.push({ start: time, end: activeUntil / framesPerSecond });
    sp = 0;
  }
  // A missed ammo attack doesn't spend a round. SP stays locked until
  // the last round actually leaves, including after a revival.
  function extend(frames: number, end?: number) {
    activeUntil = end === undefined ? activeUntil + frames : frame(end);
    casts.at(-1)!.end = activeUntil / framesPerSecond;
    ready = readyFrame(recovery, activeUntil, credited);
  }
  return { casts, next, advance, extend, timed: recovery.kind === 'time' && !recovery.nextAttack && !recovery.attackBonus };
}
