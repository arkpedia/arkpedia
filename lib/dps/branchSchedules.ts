import { talentOptions } from './baseTalents';
import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { moduleData } from './moduleData';
import { secondarySkill } from './secondaryData';
import { frame } from './skillCasts';
import { say, type ModelText } from './strings';
import type { ActionTiming } from './timing';

// character_table Hunter trait. Reloading occupies a full base interval,
// independently of the ASPD-adjusted shot. HUN-X grants one extra cartridge
// on the first reload from empty only. See https://prts.wiki/w/莱伊 and /冰酿.
export function hunterBasic(id: string) {
  // Snow Hunter's Rift Cloudbeast only joins on skill activation.
  return id === 'ray' || id === 'coldst' || id === 'snhunt';
}
export function capacity(b: Build) {
  return 4 + 2 * b.elite;
}
export function hunterCycle(b: Build) {
  const extra = moduleData(b)?.trait.extra_add ?? 0;
  const reload = b.character.phases[b.elite].interval + (b.operator === 'ray' ? b.skill === 3 ? -1.2 : 0 : b.skill === 2 ? .8 : 0);
  return { extra, reload: frame(reload) };
}

// A Basic snapshot is one fresh, loaded attack. Use a skill slot only to
// read the shared talent data, which the archive hides for Basic builds.
export function hunterOpeningAttack(b: Build, atk: number) {
  const gear = moduleData(b);
  const first = b.operator === 'ray' ? talentOptions({ ...b, skill: 1 }, gear)?.z?.atk ?? 0 : 0;
  return atk * (1 + first) * (gear?.trait.atk_scale ?? 1.2);
}

export function hunterWindow(b: Build, period: number, duration: number, windup: number, cue: boolean): ActionTiming {
  const { extra, reload } = hunterCycle(b);
  const size = capacity(b);
  let bullets = size - (b.contacts ?? 0);
  const releases: number[] = [];
  const delay = b.operator === 'ray' ? reload * Math.max(0, size - bullets - (bullets === 0 ? extra : 0)) : 0;
  if (b.operator === 'ray') bullets = size;
  for (let cursor = delay; cursor < duration;) {
    if (!bullets) {
      bullets = 1 + extra;
      cursor += reload;
    }
    if (cursor + windup >= duration) break;
    releases.push(cursor + windup);
    cursor += period;
    bullets--;
  }
  return { kind: 'attack', period, duration, ammo: 0, cue, delay, first: releases[0] ?? delay,
    count: releases.length, releases };
}

export function hunterDamage(b: Build, plan: ActionTiming, base: number, atk: number, skill: Record<string, number>,
  target: Target, notes: ModelText[]) {
  const { extra, reload } = hunterCycle(b);
  const n = capacity(b) - (b.contacts ?? 0);
  const talent = talentOptions(b, moduleData(b));
  const cold = b.operator === 'coldst';
  plan.mainBasis = say('scenario.shot');
  const scale = (skill.module_range ?? 1.2) * (skill.atk_scale ?? 1);
  const opening = cold ? atk / (skill.module_scale ?? 1) : atk;
  const z = talent?.z;
  // PRTS 莱伊, talent 2. The stack is granted before damage, including
  // the first shot. The manual count represents preceding contacts.
  // Future contacts follow the same enemy and the actual reload gaps.
  plan.packets = plan.releases!.map((time, i, times) => {
    // PRTS 冰酿 talent 1 checks at attack start, timing from the prior
    // attack's end. A 1.6 s reload alone never qualifies. S2 takes 2.4 s.
    const idle = i ? time - times[i - 1] - plan.period : n ? 0 : reload;
    const pause = idle >= frame(talent?.a['attack@delay'] ?? 2) || (!i && b.moduleTalentActive);
    const gained = z ? Math.min(i + 1, z.max_stack_cnt - (talent?.stacks?.count ?? 0)) * z.atk : 0;
    const raw = cold ? opening * (pause ? talent?.a.atk_scale ?? 1 : 1) : atk + base * gained;
    return mitigate(raw * scale, 'Physical', target) * (skill.module_damage ?? 1);
  });
  notes.push(say('scenario.hunterWindow', { n, count: plan.count, reload: reload / 30, rounds: 1 + extra }));
  notes.push(say(cold ? 'scenario.cold' : 'scenario.ray'));
}

