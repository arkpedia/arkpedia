import { calculate, type Build, type Target } from './calculator';
import { moduleData } from './moduleData';
import { frame, framesPerSecond as fps } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

interface Attack {
  period: number;
  damage: number;
  chance: number;
}

export interface IndigoProfile {
  basic: Attack;
  skill: Attack;
  capacity: number;
  initial: number;
  bind: number;
  field?: { period: number; damage: number; forced: boolean };
}

function profile(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): IndigoProfile {
  const gear = moduleData(b);
  const talent = gear?.talents[0];
  const capacity = gear?.trait.times ?? 3;
  // character_table: Gentle Binding Gaze unlocks at E1 and improves at
  // potential 5. The module projection already includes that potential.
  const chance = talent?.prob ?? (b.elite ? (b.elite === 2 ? .18 : .12) + (b.potential >= 5 ? .02 : 0) : 0);
  const s2 = b.skill === 2;
  // skill_table indigo_s_2 talent_scale, SL1 through M3.
  const scale = s2 ? [1.5, 1.5, 1.5, 2, 2, 2, 2.5, 2.5, 3, 3][b.rank - 1] : 1;
  const forced = s2 && !!b.damageCondition;
  // Switching to the field formula raises the target cap. A natural proc
  // binds only the attacked enemy, even when a caller requested a group.
  // Only an explicitly sustained external Bind can affect the whole group.
  const bound = s2 && (forced ? active : calculate({ ...b, damageCondition: true, targetCount: 1 }, target));
  return {
    basic: { period: frame(normal.attackInterval), damage: normal.primaryDamage, chance },
    skill: { period: frame(active.attackInterval), damage: active.primaryDamage, chance: Math.min(1, chance * scale) },
    capacity, initial: forced ? 0 : Math.min(capacity, Math.max(0, b.contacts ?? 0)),
    bind: frame(talent?.duration ?? 4),
    field: bound ? { forced, period: frame(.5), damage: primaryOnly ? bound.primaryDamage : bound.damage } : undefined,
  };
}

interface Outcome {
  ready: number; // next attack or storage decision, in frames
  until: number; // Bind expiry, exclusive
  stored: number;
  mass: number;
}

// https://prts.wiki/w/深靛 — trait, Gentle Binding Gaze and both skills.
// Storing one projectile consumes one attack interval. A full reserve
// idles until a target is legal. Every projectile independently rolls
// Bind, including stored projectiles, using the skill at release time.
// Use one stationary target and zero projectile travel. Pulses sample
// existing Bind before a simultaneous volley and cannot trigger Bind.
export function indigoClock(initial: IndigoProfile) {
  let active = false;
  let pulse = Infinity;
  let next = initial.basic.period;
  let outcomes: Outcome[] = [{ ready: next, until: 0, stored: initial.initial, mass: 1 }];
  return {
    get next() { return next / fps; },
    advance(time: number, on: boolean, available: boolean, model: IndigoProfile) {
      const now = frame(time);
      const field = on ? model.field : undefined;
      const attack = on ? model.skill : model.basic;
      const switching = active !== on;
      if (switching) pulse = field ? now : Infinity;
      if (!switching && now < next) return 0;
      active = on;
      let damage = 0;
      const tick = pulse === now && field;
      if (tick) pulse += tick.period;
      next = pulse;
      const merged = new Map<number, Outcome>();
      // Only the remaining cooldown, Bind and reserve affect future
      // outcomes. Bound the distribution independently of fight length.
      function add(ready: number, until: number, stored: number, mass: number) {
        if (!mass) return;
        const remaining = Math.max(0, until - now);
        const key = ((ready - now) * (model.bind + 1) + remaining) * (model.capacity + 1) + stored;
        const existing = merged.get(key);
        if (existing) existing.mass += mass;
        else merged.set(key, { ready, until, stored, mass });
        next = Math.min(next, ready);
      }
      for (const outcome of outcomes) {
        const { stored, until, mass } = outcome;
        const bound = field?.forced || now < until;
        if (available && tick && bound) damage += mass * tick.damage;
        // The archive starts a cast ready. Normal attacks restart one
        // interval after expiry, unless the full reserve was already idle.
        const idle = stored === model.capacity && (outcome.ready <= now || outcome.ready === until || outcome.ready === Infinity);
        const ready = switching ? on || idle ? now : now + attack.period : outcome.ready;
        if (ready > now) {
          add(ready, until, stored, mass);
        } else if (!available || bound) {
          const full = stored === model.capacity;
          const wake = field?.forced ? Infinity : bound ? until : now + 1;
          add(full ? wake : now + attack.period, until, Math.min(stored + 1, model.capacity), mass);
        } else {
          const shots = 1 + stored;
          damage += mass * shots * attack.damage;
          const free = mass * (1 - attack.chance) ** shots;
          add(now + attack.period, 0, 0, free);
          add(now + attack.period, now + model.bind, 0, mass - free);
        }
      }
      outcomes = [...merged.values()];
      return damage;
    },
  };
}

export function indigoRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  if (b.operator !== 'indigo' || !b.skill && !b.elite || active.custom) return;
  const indigo = profile(b, target, normal, active, primaryOnly);
  return {
    cap: 0, persistent: true, indigo,
    skillDuration: active.timing ? active.timing.duration / fps : undefined,
    // The distribution owns the attack clock, including ordinary shots.
    action: () => ({ period: 0, windup: 0, stacks: 0, damage: 0 }),
  };
}

// An isolated activation has no preceding attacks. Selected charges seed
// the first volley once, then only actual storage actions replenish them.
export function indigoActivation(b: Build, target: Target, active: Calculation) {
  if (b.operator !== 'indigo' || !b.skill || !active.timing || active.custom) return;
  const model = profile(b, target, active, active, false);
  const clock = indigoClock(model);
  let total = clock.advance(0, true, true, model);
  while (clock.next < active.timing.duration / fps) total += clock.advance(clock.next, true, true, model);
  return total;
}
