import { reactiveRamp } from './reactiveRamps';
import { summonRamp } from './summonRamps';
import { liberatorRamp } from './liberatorRamps';
import { ammoRamp, magazine } from './ammoRamps';
import { offskillRamp } from './offskillRamps';
import { skillWindow } from './skillWindows';
import { additionalRamp } from './additionalRamps';
import { calculate, mitigate, type Build, type Target } from './calculator';
import { arrowVolley, stealStats, theftVolley } from './contactSchedules';
import { moduleData } from './modules';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond, type Cast } from './skillCasts';
import { speedCycle, timingFields } from './timing';

export type Calculation = ReturnType<typeof calculate>;

interface State {
  /** Successful attacks in this window, independent of hit/target count. */
  hits: number;
  stacks: number;
  active: boolean;
  ammo?: number;
  lastReload?: boolean;
  impact?: true;
  chargeTime?: number;
  castIndex?: number;
  selfHp?: number;
  hpRatio?: number;
  maxHp?: number;
  droneLock?: readonly number[];
  /** Seconds into the cast and encounter respectively. */
  elapsed: number;
  time: number;
}

export interface Ramp {
  cap: number;
  summon?: boolean;
  summonTotal?: number;
  oneCast?: true;
  closingDamage?: (stacks: number) => number;
  penetration?: number;
  initial?: number;
  persistent?: boolean;
  fromDeployment?: true;
  maxAttacks?: number;
  basicCap?: number;
  finishChargingAttack?: boolean;
  expiry?: number;
  gainEvery?: number;
  skillDuration?: number;
  delay?: number;
  reactive?: {
    when: 'active' | 'inactive' | 'always';
    damage?: (state: State) => number;
    stacks?: (state: State) => number;
    cooldown?: number;
    delay?: number;
    only?: boolean;
    once?: boolean;
    endDelay?: number;
    useAction?: boolean;
  };
  spCost?: number;
  idleCharge?: { initial: number; duration: number; retainCharge?: boolean; stored?: number };
  extraTicks?: { frame: number; damage: (chargeTime: number) => number }[];
  finishSequence?: { offset: number; damage: number }[];
  delayed?: { offset: number; damage: number }[];
  ammoAfterFirst?: number;
  repeatDuration?: number;
  self?: { initial: number; max: number; onCast?: (hp: number) => number; onEnd?: (hp: number) => number; onSecond?: (hp: number, active: boolean) => number; onReact?: (hp: number) => number };
  downtime?: number;
  permanentAfterFirst?: boolean;
  dot?: number;
  aura?: number;
  resetOnInterrupt?: boolean;
  resetHitsOnInterrupt?: true;
  onEndStacks?: (stacks: number) => number;
  ammoCap?: number;
  initialAmmo?: number;
  onCastAmmo?: (ammo: number) => number;
  onEndAmmo?: (ammo: number) => number;
  /** Closing hit defaults to the cast end. A scripted release may precede it. */
  finishDamage?: number;
  finishOffset?: number;
  finishRequiresHits?: number;
  finishRequiresStacks?: number;
  /** Once frozen, the skill maintains Freeze until the closing hit. */
  holdAtCap?: true;
  perSecond?: boolean;
  transition?: number;
  /** A continuous channel displays the tick just applied until its next tick. */
  channel?: boolean;
  /** Period and windup are frames. Stacks is the state after a successful hit. */
  action(state: State): { damage: number; stacks: number; period: number; windup: number; ammo?: number; reload?: boolean; selfHp?: number; droneLock?: readonly number[] };
}

