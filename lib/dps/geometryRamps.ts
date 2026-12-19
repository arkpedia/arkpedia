import { calculate, mitigate, type Build, type Target } from './calculator';
import { moduleData } from './moduleData';
import { frame, framesPerSecond as fps } from './skillCasts';
import { timingFields } from './timing';
import type { Calculation, Ramp } from './timelineRamps';

type Packets = NonNullable<Ramp['castPackets']>;
interface Window extends Pick<Ramp, 'initial' | 'onEndStacks' | 'afterDuration'> {
  /** Operator lockout in frames. A launched effect may outlive this. */
  duration: number;
  packets: Packets;
  deployment?: boolean;
  single?: boolean;
  basic: (state: Parameters<Ramp['action']>[0]) => { damage: number; stacks: number };
}

// The static activation assumes every contact is available. The HP and
// Timeline clocks replay the very same contacts with actual availability.
export interface ContactState {
  cursed?: boolean;
  cold?: Status[];
  reach?: number;
  pushedAt?: number[];
}
export type Contact = (history: ContactState, available: boolean, stacks: number) => { damage: number; stacks?: number };

function contacts(packets: Packets, initial = 0) {
  const history: ContactState = {};
  let stacks = initial;
  return (at: number, contact: Contact) => {
    const result = contact(history, true, stacks);
    stacks = result.stacks ?? stacks;
    packets.push({ offset: at / fps, damage: result.damage, contact });
  };
}

export function nightmareDuration(rank: number): number {
  return [5, 5, 5, 6, 6, 6, 7, 8, 9, 10][rank - 1];
}

