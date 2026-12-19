import { magazine } from './ammoRamps';
import { talentOptions } from './baseTalents';
import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { moduleData } from './moduleData';
import { frame, framesPerSecond } from './skillCasts';
import type { Ramp, Calculation } from './timelineRamps';
import { timingFields } from './timing';

// Only reprice the changing part of each action. Basic archive attacks skip
// the skill talent/module pipeline, so apply those effects to basics too.
export function additionalRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  const id = b.operator;
  if (!b.elite || !['brownb', 'astesi', 'halo', 'demetr', 'rmixer', 'phatom'].includes(id)) return;
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  if (id === 'phatom') {
    if (b.skill !== 2 || !rank) return;
    const cap = rank.times;
    return { cap, initial: cap, persistent: true, fromDeployment: true,
      action: ({ stacks }) => ({
        period: frame(normal.attackInterval), windup: 0, stacks: Math.max(0, stacks - 1),
        damage: mitigate(normal.atk + normal.base * rank.atk * stacks, 'Physical', target),
      }) };
  }

  const gear = moduleData(b);
  const upgrade = b.stage >= 2 ? gear?.talents[0] : undefined;
  const fighter = gear?.code === 'FGT-Y' && b.moduleActive ? gear.trait.attack_speed : 0;
  const interval = b.character.phases[b.elite].interval;
  const field = timingFields(b);
  const cadence = (on: boolean, speed: number) => {
    const period = Math.max(1, Math.round(interval * framesPerSecond * 100 / (normal.attackSpeed + speed) + 1e-9));
    const windup = on && field('length') ? Math.min(period - 1, Math.round(period * field('release') / field('length'))) : 0;
    return { period, windup };
  };
  const total = (r: Calculation) => primaryOnly ? r.primaryDamage : r.damage;
  // PRTS 猎蜂. Gain one stack before damage, including on the first
  // attack. A second hit of the same attack does not grant a second stack.
  if (id === 'brownb') {
    const cap = upgrade?.max_stack_cnt ?? 5;
    const gain = upgrade?.atk ?? ((b.elite === 2 ? .05 : .03) + (b.potential >= 5 ? .01 : 0));
    return { cap, persistent: true, initial: b.damageCondition ? cap : 0,
      action: ({ stacks, active: on }) => {
        const next = Math.min(cap, stacks + 1);
        const clock = on && active.timing ? { period: active.timing.period, windup: active.timing.first } : cadence(false, fighter);
        return { ...clock, stacks: next, damage: mitigate(normal.atk + normal.base * gain * next, 'Physical', target) };
      } };
  }
  // Astesia's archive toggle represents the entire stack cap. Astgenne's
  // next-attack and Basic views hide the ASPD selector, so read the same
  // deployment talent from the sustained attack profile in those cases.
  if (id === 'astesi' || id === 'halo') {
    const choice = id === 'halo' ? talentOptions({ ...b, skill: 2 }, gear) : undefined;
    const a = choice?.a ?? upgrade;
    const cap = a?.max_stack_cnt ?? 5;
    const gain = a?.attack_speed ?? (b.elite === 2 ? 5 : 3);
    const initial = choice?.stacks?.count ?? (b.damageCondition ? cap : 0);
    const basic = gear?.code === 'AFT-Y' && b.moduleActive ? total(normal) * gear.trait.damage_scale
      : gear?.code === 'CHA-Y' && !primaryOnly ? normal.primaryDamage * normal.targetCount : total(normal);
    return { cap, persistent: true, initial, gainEvery: a?.interval ?? 20,
      action: ({ stacks, active: on }) => ({
        ...cadence(on, gain * stacks), stacks, damage: on ? total(active) : basic,
      }) };
  }

  const counter = id === 'rmixer' && b.skill === 3;
  const choice = talentOptions(b.skill && !counter ? b : { ...b, skill: 1 }, gear);
  if (!choice?.stacks) return;
  const { a, stacks: { count: initial, max: cap } } = choice;
  // PRTS 信仰搅拌机. Dealing damage refreshes all stacks. The ASPD
  // gained from this hit affects the next attack cycle, never this one.
  if (id === 'rmixer') {
    const step = (n: number) => cadence(false, Math.min(cap, n) * a.attack_speed);
    const basic = b.moduleTalentActive && gear?.code === 'SPT-Y' && gear.extra.atk
      ? mitigate(normal.atk + normal.base * gear.extra.atk, 'Physical', target) : total(normal);
    // With a continuous target, the slowest magazine starts without any
    // stacks. Include the last release in the half-open skill window.
    const ammo = active.timing?.ammo;
    if (counter && ammo) {
      // S3 replaces attacks with one counter per incoming hit, at least
      // 10% of the current attack interval apart. No incoming hits means
      // no ammo spent. An ally refill is not an extra cartridge for self.
      return { ...magazine(ammo, ammo, 0), cap, initial, persistent: true, expiry: a.duration,
        skillDuration: Infinity, reactive: { when: 'active', only: true, useAction: true },
        action: ({ stacks, active: on, hits }) => {
          const interval = step(stacks);
          return { ...interval, stacks: Math.min(cap, stacks + (on ? active.targetCount : 1)),
            ...(on && { period: Math.ceil(interval.period / 10), ammo: Math.max(0, ammo - hits - 1) }),
            damage: on ? total(active) : basic };
        } };
    }
    let end = 0;
    if (ammo) for (let i = 0; i < ammo - 1; i++) end += step(i).period;
    return { cap, initial, persistent: true, expiry: a.duration, ...(ammo && magazine(ammo, ammo, end)),
      action: ({ stacks, active: on, hits }) => ({
        ...(on && ammo && { ammo: Math.max(0, ammo - hits - 1) }),
        ...step(stacks), stacks: Math.min(cap, stacks + (on ? active.strikes : 1)),
        damage: on ? total(active) : basic,
      }) };
  }

  // PRTS 贝洛内. Apply DEF reduction before each hit (twice on S1).
  // S2 raises the cap temporarily. On an HP trace, S1's second hit sees
  // HP lost to its first. Without a trace use the selected HP percentage.
  const baseCap = a['attack@limited_stack_cnt'];
  const hp = (choice.hp?.value ?? 100) / 100;
  return { cap, basicCap: baseCap, initial, persistent: true, expiry: a['attack@def_dec_duration'],
    action: ({ stacks, active: on, hpRatio = hp, maxHp }) => {
      const action = on ? active : normal;
      const skill = on ? rank : undefined;
      let damage = 0;
      for (let hit = 0; hit < action.strikes; hit++) {
        stacks = Math.min(on ? cap : baseCap, stacks + 1);
        const def = Math.max(0, target.def * (1 + stacks * a['attack@def']));
        const raw = action.atk * (skill?.atk_scale ?? 1);
        const chance = skill?.proc_chance ?? 0;
        const missing = 1 - hpRatio + (maxHp ? damage / maxHp : 0);
        const scale = 1 + a.max_add_on_scale * Math.min(1, missing / (1 - a.max_hp_ratio));
        damage += scale * (1 - chance) * mitigate(raw, 'Physical', { ...target, def });
        if (chance) damage += scale * chance * mitigate(raw * skill!.proc_scale, 'Physical', { ...target, def });
      }
      return { ...cadence(on, fighter + (skill?.attack_speed ?? 0)), stacks,
        damage: damage * (primaryOnly ? 1 : action.targetCount) };
    } };
}
