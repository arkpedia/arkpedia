import { calculate, type Build, type Target } from './calculator';
import { selfHp } from './healing';
import { moduleData } from './moduleData';
import { frame, framesPerSecond as fps } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';
import { timingFields } from './timing';

// https://prts.wiki/w/史尔特尔 — Twilight has an 18-frame startup. HP
// loss resolves every six frames, starting at zero and increasing linearly
// to 20% per second at 60 s. Without healing, fatal damage precedes the cap.
const startup = frame(.6);
const tick = frame(.2);
function fractionLost(n: number) {
  return (n * (n - 1) / 2) * (.2 / 60) * (tick / fps) ** 2;
}
let fatalTick = 1;
while (fractionLost(fatalTick) < 1) fatalTick++;
const fatal = startup + tick * fatalTick;

export function surtrRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  if (b.operator !== 'surtr' || b.skill !== 3 || b.elite !== 2 || active.custom) return;
  const base = selfHp(b, {});
  const rank = b.character.skills.find(s => s.slot === 3)?.ranks[b.rank - 1];
  if (!base || !rank?.heal_flat) return;
  const max = base + rank.heal_flat;
  const ash = moduleData(b)?.talents[1];
  const duration = ash?.['surtr_t_2[withdraw].interval'] ?? (b.potential >= 3 ? 9 : 8);
  const boost = ash?.['surtr_t_2[withdraw].attack_speed'] ?? 0;
  // The response view can select the post-lethal state manually. In a
  // timeline the live HP clock decides when to use the faster cycle.
  const early = boost && b.moduleTalentActive ? calculate({ ...b, moduleTalentActive: false }, target) : active;
  const late = boost && !b.moduleTalentActive ? calculate({ ...b, moduleTalentActive: true }, target) : active;
  const field = timingFields(b);
  const damage = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  return {
    cap: 0, persistent: true, oneCast: true, retreats: true,
    delay: startup / fps, changeAt: fatal / fps, perSecond: true, skillDuration: fatal / fps + duration,
    self: { initial: base, max, atTime: elapsed => {
      const frames = Math.floor(elapsed * fps + 1e-8) - startup;
      if (frames < 0) return base;
      return Math.max(1, max * (1 - fractionLost(Math.floor(frames / tick))));
    } },
    action: state => {
      if (!state.active) return { period: frame(normal.attackInterval), windup: 0, damage: state.lastEnd === undefined ? damage(normal) : 0, stacks: 0 };
      const phase = frame(state.elapsed) >= fatal ? late : early;
      const period = frame(phase.attackInterval);
      const release = Math.round(period * field('release') / field('length'));
      return { period, windup: release + (state.elapsed === 0 ? startup : 0), stacks: 0,
        damage: frame(state.elapsed) < startup ? 0 : damage(phase) };
    },
  };
}
