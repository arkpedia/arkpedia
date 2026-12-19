import { repeatScales } from './activationScales';
import { calculate, mitigate, type Build, type Target } from './calculator';
import { moduleData } from './moduleData';
import { selfHp } from './healing';
import { uptime } from './randomProcs';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond as fps } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';
import { timingFields, type ActionTiming } from './timing';
import { expectedReleases } from './variableTiming';

type State = Parameters<Ramp['action']>[0];
type Packet = NonNullable<Ramp['castPackets']>[number];

// Only these reviewed scenarios can repeat the selected volley for a whole
// window. Independent conditional contacts (ram, landing, sonic boom, etc.)
// have no clock without an activation record. See dps-attack-review.ts.
const direct = new Set([
  // A landed attack or burst. Keep the calculator's targeting, position,
  // rank, module and independent expected-proc pricing on every release.
  'haak:3', 'akkord:2', 'glaze:2', 'aglna2:2', 'ayer:2', 'caper:2', 'cerber:2',
  'toledo:2', 'excu:2', 'grabds:2', 'hadiya:1', 'hdbell:2', 'heyak:2', 'heyak:3',
  'humus:2', 'kichi:2', 'laios:1', 'mcnist:3', 'mitm:2', 'morphs:2', 'morphs:3',
  'f12yin:3', 'mudrok:3', 'mlyss:3', 'nasti:1', 'nasti:3', 'bgsnow:3', 'sbell2:3',
  'rosmon:3', 'shwaz:3', 'tachak:2', 'oblvns:3', 'tomimi:2',
  'vigil:3', 'siege2:3', 'mortis:2', 'amoris:2', 'tocka:3',
  // These are enemy attacks even though the same skill also heals.
  'blemsh:2', 'blemsh:3', 'folnic:2', 'gvial2:1', 'tiger:2', 'makiri:2', 'yak:1',
  'nightm:1', 'shu:3', 'sidero:2', 'hpsts:1', 'hpsts:2',
  // Activated effects below are in addition to the direct attack.
  'ebnhlz:1', 'hamoni:1', 'iris:1', 'mint:2', 'qiubai:2',
  'dusk:3', 'kazema:2', 'tecno:2',
]);

function effectsAtCast(active: Calculation, plan: ActionTiming, primaryOnly: boolean) {
  const packets: Packet[] = [];
  for (const { label, amount, activation: event, type } of active.effects) {
    if (!event || type === 'Injury') continue;
    const key = 'key' in label && label.key;
    // Poison and transfers are attached to successful contacts instead.
    if (event.frames || key === 'contact.candle') continue;
    const first = event.phase === 'end' ? plan.duration : event.first;
    const period = event.period ?? 0;
    const count = event.count ?? 1;
    // A companion row counts all selected actors. They attack in parallel.
    const perActor = period ? Math.ceil((plan.duration - first) / period) : 1;
    const damage = amount * (primaryOnly ? 1 : event.targets ?? 1);
    for (let i = 0; i < count; i++) packets.push({ offset: (first + i % perActor * period) / fps, damage });
  }
  return packets;
}