// Per-release pricing shared with the existing activation totals. Rates use
// the next action, with speed sampled at the start of each attack cycle.
export function skillRamp(b: Build, target: Target, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const timing = active.timing;
  const { atk, base, attackSpeed } = active;
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  const targets = primaryOnly ? 1 : active.targetCount;
  const field = timingFields(b);
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  if (!rank) return;
  const key = b.operator + ':' + b.skill;
  const cadence = { period: timing?.period ?? frame(active.attackInterval), windup: timing?.first ?? 0 };
  const increasing = (cap: number, price: (s: State) => number): Ramp => ({
    cap, action: state => ({ ...cadence, damage: price(state), stacks: Math.min(cap, state.stacks + 1) }),
  });
  switch (key) {
    case 'qiubai:3': case 'ines:2': case 'veen:2': case 'vulpis:3': {
      const cycle = speedCycle(b, attackSpeed, timing?.duration ?? frame(rank.duration));
      const cap = key === 'qiubai:3' ? rank.max_stack_cnt
        : key === 'ines:2' ? field('speedCap') / field('gain') : field('cap');
      const stolen = key === 'ines:2' && !b.moduleTalentActive
        ? calculate({ ...b, moduleTalentActive: true }, target).damage : damage;
      return { cap, action: ({ stacks, elapsed }) => ({
        ...cycle(stacks, frame(elapsed)),
        stacks: Math.min(cap, stacks + 1),
        damage: key === 'veen:2' ? damage * (atk + base * field('increment') * stacks) / atk : stacks ? stolen : damage,
      }) };
    }
    case 'puzzle:2':
      return { ...increasing(field('cap'), () => active.components.Physical),
        dot: mitigate(atk * field('dot'), 'Arts', target), expiry: field('lifetime') };
    case 'surfer:2':
      return increasing(field('limit') / field('steal'), ({ stacks }) =>
        mitigate(atk, 'Physical', { ...target, def: Math.max(0, target.def - stacks * field('steal')) }));
    case 'pepe:3': case 'kichi:1': {
      const step = base * field('increment') * active.moduleScale;
      return increasing(field('cap'), ({ stacks }) => targets * active.moduleDamage *
        mitigate(atk + step * stacks, 'Physical', target));
    }
    case 'thorn2:3':
      return { channel: true, ...increasing(field('cap'), ({ stacks }) => {
        const res = Math.max(0, target.res * (1 + field('resistance') + stacks * field('resistanceStep')));
        return targets * mitigate(atk * (rank.atk_scale + stacks * field('increment')), 'Arts', { ...target, res });
      }) };
    case 'logos:2': {
      // Remove only the average lock bonus. Lexical Evolution, the flat
      // vulnerability and module damage retain their existing weighting.
      const ticks = timing!.count, cap = rank.lock_cap;
      const mean = cap * (ticks - (cap + 1) / 2) / ticks;
      const res = active.hit?.res ?? Math.max(0, target.res + (secondaryTalent(b, 1).magic_resistance ?? 0));
      const step = mitigate(atk * rank.lock_step, 'Arts', { ...target, res });
      return { ...increasing(cap, ({ stacks }) => damage + (stacks - mean) * step), resetOnInterrupt: true, channel: true };
    }
    case 'billro:3': {
      const increment = b.contacts ? secondarySkill(b)['attack@damage_scale'] : 0;
      return { ...increasing(increment ? 5 : 0, ({ stacks, elapsed }) => damage * (1 + stacks * increment)
        * (atk - base * rank.atk * (1 - Math.floor(elapsed + 1e-8) / 20)) / atk), perSecond: true };
    }
    case 'kroos2:2':
      return { cap: field('double'), action: ({ stacks }) => ({ ...cadence,
        stacks: Math.min(field('double'), stacks + 2), damage: stacks >= field('double') ? damage * 2 : damage }) };
    case 'yato2:1':
      return { cap: 3, action: ({ stacks }) => ({ ...cadence,
        stacks: (stacks + 1) % 3, damage: stacks === 2 ? 3 * damage : damage }) };
    case 'closur:3': {
      const { attack_trigger_cnt, max_trigger_cnt } = secondarySkill(b);
      const limit = primaryOnly ? 1 : Math.min(max_trigger_cnt + 1, b.targetCount ?? 1);
      return { cap: limit, initial: 1, action: ({ stacks, hits }) => ({ ...cadence,
        stacks: Math.min(limit, 1 + Math.floor((hits + 1) / attack_trigger_cnt)), damage: damage * stacks }) };
    }
  }
}