// https://prts.wiki/w/夜魔 — distance is sampled every five frames. Rupture
// settles the difference every two frames (interval 0.066) and on expiry.
// Assume the movement clock starts on application, with uninterrupted travel.
// The blackboard duration here is the duration of the debuff, not SP lockout.
function nightmare(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Window {
  // Dual Personality is determined by the equipped skill even when idle.
  // Only normal Arts hits receive ATK. Rupture uses a flat True amount.
  const atk = moduleData(b)?.talents[0]?.atk ?? ((b.elite === 2 ? .15 : .09) + (b.potential >= 5 ? .03 : 0));
  const arts = mitigate(active.base * (1 + atk), 'Arts', target);
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  const field = timingFields(b);
  const speed = b.moveSpeed ?? target.moveSpeed ?? 1;
  const span = frame(nightmareDuration(b.rank));
  const amount = damage * speed * (1 - .6) * 5 / fps;
  const packets: Packets = [];
  if (amount > 0) {
    const add = contacts(packets);
    add(field('release'), (history, available) => {
      history.cursed = available;
      return { damage: 0 };
    });
    for (let f = 5; f <= span; f += 5)
      add(field('release') + Math.ceil(f / 2) * 2, history => ({ damage: history.cursed ? amount : 0 }));
  }
  return { duration: field('length'), packets, basic: () => ({ damage: arts, stacks: 0 }) };
}

interface Status {
  coldUntil: number;
  frozenUntil: number;
  probability: number;
}

// https://prts.wiki/w/寒檀 — one of four tile centers in the next row of
// the left, right, center cycle. A full 3×4 range with no map-edge clipping.
// Track paired Cold hits since the 15 RES reduction depends on their order.
// Damage samples existing Freeze, then applies one second of friendly Cold.
function santalla(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Window {
  const plan = active.timing!;
  const distance = b.tileDistance ?? 1;
  const row = b.sideTile ? -1 : 0;
  const chance = [-1, 1, 0].map(y =>
    [0, 1, 2, 3].filter(x => Math.hypot(x - distance, y - row) <= 1.5).length / 4);
  const victims = primaryOnly ? 1 : active.targetCount;
  const hit = active.primaryDamage * victims;
  const immune = b.freezeImmune ?? target.frozenImmune ?? false;
  const frozen = immune || target.res <= 0 ? hit
    : calculate(b, { ...target, res: Math.max(0, target.res - 15) }).primaryDamage * victims;
  const packets: Packets = [];
  const add = contacts(packets);
  for (let i = 0; i < plan.count; i++) {
    const at = plan.first + i * plan.period + frame(.6); // estimated descent
    const p = chance[i % 3];
    if (!p) continue;
    add(at, (history, available) => {
      if (!available) return { damage: 0 };
      const states = history.cold ?? [{ coldUntil: 0, frozenUntil: 0, probability: 1 }];
      const next: Status[] = [];
      const merge = (coldUntil: number, frozenUntil: number, probability: number) => {
        const same = next.find(s => s.coldUntil === coldUntil && s.frozenUntil === frozenUntil);
        if (same) same.probability += probability;
        else next.push({ coldUntil, frozenUntil, probability });
      };
      let expected = 0;
      for (const state of states) {
        const cold = state.coldUntil > at ? state.coldUntil : 0;
        const ice = state.frozenUntil > at ? state.frozenUntil : 0;
        expected += state.probability * p * (ice ? frozen : hit);
        merge(cold, ice, state.probability * (1 - p));
        if (cold) merge(0, at + fps, state.probability * p);
        else merge(at + fps, ice, state.probability * p);
      }
      history.cold = next;
      return { damage: expected };
    });
  }
  // The selected deployment-age condition holds for the entire scenario.
  // It modifies every splash attack, not just icicles during the skill.
  const arts = mitigate(active.atk, 'Arts', target) * victims;
  return { duration: plan.duration, packets, basic: () => ({ damage: arts, stacks: 0 }) };
}

// Straight unobstructed lane. Use the ordinary 0.1-tile enemy collision
// radius (https://prts.wiki/w/碰撞体积). Other enemies extend Yato's dash
// even in the HP view, where only hits on the first victim count as damage.
function positions(b: Build, count: number) {
  return Array.from({ length: count }, (_, i) => (b.tileDistance ?? 1) + i * (b.targetSpacing ?? 1));
}

// https://prts.wiki/w/麒麟R夜刀 — 8 tiles per second. The table distance
// threshold (0.2) is smaller than a frame of travel. Test once per frame.
function yato(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Window {
  const enemies = positions(b, active.targetCount);
  const packets: Packets = [];
  const gear = moduleData(b);
  const bolts = gear?.talents[0]?.['attack@atk_scale_1'] ?? .2;
  const demon = gear?.talents[1];
  const bonus = demon?.atk ?? (b.potential >= 5 ? .16 : .13);
  // EXE-X's second modifier applies only during the skill. The first
  // remains for ten seconds, then the extra Arts hit alone continues.
  const base = active.atk - active.base * (bonus + (demon?.['yato2_e_002[atk].atk'] ?? 0));
  const cap = gear?.extra.max_stack_cnt ?? 0;
  const boost = (count: number) => Math.min(count, cap) * (gear?.extra.damage_up ?? 0);
  const initial = b.moduleTalentActive ? cap : 0;
  const add = contacts(packets, initial);
  const spell = active.components.Arts / active.targetCount;
  const basic: Window['basic'] = ({ stacks, lastEnd, time }) => {
    const buffed = lastEnd !== undefined && time < lastEnd + (demon?.duration ?? 10);
    const atk = base + (buffed ? active.base * bonus : 0);
    return { stacks: Math.min(stacks + 1, cap),
      damage: mitigate(atk, 'Physical', target) + mitigate(atk * bolts, 'Arts', target) * (1 + boost(stacks)) };
  };
  // The animation lockout uses the uninterrupted lane length. A missed
  // contact cannot add range or charge EXE-Y on later frames.
  let end = 2;
  for (let f = 1; ; f++) {
    const at = Math.min(end, 8 * f / fps);
    const inReach = (x: number) => Math.abs(x - at) <= .51 + .1;
    const count = enemies.filter(inReach).length;
    if (count) {
      end = Math.min(5, end + .3 * count);
      add(f, (history, available, stacks) => {
        const reach = history.reach ?? 2;
        if (!available || at > reach) return { damage: 0 };
        history.reach = Math.min(5, reach + .3 * count);
        // Simultaneous contacts resolve nearest first.
        const hits = primaryOnly ? Number(inReach(enemies[0])) : count;
        let damage = active.primaryDamage * hits;
        if (!b.moduleTalentActive)
          for (let i = 0; i < hits; i++) damage += spell * boost(stacks + i);
        return { damage, stacks: Math.min(stacks + count, cap) };
      });
    }
    if (at >= end) return { duration: f, packets, deployment: true, basic, initial, afterDuration: demon?.duration ?? 10 };
  }
}

// https://arknights.wiki.gg/wiki/Push — projectile push impulse by force
// minus weight (-2 through +3). A lighter target can travel with the shot.
// https://prts.wiki/w/焰狐龙梓兰 — fixed facing, 10 tiles per second and
// a one-second push cooldown per enemy. Even the largest impulse here
// dissipates enough for the arrow to clear its victim before a second push.
function orchid(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Window {
  const weight = b.weight ?? target.massLevel ?? 3;
  const force = Math.min(3, (b.rank === 10 ? 2 : 1) - weight);
  const impulse = [1, 2, 4, 4.5, 5.3, 5.8][force + 2] ?? 0;
  const enemies = positions(b, primaryOnly ? 1 : active.targetCount);
  // Only the first activation has the longer windup. Power Coating may
  // still be present on later casts. Projectile appears three frames
  // after release. Aim along the lane with standard aligned hurtboxes, no walls or enemy collisions.
  // One frame travels farther than the 0.25-tile trigger threshold.
  const release = (b.activationIndex ? 90 : 110) + 3;
  const packets: Packets = [];
  const add = contacts(packets);
  // With an uninterrupted push the projectile remains in contact longest.
  // A missed early hit delays or prevents the push, shortening that window.
  const displacement = [0];
  for (let speed = impulse; speed > 0; speed -= 9.81 * .5 / fps)
    displacement.push(displacement.at(-1)! + speed / fps);
  const offset = (age: number) => displacement[age] ?? displacement.at(-1)!;
  const latest = enemies.at(-1)! + .6 + displacement.at(-1)!;
  const earliest: number[] = [];
  for (let f = 1; f <= Math.min(frame(30), Math.ceil(latest * fps / 10)); f++) {
    const at = 10 * f / fps;
    const hits = (pushed: number[]) => {
      let count = 0;
      enemies.forEach((x, i) => {
        const distance = at - x - (pushed[i] ? offset(f - pushed[i]) : 0);
        if (Math.abs(distance) > .5 + .1) return;
        pushed[i] ??= f;
        count++;
      });
      return count;
    };
    if (hits(earliest)) add(release + f, (history, available) => ({
      damage: available ? hits(history.pushedAt ??= []) * active.primaryDamage : 0,
    }));
  }
  // The selected talent applies only after the first activation. Assume
  // a fresh 50-attack budget for an enabled later-cast scenario where the
  // number of prior shots is unknown. The skill uses one coated attack.
  const coating = b.moduleTalentActive ? 50 : 0;
  const basic: Window['basic'] = ({ stacks }) => ({
    stacks: Math.max(0, stacks - 1),
    damage: mitigate(stacks ? active.atk : active.atk / active.moduleScale, 'Physical', target),
  });
  return { duration: release, packets, single: true, basic, initial: b.activationIndex ? coating : 0,
    onEndStacks: stacks => Math.max(0, (b.activationIndex ? stacks : coating) - 1) };
}

function windowFor(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Window | undefined {
  if (!active.timing || !active.available || active.custom || b.plotSummon) return;
  switch (b.operator + ':' + b.skill) {
    case 'nightm:2': return nightmare(b, target, active, primaryOnly);
    case 'sntlla:2': return santalla(b, target, active, primaryOnly);
    case 'yato2:3': return yato(b, target, active, primaryOnly);
    case 'orchd2:3': return orchid(b, target, active, primaryOnly);
  }
}

export function geometryRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const plan = windowFor(b, target, active, primaryOnly);
  if (!plan) return;
  return {
    cap: 0, persistent: true, skillDuration: plan.duration / fps, castPackets: plan.packets,
    initial: plan.initial, onEndStacks: plan.onEndStacks, afterDuration: plan.afterDuration,
    ...(plan.deployment && { deploymentSkill: true, keepCycleAfter: true }), ...(plan.single && { oneCast: true }),
    action: state => ({
      period: state.active ? 0 : frame(normal.attackInterval), windup: 0,
      ...(state.active ? { stacks: state.stacks, damage: 0 } : plan.basic(state)),
    }),
  };
}

export function geometryActivation(b: Build, target: Target, active: Calculation): number | undefined {
  return windowFor(b, target, active, false)?.packets.reduce((total, event) => total + event.damage, 0);
}