export function overloadWindow(b: Build, plan: ActionTiming, speed: number, length: number, release: number) {
  if (b.operator !== 'tmslot' || b.skill !== 2) return plan;
  const boosted = speed + secondarySkill(b).attack_speed;
  const faster = Math.max(1, Math.round(3000 * b.character.phases[b.elite].interval / Math.min(600, boosted) + 1e-9));
  const releases: number[] = [];
  for (let t = 0; t < plan.duration;) {
    const period = t * 2 >= plan.duration ? faster : plan.period;
    const offset = length ? Math.min(period - 1, Math.round(period * release / length)) : 0;
    if (t + offset < plan.duration) releases.push(t + offset);
    t += period;
  }
  return { ...plan, releases, count: releases.length };
}

// Per-volley figures are snapshots. The activation advances one lock
// independently for each selected drone. Overload starts on the first
// attack begun in the second half. No implicit early cancellation.
export function droneWindow(b: Build, plan: ActionTiming, base: number, atk: number, damage: number,
  s: Record<string, number>, target: Target, notes: ModelText[]) {
  const rock = b.operator === 'rockr' && b.skill === 2;
  const timeslot = b.operator === 'tmslot' && b.skill === 2;
  if (!(plan.count && plan.kind === 'attack')) return;
  plan.mainBasis = say('scenario.ordinaryVolley');
  const trait = moduleData(b)?.trait;
  const initial = trait?.init_atk_scale ?? .2;
  const step = trait?.delta_atk_scale ?? .15;
  const cap = s.module_drone ?? trait?.max_atk_scale ?? 1.1;
  const v = secondarySkill(b);
  const arts = (amount: number) => mitigate(amount, 'Arts', target);
  const aura = s.aura ? arts(atk * s.aura) : 0;
  const direct = damage - arts(atk * cap) * s.drones - aura * plan.period / 30;
  const late = Math.min(plan.count, Math.ceil(plan.duration / (2 * plan.period)));
  const packet = (i: number, overloaded: boolean) => {
    const strength = overloaded ? atk + base * v.atk : atk;
    const ceiling = overloaded && rock ? cap * v.scale : cap;
    const multiplier = b.contacts === 1 ? initial : b.contacts === 2 ? ceiling : Math.min(ceiling, initial + step * i);
    const owner = overloaded ? timeslot ? 0 : arts(strength) : direct;
    return owner + s.drones * arts(strength * multiplier);
  };
  plan.packets = Array.from({ length: plan.count }, (_, i) => packet(i, (rock || timeslot) && i >= late));
  // The timeline can lose contacts during invulnerability. Overload still
  // starts on schedule, even if the first successful hit is in that phase.
  const limit = rock ? cap * v.scale : cap;
  const lock = s.drones && !b.contacts ? Math.ceil((limit - initial) / step - 1e-8) : 0;
  plan.droneLock = { cap: lock };
  if ((rock || timeslot) && late < plan.count) {
    const start = late * plan.period;
    const releases = plan.releases;
    plan.droneLock.overload = {
      start,
      period: releases && releases.length > late + 1 ? releases[late + 1] - releases[late] : plan.period,
      windup: releases ? releases[late] - start : plan.first,
      packets: Array.from({ length: lock + 1 }, (_, i) => packet(i, true)),
    };
  }
  if (aura && s.drones) plan.auraDamage = aura * Math.floor(plan.duration / 30);
  if (s.drones && !b.contacts) notes.push(say('scenario.droneRamp', {
    start: Math.round(initial * 100), step: Math.round(step * 100), max: Math.round(cap * 100),
  }));
  if (rock || timeslot) notes.push(say(rock ? 'scenario.rock' : 'scenario.timeslot', { count: plan.count - late }));
}
