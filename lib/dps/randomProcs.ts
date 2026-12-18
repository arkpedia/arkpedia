import type { Build } from './calculator';
import { casterTiming } from './healing';
import { actionTiming } from './timing';
import { say, type ModelText } from './strings';

const averaged = new Set([
  'note.talent.expected', 'note.packet.cocktail', 'note.packet.afterAlly', 'note.packet.critical',
  'note.packet.success', 'note.packet.spuria', 'note.packet.frightenChance', 'note.packet.preSteal',
  'note.archive.probability', 'module.ammo', 'timing.bombard', 'timing.stun', 'timing.stolen',
  'heal.ansel', 'scenario.average', 'scenario.long', 'recovery.chen', 'note.packet.wisdel',
]);

export function isProcAverage(note: ModelText): boolean {
  return 'key' in note && (averaged.has(note.key) || note.key.startsWith('average.'));
}

// GEE-X first rolls for all four effects together. A failed roll still
// chooses one of the four. https://prts.wiki/w/阿 (第一天赋)
export const aakChance = (all = 0) => all + (1 - all) / 4;

// The unit starts on a fresh target. Repeat volleys at the actual frame
// cadence, discarding stale rolls when their debuff expires. Contacts sharing
// a frame resolve in order, each applying before its own damage calculation.
// A debuff refreshes rather than stacking. An unlimited skill shows the
// steady rate. Average over a finite activation including the first volley.
export function uptime(b: Build, period: number, seconds: number, chance: number, contacts = 1) {
  const plan = actionTiming(b, period);
  const prior = Math.max(0, Math.ceil(Math.round(seconds * 30) / Math.round(period * 30)) - 1);
  const count = plan?.count || 1;
  const miss = 1 - chance;
  let absent = 0;
  for (let i = 0; i < count; i++) {
    const previous = plan?.kind === 'unbounded' ? prior : Math.min(i, prior);
    for (let j = 1; j <= contacts; j++) absent += miss ** (previous * contacts + j);
  }
  return 1 - absent / (count * contacts);
}

type Values = Record<string, number>;
const pct = (n: number) => Math.round(n * 1000) / 10;

export function averageCinder(b: Build, skill: Values, interval: number, module: Values | undefined, notes: ModelText[]) {
  if (b.reedCinder !== undefined || !b.elite || b.skill === 3) return;
  const period = skill.period ?? interval;
  const chance = module?.prob ?? .3;
  const duration = module?.duration ?? 6;
  if (b.skill === 2 && b.includeCaster) {
    // Track the two independent release clocks against a single enemy.
    // Fireballs precede ordinary shots on the same frame. Earlier rolls
    // are independent and refresh Cinder, including each roll in a volley.
    const balls = actionTiming(b, period);
    const shots = casterTiming(b, skill, interval);
    if (balls?.count && shots.count) {
      const events = [
        ...Array.from({ length: balls.count }, (_, i) => ({ frame: balls.first + i * balls.period, hits: skill.hits, ordinary: false })),
        ...Array.from({ length: shots.count }, (_, i) => ({ frame: shots.first + i * shots.period, hits: 1, ordinary: true })),
      ].sort((a, b) => a.frame - b.frame);
      let active = 0, oldest = 0, shotSum = 0, ballSum = 0;
      for (const event of events) {
        while (events[oldest].frame <= event.frame - Math.round(30 * duration)) active -= events[oldest++].hits;
        for (let i = 0; i < event.hits; i++) {
          const coverage = 1 - (1 - chance) ** ++active;
          if (event.ordinary) shotSum += coverage;
          else ballSum += coverage;
        }
      }
      const shotMean = shotSum / shots.count;
      const ballMean = ballSum / (balls.count * skill.hits);
      skill.ordinary_scale = 1 + (skill.final_scale - 1) * shotMean;
      skill.final_scale = 1 + (skill.final_scale - 1) * ballMean;
      notes.push(say('average.dualCinder', { chance: pct(chance), duration, shots: pct(shotMean), balls: pct(ballMean) }));
      return;
    }
  }
  const coverage = uptime(b, period, duration, chance, skill.hits);
  skill.final_scale = 1 + (skill.final_scale - 1) * coverage;
  notes.push(say('average.cinder', { chance: pct(chance), duration, coverage: pct(coverage) }));
}

// Crit and shred on the same attack are correlated. A normal hit only
// benefits from a previous proc. Never mitigate an averaged DEF or ATK.
export function schwarzHit(b: Build, s: Values, interval: number, defense: number, raw: number,
  module: Values | undefined, hit: (raw: number, def: number) => number, notes: ModelText[]) {
  const chance = s.proc_chance ?? 1;
  const shred = -(module?.def ?? (b.elite === 2 ? -.2 : -.1));
  const reduced = defense * (1 - shred);
  const coverage = b.skill === 1 ? chance : uptime(b, interval, module?.defdown_duration ?? 5, chance);
  notes.push(say(chance === 1 ? 'note.schwarzFull' : 'average.schwarz', { def: pct(shred), coverage: pct(coverage) }));
  return hit(raw, defense) * (1 - coverage) + hit(raw, reduced) * (coverage - chance)
    + hit(raw * (s.proc_scale ?? 1), reduced) * chance;
}

// https://prts.wiki/w/祐天寺若麦 — Fragile is checked before each damage
// event. The SD archive has no sub-hit cues, so group contacts by volley,
// advancing the roll count separately for heavy and light packets.
export function nyamuVolley(b: Build, interval: number, talent: Values, heavy: number, light: number,
  notes: ModelText[]) {
  const period = Math.round(interval * 30);
  const count = actionTiming(b, interval)?.count || 1;
  const prior = Math.ceil(talent['weak[limit]'] * 30 / period) - 1;
  const hits = b.skill === 1 ? 3 : 8;
  let sum = 0;
  for (let volley = 0; volley < count; volley++) {
    for (let hit = 0; hit < hits; hit++) {
      const trials = Math.min(volley, prior) * hits + hit + 1;
      const active = 1 - (1 - talent.prob) ** trials;
      sum += (hit % 4 ? light : heavy) * (1 + active * (talent.damage_scale - 1));
    }
  }
  notes.push(say('average.fragile', { chance: pct(talent.prob), duration: talent['weak[limit]'] }));
  return sum / count;
}
