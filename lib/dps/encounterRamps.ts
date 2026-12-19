import type { Build } from './calculator';
import { burstThreshold, mitigate, resist, type Target } from './mitigation';
import { moduleData } from './moduleData';
import { frame, framesPerSecond as fps } from './skillCasts';
import { fallout, recoverySeconds } from './breakpoints';
import type { Calculation, Ramp } from './timelineRamps';

// Native char_1049_catap2 Front events (30 fps). Morph Slash is a separate
// animation. Loop A and Loop B do not share a cooldown (PRTS 雷狼龙S空爆 S1).
function morphSlash(b: Build, target: Target, active: Calculation, primaryOnly: boolean) {
  const rank = b.character.skills[0].ranks[b.rank - 1];
  const charges = Math.min(rank.charges, Math.max(1, Math.floor(b.mercenaryCharges || 1)));
  const talent = moduleData(b)?.talents[0];
  const extra = talent?.extend_duration_ratio_each ?? (2 + b.elite + Number(b.potential >= 5)) / 10;
  const duration = frame(rank.duration * (1 + extra * charges));
  const atk = active.atk + active.base * charges * (talent?.['catap2_s[atk_equip].atk'] ?? 0);
  const damage = (mitigate(atk * rank.followup_scale, 'Arts', target) + mitigate(atk, 'Physical', target))
    * (primaryOnly ? 1 : active.targetCount);
  const castPackets: { offset: number; damage: number }[] = [];
  const five = (at: number) => {
    for (let i = at; i < at + 10 && i < duration; i += 2) castPackets.push({ offset: i / fps, damage });
  };
  five(54);
  const ready = [0, 0];
  for (let i = 0, cursor = 95; cursor < duration; i = 1 - i) {
    const start = Math.max(cursor, ready[i]);
    five(start + (i ? 16 : 24));
    if (i) five(start + 46);
    ready[i] = start + frame(active.attackInterval);
    cursor = start + (i ? 85 : 60);
  }
  return { castPackets, spCost: rank.sp * charges, skillDuration: duration / fps };
}

function bombardment(b: Build, target: Target, active: Calculation, primaryOnly: boolean) {
  const rank = b.character.skills[2].ranks[b.rank - 1];
  const talent = active.firstTalent;
  const targets = primaryOnly ? 1 : active.targetCount;
  const physical = (scale: number, bursts: number) => {
    const enemy = { ...target, def: Math.max(0, target.def - 120 * bursts) };
    const chance = enemy.def < target.def ? talent.prob_special : talent.prob_normal;
    const raw = active.atk * scale;
    // Average after DEF. Corrosion is accumulated from the resulting
    // expected damage, so the proc frame is an estimate.
    return (1 - chance) * mitigate(raw, 'Physical', enemy) + chance * mitigate(raw * talent.t1_atk_scale, 'Physical', enemy);
  };
  return {
    period: frame(active.attackInterval), ammo: rank.trigger_time, threshold: burstThreshold(target),
    lock: frame(rank.projectile_life_time), mark: frame(rank['attack@ep_break_duration']),
    pulseCount: rank.audio_trigger_cnt, targets, physical,
    strike: (bursts: number) => physical(rank['attack@atk_scale'], bursts),
    pulse: (bursts: number) => physical(rank.s3_atk_scale, bursts) + mitigate(active.atk * rank.ep_damage_scale, 'Elemental', target),
    injury: resist(rank['attack@ep_damage_ratio'], target.injuryRes),
    fallout: fallout('Corrosion', target)!.perHit,
    initialLock: frame(recoverySeconds[target.burst] ?? 0),
    external: b.externalBurst && b.externalBurst >= 1 ? frame(b.externalBurst) : Infinity,
    location: b.burstLocation ?? 0,
  };
}

export type Bombardment = ReturnType<typeof bombardment>;

// Keep launches and in-flight shells separate. A change of form can change
// both the burst frame and the DEF faced by an already launched shell.
export function bombardmentClock(profile: Bombardment) {
  let shot = Infinity, external = Infinity, retry = Infinity;
  let ammo = 0, gauge = 0, bursts = 0, recovery = profile.initialLock;
  const locked = [0, 0], mark = [0, 0];
  const pulses: number[] = [];
  return {
    get next() { return Math.min(shot, external, retry, pulses[0] ?? Infinity) / fps; },
    advance(time: number, open: boolean, available: boolean, p: Bombardment) {
      const now = frame(time);
      if (open) {
        ammo = p.ammo;
        shot = now + p.period;
        external = now + p.external;
      }
      let amount = 0;
      if (now === shot) {
        shot += p.period;
        if (available) {
          const strike = p.strike(bursts);
          amount += strike;
          if (now >= recovery) {
            gauge += p.injury * strike;
            if (gauge >= p.threshold - 1e-8) {
              bursts++;
              gauge = 0;
              amount += p.fallout;
              recovery = now + frame(recoverySeconds.Corrosion);
              mark[0] = now + p.mark;
            }
          }
        }
      }
      if (now === external) {
        external += p.external;
        mark[p.location ? 1 : 0] = now + p.mark;
      }
      // Select one eligible tile per frame, preferring the tracked tile.
      // A second burst on a locked center can only wait out its 1 s mark.
      retry = Infinity;
      let launched = false;
      for (let tile = 0; tile < 2 && ammo; tile++) {
        if (mark[tile] <= now) continue;
        const ready = Math.max(locked[tile], now + Number(launched));
        if (ready > now) {
          if (ready < mark[tile]) retry = Math.min(retry, ready);
          continue;
        }
        mark[tile] = 0;
        locked[tile] = now + p.lock;
        ammo--;
        launched = true;
        if (!tile || p.location === 1) {
          for (let i = 1; i <= p.pulseCount; i++) pulses.push(now + i * fps);
          pulses.sort((a, b) => a - b);
        }
      }
      const spent = launched && !ammo;
      if (spent) shot = external = retry = Infinity;
      while (pulses[0] === now) {
        pulses.shift();
        if (available) amount += p.pulse(bursts);
      }
      return { damage: amount * p.targets, ammo, bursts, spent };
    },
  };
}

export function encounterRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  if (b.operator === 'catap2' && b.skill === 1) return {
    ...morphSlash(b, target, active, primaryOnly), cap: 0, persistent: true, finishChargingAttack: true,
    action: ({ active: on }) => ({ period: on ? 0 : frame(normal.attackInterval), windup: 0, stacks: 0,
      damage: on ? 0 : primaryOnly ? normal.primaryDamage : normal.damage }),
  };
  if (b.operator !== 'clemnt' || b.skill !== 3) return;
  const shell = bombardment(b, target, active, primaryOnly);
  return {
    bombardment: shell, cap: 0, persistent: true, skillDuration: Infinity, ammoCap: shell.ammo,
    action: ({ active: on, stacks }) => ({ period: on ? 0 : frame(normal.attackInterval), windup: 0, stacks,
      damage: on ? 0 : shell.physical(1, stacks) }),
  };
}

export function encounterActivation(b: Build, target: Target, active: Calculation) {
  if (b.operator === 'catap2') return morphSlash(b, target, active, false).castPackets.reduce((sum, p) => sum + p.damage, 0);
  const profile = bombardment(b, target, active, false);
  if (!(profile.injury * profile.strike(0) > 0) && !Number.isFinite(profile.external)) return null;
  const clock = bombardmentClock(profile);
  clock.advance(0, true, true, profile);
  let total = 0;
  while (Number.isFinite(clock.next)) total += clock.advance(clock.next, false, true, profile).damage;
  return total;
}