export function timelineRamp(b: Build, t: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const window = reactiveRamp(b, t, normal, active, primaryOnly)
    ?? summonRamp(b, t, normal, active, primaryOnly)
    ?? skillWindow(b, t, normal, active, primaryOnly)
    ?? liberatorRamp(b, t, normal, active, primaryOnly)
    ?? ammoRamp(b, t, normal, active, primaryOnly)
    ?? offskillRamp(b, t, normal, active, primaryOnly);
  if (window) return window;
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1] ?? {};
  const period = active.timing?.period || frame(active.attackInterval);
  const skill = { period, windup: active.timing?.first ?? 0 };
  const basic = { period: frame(normal.attackInterval), windup: 0 };
  const gear = moduleData(b);
  if (b.operator === 'typhon' && b.elite) {
    const a = secondaryTalent(b, 0);
    const cap = a.max_stack_cnt;
    const targets = active.targetCount;
    const arrows = arrowVolley(b, { ...rank, module_damage: active.moduleDamage }, active.atk, t, targets);
    // Basic archive attacks don't run the skill module or talent pipeline.
    const heavy = b.moduleActive && gear?.code === 'SIE-X'
      ? gear.groups.find(g => g.values.value === 3)?.values.atk_scale ?? 1 : 1;
    const far = b.moduleActive && gear?.code === 'SIE-Y' ? 1 + gear.trait.damage_scale : 1;
    const basicArrow = arrowVolley(b, { module_damage: far }, normal.atk * heavy, t, 1);
    const later = b.skill === 2 && b.activationIndex;
    const initial = later ? b.contacts || cap : b.contacts ?? 0;
    // PRTS 提丰 talent 1. The opening arrow bonus is skill-only and
    // refreshes each cast. Penetration lasts independently between casts.
    return { cap, persistent: true, initial, penetration: a.def_penetrate, expiry: a.duration ?? (b.elite === 2 ? 8 : 3),
      permanentAfterFirst: b.skill === 2 && !later,
      ...(b.skill === 3 && magazine(active.timing!.ammo, active.timing!.count, active.timing!.duration)),
      action: ({ active: on, hits, stacks }) => {
        if (!on) return { ...basic, ...basicArrow(stacks, Infinity) };
        const hit = arrows(stacks, hits);
        return { ...skill, stacks: hit.stacks, damage: hit.damage / (primaryOnly ? targets : 1),
          ...(b.skill === 3 && { ammo: Math.max(0, active.timing!.ammo - hits - 1) }) };
      } };
  }
  if (b.operator === 'narant' && b.elite && !(b.skill === 1 && b.position)) {
    const { atk, cap } = stealStats(b);
    const initial = b.contacts ?? 0;
    const scale = b.moduleActive && gear?.code === 'LPS-X' ? gear.trait.atk_scale : 1;
    const strike = theftVolley({ ...b, skill: 0 }, { module_scale: scale }, (normal.atk + initial * atk) * scale, t);
    const volley = theftVolley(b, { ...rank, module_scale: active.moduleScale }, active.atk, t);
    return { cap, initial, persistent: true, finishChargingAttack: b.skill === 2, action: ({ stacks, active }) =>
      active ? { ...skill, ...volley(stacks) } : { ...basic, ...strike(stacks) } };
  }
  const reap = gear?.talents[0];
  if (b.operator === 'cerber' && reap?.delta_atk_scale) {
    const effective = { ...t, res: Math.max(0, t.res - (gear?.trait.magic_resist_penetrate_fixed ?? 0)) };
    const cap = Math.round((reap.max_atk_scale - reap.basic_atk_scale) / reap.delta_atk_scale);
    const ordinary = mitigate(normal.atk + t.def * reap.basic_atk_scale, 'Arts', effective);
    return { cap, persistent: true, action: state => ({
      ...(state.active ? skill : basic), stacks: Math.min(cap, state.stacks + 1),
      damage: (state.active ? active.damage : ordinary) + mitigate(t.def * state.stacks * reap.delta_atk_scale, 'Arts', effective),
    }) };
  }
  return skillRamp(b, t, active, primaryOnly) ?? additionalRamp(b, t, normal, active, primaryOnly);
}

