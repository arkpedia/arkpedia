import { talentOptions } from './baseTalents';
import { calculate, mitigate, type Build, type Target } from './calculator';
import { moduleData } from './modules';
import { secondaryTalent } from './secondaryData';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';
import { droneContact } from './variableTiming';

// https://prts.wiki/w/卡达 — only changing target or redeploying resets
// ordinary focus. The original drone keeps its lock in both directions.
// Extra drones begin at first contact on every release.
export function droneRamp(b: Build, target: Target, normal: Calculation, active: Calculation): Ramp | undefined {
  const id = b.operator;
  const plan = active.timing;
  const gold = id === 'gdglow';
  const lappland = id === 'whitw2';
  const double = id === 'malist' && b.skill === 2;
  if (b.skill && (!plan || active.effects.some(e => e.activation)
    || gold && b.variableMode || !gold && !plan.droneLock && !double && !(lappland && b.skill === 1))) return;

  const gear = moduleData(b);
  const initial = gear?.trait.init_atk_scale ?? .2;
  const step = gear?.trait.delta_atk_scale ?? .15;
  const unlocked = lappland && talentOptions({ ...b, skill: 1 }, gear);
  const bonus = unlocked && unlocked.stacks?.count ? unlocked.a.scale : 1;
  const ceiling = (gear?.trait.max_atk_scale ?? 1.1) * bonus;
  const limit = Math.ceil((ceiling - initial) / step - 1e-8);
  const multiplier = (n: number) => Math.min(ceiling, initial + step * n);
  // Basic archive packets omit all caster talents. S1 is an ordinary
  // additive buff on every caster here, including an owner-only crit for
  // Minimalist. Use it to resolve module, potential and chosen conditions.
  const s1 = calculate({ ...b, skill: 1, actors: id === 'malist' ? 1 : 0, contacts: 0, variableMode: 0 }, target);
  const buff = b.character.skills[0].ranks[b.rank - 1];
  const base = s1.atk - normal.base * (buff.atk ?? 0);
  const speed = s1.attackSpeed - (buff.attack_speed ?? 0);
  const period = Math.max(1, Math.round(3000 * b.character.phases[b.elite].interval / speed + 1e-9));
  const pierce = gold && b.elite === 2 ? gear?.talents[1]?.magic_resist_penetrate_fixed ?? (b.potential >= 6 ? 18 : 15) : 0;
  const effective = { ...target, res: Math.max(0, target.res - pierce) };
  const basic = mitigate(base, 'Arts', effective);
  const arts = mitigate(active.atk, 'Arts', effective);
  const owner = id === 'malist' ? s1.damage * base / s1.atk : basic;
  const body = gold && b.skill === 3 ? 0 : 1;
  const drones = active.strikes / (double ? 2 : 1) - body;
  const clock = { period: plan?.period || period, windup: plan?.first ?? 0 };
  const ordinary = { period, windup: 0 };

  // Per-drone expectation, including a possible reset on the last skill
  // contact. Never show a deterministic lock count for this distribution.
  if (gold && b.elite && b.skill && drones) {
    const blast = secondaryTalent(b, 0)['attack@atk_scale_2'];
    // All additional drones start fresh together. Cache the expectation
    // by successful contact count, independent of the original drone.
    const extra: number[] = [];
    let state = [1];
    const added = (hits: number) => {
      while (extra.length <= hits) {
        const roll = droneContact(state, initial, step, ceiling, blast);
        state = roll.state;
        extra.push((drones - 1) * roll.scale);
      }
      return extra[hits];
    };
    return { cap: 0, persistent: true, action: ({ active: on, hits, droneLock }) => {
      const roll = droneContact(droneLock, initial, step, ceiling, on ? blast : 0);
      return { ...(on ? clock : ordinary), droneLock: roll.state, stacks: 0,
        damage: on ? arts * (body + roll.scale + added(hits)) : owner + basic * roll.scale };
    } };
  }

  const packets = plan?.packets;
  const overload = plan?.droneLock?.overload;
  const transition = overload && overload.start / framesPerSecond;
  const snapshot = double || lappland && b.skill === 1;
  const fixed = !snapshot && b.contacts;
  const basicCap = fixed ? 0 : limit;
  const cap = b.skill && !drones ? 0 : plan?.droneLock?.cap ?? basicCap;
  const attached = (lappland && b.skill === 1 ? 2 : 1) + (unlocked && unlocked.stacks?.count === 3 ? 1 : 0);
  return { cap, basicCap, persistent: true, initial: snapshot && b.contacts ? b.contacts - 1 : 0,
    skillDuration: lappland && b.skill === 1 ? Infinity : undefined,
    aura: plan?.auraDamage ? plan.auraDamage / Math.floor(plan.duration / framesPerSecond) : undefined,
    downtime: id === 'rockr' && plan && overload ? plan.duration / (2 * framesPerSecond) : undefined,
    transition,
    // Extra drones may still be building focus even after the original caps.
    perSecond: drones > attached,
    action: ({ active: on, stacks, hits, elapsed }) => {
      const level = fixed === 2 ? ceiling : multiplier(stacks);
      if (!on) return { ...ordinary, stacks: Math.min(basicCap, stacks + 1), damage: owner + attached * basic * level };
      if (!drones && !packets) return { ...clock, stacks, damage: active.damage };
      if (double) {
        // https://prts.wiki/w/至简 — both contacts inherit S2's multiplier.
        const scale = b.character.skills[1].ranks[b.rank - 1].atk_scale;
        return { ...clock, stacks: Math.min(limit, stacks + 2),
          damage: scale * (owner * 2 + drones * basic * (level + multiplier(stacks + 1))) };
      }
      const next = Math.min(cap, stacks + 1);
      if (!packets) return { ...clock, stacks: next, damage: arts * (body + drones * level) };
      const phase = overload && frame(elapsed) >= overload.start ? overload : undefined;
      const sequence = phase?.packets ?? packets;
      const packet = (n: number) => sequence[Math.min(n, sequence.length - 1)];
      const inherited = Math.min(drones, attached);
      // A packet includes one owner plus all drones at the same lock.
      // Weight two such packets to keep the owner exactly once.
      const damage = drones > inherited ? packet(hits) + (packet(stacks) - packet(hits)) * inherited / drones : packet(stacks);
      return { stacks: drones ? next : stacks, period: phase?.period ?? clock.period, windup: phase?.windup ?? clock.windup, damage };
    } };
}