export function attackRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const key = b.operator + ':' + b.skill;
  const plan = active.timing;
  if (!plan || plan.kind !== 'attack' || !plan.count || !plan.period || !plan.duration
      || active.custom || b.plotSummon || b.operator === 'mlyss' && b.copyForm) return;
  const { period, first, delay, duration } = plan;
  const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
  const price = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  const targets = primaryOnly ? 1 : active.targetCount;
  const hit = price(active);
  const basic = { period: frame(normal.attackInterval), windup: 0, damage: price(normal), stacks: 0 };
  const effect = (name: string) => active.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.' + name)?.amount ?? 0;
  const packets = effectsAtCast(active, plan, primaryOnly);
  const window = (damage: (state: State) => number, extra?: Partial<Ramp>): Ramp => ({
    cap: 0, skillDuration: duration / fps, persistent: normal.damage > 0,
    ...(delay && { delay: delay / fps, changeAt: delay / fps }),
    ...(packets.length && { castPackets: packets }),
    action: state => {
      if (!state.active) return extra?.retreats && state.lastEnd !== undefined ? { ...basic, period: 0, damage: 0 } : basic;
      return {
        period, stacks: 0, windup: state.elapsed ? first - delay : first,
        damage: frame(state.elapsed) < delay ? 0 : damage(state),
      };
    },
    ...extra,
  });
  if (direct.has(key)) return window(() => hit);

  switch (key) {
    case 'aprot2:1': case 'aprot2:2': {
      if (!active.note.some(n => 'key' in n && n.key === 'average.shalem')) return window(() => hit);
      // Shalem rolls once per attack. Replace the average proc uptime
      // with the probability from just the attacks still in range of
      // the debuff timer. Leave the separate module strike unchanged.
      const talent = moduleData(b)?.talents[1];
      const chance = talent?.prob ?? (b.potential >= 5 ? .25 : .2);
      const lifetime = talent?.duration ?? 3;
      const reduced = { ...target, res: target.res * (1 + (talent?.magic_resistance ?? -.25)) };
      const raw = active.atk * (rank.atk_scale ?? 1);
      const gain = (mitigate(raw, 'Arts', reduced) - mitigate(raw, 'Arts', target)) * (rank.hits ?? 1) * targets;
      const average = uptime(b, active.attackInterval, lifetime, chance);
      const cap = Math.ceil(frame(lifetime) / period);
      return window(({ hits }) => hit + gain * (1 - (1 - chance) ** Math.min(hits + 1, cap) - average),
        { perSecond: true, resetHitsOnInterrupt: true });
    }
    case 'absin:2': {
      const gate = moduleData(b)?.talents[0]?.hp_ratio ?? .4;
      const high = calculate({ ...b, damageCondition: false }, target);
      const low = calculate({ ...b, damageCondition: true }, target);
      const bonus = price(low) / price(high);
      // A manual target can represent an eligible enemy. With an actual
      // HP bar the skill cannot shoot its way across the eligibility gate.
      return window(() => hit, { trackHp: true, perSecond: true, action: ({ active: on, hpRatio }) => {
        const injured = hpRatio === undefined ? b.damageCondition : hpRatio < gate;
        if (!on) return { ...basic, damage: basic.damage * (injured ? bonus : 1) };
        return { period, windup: first, stacks: 0, damage: hpRatio !== undefined && hpRatio > .5 ? 0 : price(injured ? low : high) };
      } });
    }
    case 'delphn:1': case 'delphn:2': {
      const weak = price(calculate({ ...b, damageCondition: false, dotStacks: 0 }, target));
      const strong = price(calculate({ ...b, damageCondition: true, dotStacks: 0 }, target));
      const bonus = strong / weak;
      const priceAt = (ratio?: number) => (ratio === undefined ? b.damageCondition : ratio > .8) ? strong : weak;
      // Stored attacks share the first release and its HP eligibility.
      packets.length = 0;
      return window(() => hit, {
        trackHp: true, perSecond: true,
        skillDot: b.skill === 2 ? { damage: priceAt() * .06, cap: 4, atHp: ratio => priceAt(ratio) * .06 } : undefined,
        action: ({ active: on, hpRatio, hits, impact }) => {
          const healthy = hpRatio === undefined ? b.damageCondition : hpRatio > .8;
          if (!on) return { ...basic, damage: basic.damage * (healthy ? bonus : 1) };
          const allowed = b.skill === 1 || hpRatio === undefined || hpRatio >= .5;
          return { period, windup: first, stacks: 0, damage: allowed ? priceAt(hpRatio) * (impact && !hits ? 1 + (b.contacts ?? 0) : 1) : 0 };
        },
      });
    }
    case 'crow:2': {
      // skill_table crow_s_2[atk].atk is additive to the base ATK buff.
      const gain = b.rank <= 4 ? .3 : b.rank <= 9 ? .4 : .5;
      const enhanced = mitigate(active.atk + active.base * gain * active.moduleScale, 'Physical', target) * active.moduleDamage;
      return window(({ hpRatio }) => hpRatio !== undefined && hpRatio < .5 ? enhanced : hit, { trackHp: true, perSecond: true });
    }
    case 'mizuki:2': case 'varkis:2': {
      // A single Varkáris with no incoming damage stays at full health.
      const low = calculate({ ...b, moduleTalentActive: true }, target);
      return window(({ hpRatio }) => hpRatio !== undefined && (b.operator === 'varkis' || hpRatio < .5)
        ? price(low) : hit, { trackHp: true, perSecond: true });
    }
    case 'ghost2:3': {
      if (active.targetCount > 1) return; // Each blocked enemy compares its own HP ratio.
      const single = mitigate(active.atk, 'Physical', target);
      // skill_table ghost2 S3 max_hp is excluded from the damage rank.
      const extra = [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.85, 2][b.rank - 1];
      const max = selfHp(b, {}) * (1 + extra);
      if (!max) return;
      return window(() => hit, { trackHp: true, self: { initial: max, max }, action: state => {
        if (!state.active) return basic;
        const hp = state.selfHp ?? max;
        const sacrifice = state.hpRatio !== undefined && state.hpRatio < hp / max;
        return { period, windup: first, stacks: 0, damage: sacrifice ? single : hit, selfHp: sacrifice ? Math.max(1, hp - max * .03) : hp };
      } });
    }
    case 'chen3:3': {
      // The chosen sword-wave path is independent of target count. Price
      // the HP portion of the wave from the target just before impact.
      const wave = packets[0];
      if (wave) {
        const v = secondarySkill(b);
        const minimum = active.atk * v.projectile_min_atk_scale;
        const selected = Math.max(minimum, (b.contacts ?? 0) * 100000 * v.hp_ratio);
        wave.atHp = hp => wave.damage * Math.max(minimum, hp * v.hp_ratio) / selected;
      }
      return window(() => hit, { trackHp: true });
    }
    case 'aosta:2': case 'ascln:3': {
      const poison = effect(b.operator);
      if (!poison || b.operator === 'aosta' && b.contacts) return window(() => hit);
      const a = secondaryTalent(b, 0);
      const rate = b.operator === 'aosta' ? a.atk_scale : a.atk_ratio;
      const basicDot = mitigate(normal.atk * rate, 'Arts', target);
      return window(() => hit, { skillDot: {
        damage: poison * targets, basic: basicDot * (primaryOnly ? 1 : normal.targetCount),
        duration: a.debuff_duration ?? a.duration, cap: a.max_stack_cnt ?? 1,
      } });
    }
    case 'etlchi:3': {
      const talent = secondaryTalent(b, 0);
      const tick = effect('etlchi');
      const budget = .6 * (b.enemyCurrentHp ?? 0);
      const transfer = budget ? Math.max(.35 * active.atk, active.primaryDamage) : 0;
      return window(({ hits }) => hit + targets * Math.min(transfer, Math.max(0, budget - hits * transfer)), {
        perSecond: !!budget,
        skillDot: tick ? { damage: tick * targets, basic: tick * (primaryOnly ? 1 : normal.targetCount), cap: 1, duration: talent.dot_duration } : undefined,
      });
    }
    case 'texas2:1': case 'hodrer:3': {
      const tick = active.periodicDamage * targets;
      return window(() => hit - tick * active.attackInterval, {
        deploymentSkill: b.operator === 'texas2',
        skillDot: { damage: tick, cap: 1, duration: b.operator === 'texas2' ? 10 : undefined },
      });
    }
    case 'hamoni:2':
      return window(() => hit - active.periodicDamage * targets * active.attackInterval, { aura: active.periodicDamage * targets });
    case 'dminon:3':
      return window(() => hit, { aura: effect('dminon') * targets });
    case 'brigid:2': {
      // skill_table attack@interval=.25, attack@cut_duration=1.
      const count = rank.followup_hits;
      const cut = hit / (1 + count);
      return window(({ impact }) => impact ? cut : hit, {
        delayed: Array.from({ length: count }, (_, i) => ({ offset: (i + 1) / 4, damage: cut })),
      });
    }
    case 'aroma:2': case 'svash2:3': {
      const scale = repeatScales(b, period);
      return window(({ hits }) => hit * (scale ? hits ? scale.later : scale.first : 1));
    }
    case 'monstr:3':
      // Off-skill recovery requires eligible healing events.
      return window(() => hit, { oneCast: true, persistent: false });
    case 'iana:2': {
      // The hologram does not attack before or after the manual switch.
      const talent = secondaryTalent(b, 0);
      const mark = b.contacts && talent['weak[limit]'];
      return window(({ elapsed }) => hit * (mark && elapsed < mark ? talent.damage_scale : 1),
        { changeAt: mark || undefined, persistent: false });
    }
    case 'billro:2':
      // The reviewed action is charged. An uncharged first cast would
      // have different damage; don't auto-repeat it on single-charge SP.
      return window(() => hit, { oneCast: true });
    case 'buildr:2':
      return window(() => hit, { permanentAfterFirst: true });
    case 'spuria:2': case 'vvana:2': {
      // An interrupted or accelerated attack is a distribution over frames,
      // not a fractional change to the attack interval.
      const releases = expectedReleases(b, plan, timingFields(b), active.attackSpeed);
      return window(() => 0, { castPackets: releases.map(([at, weight]) => ({ offset: at / fps, damage: hit * weight })) });
    }
    case 'wisdel:2': {
      if (plan.overloadDamage == null) return;
      const change = Math.ceil(duration / (2 * period)) * period;
      return window(({ elapsed }) => frame(elapsed) < change ? hit : plan.overloadDamage!, { changeAt: change / fps });
    }
    case 'horn:3': {
      const { early, late, change } = hornShots(target, active, plan, primaryOnly);
      return window(({ elapsed }) => frame(elapsed) < change ? early : late, { changeAt: change / fps });
    }
    case 'nearl2:2': case 'nearl2:3': {
      const adjacent = effect('nearl2');
      if (b.skill === 3) packets.push({ offset: 0, damage: effect('sun') });
      return window(() => hit, {
        deploymentPackets: adjacent ? [{ offset: 0, damage: adjacent }] : undefined,
        deploymentSkill: b.skill === 2, retreats: b.skill === 2,
      });
    }
    case 'texas2:2':
      return window(() => hit, { deploymentSkill: true });
    case 'ghost2:2': {
      const aura = effect('ghost2');
      // The doll has no normal attack. Its aura deals one packet per
      // second, then the owner resumes normal attacks after twenty seconds.
      const castPackets = Array.from({ length: 20 }, (_, i) => ({ offset: duration / fps + 1 + i, damage: aura }));
      return window(() => hit, { castPackets, oneCast: true, afterDuration: 20, action: state => {
        if (state.active) return { period, windup: first, damage: hit, stacks: 0 };
        return state.lastEnd !== undefined && state.time - state.lastEnd < 20
          ? { ...basic, period: 0, damage: 0 } : basic;
      } });
    }
  }
}

// The response view averages the two post-DEF hits. Recover the late hit
// from that identity so a module's final multiplier isn't applied twice.
export function hornShots(target: Target, active: Calculation, plan: ActionTiming, primaryOnly: boolean) {
  const targets = primaryOnly ? 1 : active.targetCount;
  const early = mitigate(active.atk * active.moduleScale, 'Physical', target) * active.moduleDamage * targets;
  const late = 2 * (primaryOnly ? active.primaryDamage : active.damage) - early;
  const change = Math.ceil(plan.duration / (2 * plan.period)) * plan.period;
  return { early, late, change };
}


// A selected static stack count describes the displayed rate. A new
// activation builds up from zero, refreshing a shared one-second clock.
export function delphineTotal(b: Build, target: Target, plan: ActionTiming) {
  const { count, first, duration, period } = plan;
  const direct = calculate({ ...b, dotStacks: 0 }, target).damage;
  let total = count * direct;
  for (let age = fps; first + age < duration; age += fps) total += direct * .06 * Math.min(4, 1 + Math.floor(age / period));
  return total;
}