export interface RampStep {
  time: number;
  stacks: number;
  hits: number;
  period: number;
  openingDamage?: number;
  reactionDamage?: number;
  chargeStart?: number;
  castIndex?: number;
  selfHp?: number;
  ammo?: number;
  lastReload?: boolean;
  finishDamage?: number;
  droneLock?: readonly number[];
}

export function traitCharge(ramp: Ramp, time: number, start = -(ramp.idleCharge?.initial ?? 0)) {
  if (ramp.idleCharge) return Math.min(ramp.idleCharge.duration, Math.floor(time - start + 1e-8));
}

// One state machine is replayed for both HP and the plotted rates. Casts
// can be appended during the fight by the Offensive Recovery clock.
export function rampClock(ramp: Ramp, casts: readonly Cast[], extend?: (frames: number, end?: number) => void, hitInterval = 0) {
  let stacks = ramp.persistent ? ramp.initial ?? 0 : 0;
  if (ramp.basicCap && casts[0]?.start !== 0) stacks = Math.min(ramp.basicCap, stacks);
  let hits = 0;
  let cast: Cast | undefined;
  let index = 0;
  let tick = Infinity;
  let expires = stacks ? ramp.expiry ?? Infinity : Infinity;
  let passive = ramp.gainEvery ?? Infinity;
  let second = ramp.self?.onSecond ? 1 : Infinity;
  let transition = Infinity;
  let droneLock: readonly number[] | undefined;
  let finish = Infinity;
  let ammo = ramp.initialAmmo;
  let lastReload = false;
  let chargeStart = -(ramp.idleCharge?.initial ?? 0);
  let selfHp = ramp.self?.initial;
  const incomingPeriod = ramp.reactive && hitInterval > 0 ? Math.max(1, frame(hitInterval)) : Infinity;
  let incoming = incomingPeriod / framesPerSecond;
  let reactionReady = 0;
  let extra = Infinity;
  let tickIndex = 0;
  const pending: { time: number; packet: number; closing?: boolean }[] = [];
  let cycle = 0;
  const state = (time: number): State => ({
    time, stacks, hits, ammo, lastReload, droneLock, selfHp, castIndex: Math.max(0, index - 1),
    chargeTime: traitCharge(ramp, cast?.start ?? time, chargeStart), active: !!cast, elapsed: cast ? time - cast.start : 0 });
  const ordinary = ramp.persistent ? ramp.action(state(0)) : undefined;
  let reload = ordinary?.reload;
  let period = ordinary?.period ?? 0;
  let shot = period ? period / framesPerSecond : Infinity;
  const now = (time: number): RampStep => ({
    time, stacks, hits, period, droneLock, selfHp, castIndex: Math.max(0, index - 1),
    ...(ramp.idleCharge && { chargeStart }), ...(ammo !== undefined && { ammo, lastReload }) });
  const plus = (time: number, frames: number) => Math.abs(time * framesPerSecond - frame(time)) < 1e-8
    ? (frame(time) + frames) / framesPerSecond : time + frames / framesPerSecond;
  function extraPackets(time: number, model: Ramp, available: boolean) {
    let damage = 0;
    while (extra === time && cast && model.extraTicks) {
      if (available) damage += model.extraTicks[tickIndex].damage(traitCharge(ramp, cast.start, chargeStart) ?? 0);
      const next = model.extraTicks[++tickIndex];
      extra = next ? plus(cast.start, next.frame) : Infinity;
    }
    return damage;
  }
  function schedule(model: Ramp, start: number) {
    if ((!cast && !model.persistent) || (cast && model.reactive?.only) || (cast && hits >= (index > 1 && model.ammoAfterFirst || model.maxAttacks || Infinity))) {
      shot = Infinity;
      period = 0;
      return;
    }
    const next = model.action(state(start));
    reload = next.reload;
    period = next.period;
    cycle = plus(start, period + (cast && start === cast.start && model.delay ? frame(model.delay) : 0));
    shot = cast ? plus(start, next.windup) : cycle;
  }
  return {
    get basicShot() { return cast || reload ? Infinity : shot; },
    get next() { return Math.min(shot, tick, incoming, extra, pending[0]?.time ?? Infinity, expires, finish, passive, second, transition, casts[index]?.start ?? Infinity, cast?.end ?? Infinity); },
    now,
    advance(time: number, model: Ramp, available: boolean, hpRatio?: number, maxHp?: number) {
      let damage = extraPackets(time, model, available);
      let reactionDamage: number | undefined;
      let openingDamage: number | undefined;
      if (time === expires) {
        stacks = 0;
        expires = tick = Infinity;
      }
      if (time === passive) {
        stacks = Math.min(model.cap, stacks + 1);
        passive = stacks < model.cap ? time + model.gainEvery! : Infinity;
      }
      if (time === second) {
        if (available && model.aura) damage += model.aura;
        if (model.self?.onSecond) selfHp = model.self.onSecond(selfHp!, !!cast);
        second = plus(time, framesPerSecond);
      }
      if (time === transition) transition = Infinity;
      let finishDamage: number | undefined;
      if (time === finish) {
        if (available && hits >= (model.finishRequiresHits ?? 0) && stacks >= (model.finishRequiresStacks ?? 0)) {
          finishDamage = model.closingDamage?.(stacks) ?? model.finishDamage;
          damage += finishDamage ?? 0;
        }
        finish = Infinity;
      }
      if (time === cast?.end) {
        if (model.finishSequence) {
          model.finishSequence.forEach(({ offset }, packet) => pending.push({ time: plus(time, frame(offset)), packet, closing: true }));
          pending.sort((a, b) => a.time - b.time);
        }
        if (model.idleCharge) {
          const stored = cast.banked || model.idleCharge.retainCharge ? cast.start - chargeStart : 0;
          chargeStart = time - stored;
        }
        if (model.self?.onEnd) selfHp = model.self.onEnd(selfHp!);
        cast = undefined;
        extra = Infinity;
        transition = Infinity;
        if (!model.self?.onSecond) second = Infinity;
        hits = 0;
        if (!model.persistent && !model.dot) {
          stacks = 0;
          expires = Infinity;
        }
        if (model.onEndStacks) stacks = model.onEndStacks(stacks);
        if (model.onEndAmmo && ammo !== undefined) ammo = model.onEndAmmo(ammo);
        if (model.basicCap) stacks = Math.min(stacks, model.basicCap);
        schedule(model, time + (model.downtime ?? 0));
      }
      if (time === casts[index]?.start) {
        // Narantuya S2 can activate on the same frame that earns its last
        // SP. The charging projectile still deals damage and grants theft.
        if (model.finishChargingAttack && shot === time && available && !reload) {
          const result = model.action(state(time));
          damage += result.damage;
          droneLock = result.droneLock;
          ammo = result.ammo ?? ammo;
          lastReload = false;
          stacks = result.stacks;
        }
        cast = casts[index++];
        reactionReady = plus(time, frame(model.reactive?.delay ?? 0));
        if (model.self?.onCast) selfHp = model.self.onCast(selfHp!);
        if (model.extraTicks?.length) {
          tickIndex = 0;
          extra = plus(time, model.extraTicks[0].frame);
          damage += extraPackets(time, model, available);
        }
        hits = 0;
        if (!model.persistent) stacks = model.initial ?? 0;
        if (index > 1 && model.ammoAfterFirst) ammo = model.ammoAfterFirst;
        else if (model.onCastAmmo && ammo !== undefined) {
          ammo = model.onCastAmmo(ammo);
          lastReload = false;
        }
        if (model.finishDamage || model.closingDamage) finish = model.finishOffset === undefined ? cast.end : plus(time, frame(model.finishOffset));
        if ((model.perSecond || model.aura) && !model.self?.onSecond) second = plus(time, framesPerSecond);
        if (model.transition) transition = plus(time, frame(model.transition));
        if (cast.start === cast.end) { shot = time; reload = false; }
        else schedule(model, time);
      }
      if (time === incoming) {
        incoming = plus(time, incomingPeriod);
        const response = model.reactive;
        if (response && available && time >= reactionReady &&
            (response.when === 'always' || (response.when === 'active') === !!cast)) {
          const before = { ...state(time), impact: true as const, hpRatio, maxHp };
          const result = response.useAction ? model.action(before) : undefined;
          const amount = result?.damage ?? response.damage?.(before) ?? 0;
          if (model.self?.onReact) selfHp = model.self.onReact(selfHp!);
          if (response.once) reactionDamage = amount;
          damage += amount;
          stacks = result?.stacks ?? response.stacks?.(before) ?? stacks;
          if (result) {
            hits++;
            ammo = result.ammo ?? ammo;
          }
          reactionReady = response.once ? Infinity : plus(time, result?.period ?? frame(response.cooldown ?? 0));
          if (cast && (response.endDelay !== undefined || (result && ammo === 0))) {
            extend?.(0, plus(time, Math.max(1, frame(response.endDelay ?? 0))));
          }
        }
      }
      const prior = stacks;
      if (shot === time) {
        if (available || reload) {
          const result = model.action({ ...state(time), impact: true, hpRatio, maxHp });
          stacks = result.stacks;
          selfHp = result.selfHp ?? selfHp;
          droneLock = result.droneLock;
          ammo = result.ammo ?? ammo;
          lastReload = !!result.reload;
          if (!result.reload) {
            damage += result.damage;
            if (cast && model.delayed) {
              model.delayed.forEach(({ offset }, packet) => pending.push({ time: plus(time, frame(offset)), packet }));
              pending.sort((a, b) => a.time - b.time);
            }
            hits++;
            if (model.expiry) expires = model.holdAtCap && stacks === model.cap ? Infinity : plus(time, frame(model.expiry));
            if (model.dot && tick === Infinity) tick = plus(time, framesPerSecond);
          }
        } else {
          if (cast && extend && model.ammoCap && model.maxAttacks) {
            extend(period);
            if (model.finishDamage) finish = cast.end;
          }
          if (model.resetOnInterrupt) stacks = 0;
          if (model.resetHitsOnInterrupt) hits = 0;
        }
        if (cast && cast.end === time) {
          openingDamage = damage;
          cast = undefined;
        }
        schedule(model, cast ? cycle : time + (openingDamage !== undefined ? model.downtime ?? 0 : 0));
      }
      // Delayed impacts can outlive the cast that scheduled them.
      while (pending[0]?.time === time) {
        const { packet, closing } = pending.shift()!;
        if (!available) continue;
        const amount = (closing ? model.finishSequence : model.delayed)![packet].damage;
        if (closing) finishDamage = (finishDamage ?? 0) + amount;
        damage += amount;
      }
      // Puzzle's stacks refresh one common expiry and share a tick clock.
      // On a shared frame the new stack applies before the periodic tick.
      if (tick === time) {
        if (available) damage += stacks * model.dot!;
        tick = plus(time, framesPerSecond);
      }
      return { ...now(time), stacks: model.channel && available ? prior : stacks, damage, openingDamage, finishDamage, reactionDamage };
    },
  };
}
