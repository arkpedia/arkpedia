import type { Build, Profile } from './calculator';

export interface HealingOutput {
  direct: {
    amount: number;
    interval: number;
    targets: number;
    repeats?: number;
    bounceAmounts?: number[];
    echoDelay?: number;
    ammo?: number;
  } | null;
  cast?: { amount: number; barrier: { amount: number; duration: number } };
  regeneration: number;
  mist?: { amount: number; stacks: number; duration: number };
  elemental?: { ratio: number; aura: number };
  support?: { maxHp: number; injuryReduction: number };
  conditional: { label: string; amount: number } | null;
  hps: number | null;
  note: string;
}

type Coefficients = Record<string, number>;

export const maxHealingAllies = 100;

export const isHealingProfile = (p: Profile) => !!p.healingTrait || p.basicAttack === 'Healing' || ['physician', 'ringhealer'].includes(p.branch);

export function healingAtkBonus(
  build: Build,
  skill: Coefficients,
  secondTalent: Coefficients,
  moduleTrait: Coefficients,
) {
  if (build.operator === 'skadi2') {
    // The skill's ATK coefficient is Inspiration for allies. Only her talent and module raise her own ATK.
    const ally = build.abyssalAlly ? 2 : 1;
    return (secondTalent[`skadi2_e_003_t_2[atk][${ally}].atk`]
      ?? secondTalent[`skadi2_t_2[atk][${ally}].atk`] ?? 0)
      + (build.twoAlliesInRange ? moduleTrait.atk ?? 0 : 0);
  }
  if (build.operator === 'haruka' && build.skill === 2 && build.firstHealingCast)
    return skill['haruka_s_2[first].atk'] ?? 0;
  return skill.atk ?? 0;
}

export function healingOutput(
  build: Build,
  atk: number,
  interval: number,
  skill: Coefficients,
  firstTalent: Coefficients,
  secondTalent: Coefficients,
  moduleTrait: Coefficients,
): HealingOutput | null {
  const { character, operator } = build;
  const trait = { ...character.healingTrait, ...moduleTrait };
  let direct: HealingOutput['direct'] = null;
  let cast: HealingOutput['cast'];
  let mist: HealingOutput['mist'];
  let elemental: HealingOutput['elemental'];
  let support: HealingOutput['support'];
  let regeneration = 0;
  let conditional: HealingOutput['conditional'] = null;
  let note = '';

  if (operator === 'skadi2' && build.skill !== 3) {
    const key = 'attack@atk_to_hp_recovery_ratio';
    regeneration = atk * (skill[key] ?? trait[key] ?? 0);
    note = 'One ally in Skadi’s or her Seaborn’s range. Overlapping ranges share the same regeneration.';
  } else if (operator === 'haruka') {
    if (build.skill > 0) {
      direct = {
        amount: atk * trait.heal_scale,
        interval,
        targets: trait['attack@max_target_heal'] + (skill['attack@max_target_heal_add'] ?? 0),
      };
      if (build.skill === 2) note = (build.firstHealingCast ? 'First activation.' : 'Second activation onward. The skill stays active.')
        + ' The Arts hit after healing depends on HP actually restored.';
    }
    if (secondTalent.heal_scale > 0) {
      conditional = { amount: atk * secondTalent.heal_scale, label: 'Healing when a bubble pops' };
    }
  } else if (operator === 'monstr' && trait['attack@chain.max_target'] > 0) {
    const usesReconstruction = build.skill === 2 && !!firstTalent.cnt;
    const targets = trait['attack@chain.max_target'];
    const scale = trait['attack@chain.atk_scale'];
    const fullStrength = usesReconstruction ? 1 + (firstTalent['attack@chain.extra_cnt'] ?? 0) : 1;
    direct = {
      amount: atk, interval, targets,
      bounceAmounts: Array.from({ length: targets - 1 }, (_, i) => atk * scale ** Math.max(0, i + 2 - fullStrength)),
      ...(usesReconstruction && { echoDelay: 0.6 }),
    };
    note = usesReconstruction
      ? 'Assumes Reconstruction is deployed next to Mon3tr and both chains can reach the same allies. Per heal shows one chain. HPS and total include both chains. Reconstruction’s own healing is excluded.'
      : 'Assumes the chain starts on an ally. Healing falls off on each bounce.';
  } else if (operator === 'agoat2' && trait.ep_heal_ratio > 0) {
    const multiplier = skill.talent_scale ?? 1;
    if (secondTalent.max_hp) support = {
      maxHp: secondTalent.max_hp * multiplier, injuryReduction: secondTalent.ep_damage_resistance * multiplier,
    };
    if (build.skill === 2 && skill.barrier_duration > 0) {
      cast = { amount: atk, barrier: { amount: atk * skill['agoat2_s_2[shield].atk_scale'], duration: skill.barrier_duration } };
      note = 'Instant group heal with one shared Elemental Injury barrier.';
    } else {
      const repeats = build.skill === 3 ? 5 : undefined;
      direct = { amount: atk * (skill['attack@heal_scale'] ?? 1), interval,
        targets: repeats ?? (build.skill === 1 ? 2 : 1), ...(repeats && { repeats }) };
      if (firstTalent.max_stack_cnt) mist = { amount: atk * firstTalent.heal_scale, stacks: firstTalent.max_stack_cnt, duration: firstTalent.duration };
      elemental = { ratio: trait.ep_heal_ratio, aura: atk * (skill['agoat2_s_1[aura].ep_heal_ratio'] ?? 0) };
      note = repeats ? 'Per heal sums all five pulses. The same eligible allies share each sequence.' : '';
      if (mist) note = [note, 'HPS includes sustained Replenishing Mist on the allies reached.'].filter(Boolean).join(' ');
    }
  } else if (operator === 'lumen') {
    const cleanse = build.skill === 3 && skill['attack@trigger_time'] > 0 && build.healingTargetHasStatus;
    const rangeScale = build.distantHealingTarget ? trait.heal_scale ?? 1 : 1;
    direct = {
      amount: atk * rangeScale * (cleanse ? skill.heal_scale : 1), interval, targets: 1,
      ...(cleanse && { ammo: skill['attack@trigger_time'] }),
    };
    if (build.skill === 3) note = cleanse
      ? `Each heal cleanses a status and spends one of ${direct.ammo} ammo. Quick Fix heals are excluded.`
      : 'Ordinary heals spend no ammo. The skill stays active until cancelled or the ammo is spent. Quick Fix heals are excluded.';
  } else if (character.basicAttack === 'Healing' || character.branch === 'physician' || character.branch === 'ringhealer') {
    const talent = operator === 'susuro' && build.lowCostHealingTarget ? firstTalent.heal_scale ?? 1 : 1;
    const moduleMultiplier = operator === 'susuro' && build.healingTargetBelowHalf ? moduleTrait.heal_scale ?? 1 : 1;
    direct = {
      amount: atk * talent * moduleMultiplier,
      interval,
      targets: character.branch === 'ringhealer' ? (moduleTrait['attack@max_target'] ?? 3) : 1,
    };
    if (operator === 'flower') regeneration = atk * (firstTalent.atk_to_hp_recovery_ratio ?? 0);
    if (character.subclass === 'Wandering Medic' && build.skill === 0) {
      elemental = { ratio: 0.5, aura: 0 };
    }
  }

  if (!direct && !cast && !regeneration && !conditional) return null;
  const output = {
    direct,
    ...(cast && { cast }),
    ...(mist && { mist }),
    ...(elemental && { elemental }),
    ...(support && { support }),
    regeneration,
    conditional,
    note,
  };
  return { ...output, hps: healingForTargets(output, 1).perSecond };
}

/** Direct heals stop at their target cap. A modeled regeneration aura applies
 * to each requested ally in range. Conditional heals have no assumed frequency. */
export function healingForTargets(healing: Omit<HealingOutput, 'hps'>, allies: number, duration?: number) {
  const { cast, direct, regeneration, mist, elemental } = healing;
  const directTargets = cast ? allies : direct ? Math.min(direct.targets, allies) : 0;
  const perHeal = cast ? cast.amount * allies : direct && directTargets > 0
    ? direct.amount + (direct.bounceAmounts?.slice(0, directTargets - 1).reduce((sum, amount) => sum + amount, 0)
      ?? direct.amount * ((direct.repeats ?? directTargets) - 1)) : 0;
  const directRate = direct ? perHeal * (direct.echoDelay ? 2 : 1) / direct.interval : 0;
  let mistRate = 0;
  let mistTotal = 0;
  if (direct && mist && directTargets) {
    // Each heal refreshes all stacks on its recipient. Assume the same eligible
    // allies each cycle and distribute extra pulses among them as evenly as possible.
    const pulses = direct.repeats ?? directTargets;
    for (let recipient = 0; recipient < directTargets; recipient++) {
      const stacksPerCycle = Math.floor(pulses / directTargets) + Number(recipient < pulses % directTargets);
      const refreshes = direct.interval < mist.duration;
      const effectiveDuration = Math.min(mist.duration, direct.interval);
      mistRate += mist.amount * (refreshes ? mist.stacks : Math.min(mist.stacks, stacksPerCycle) * effectiveDuration / direct.interval);
      if (duration && duration > 0) for (let cycle = 0; cycle * direct.interval < duration; cycle++) {
        const stacks = Math.min(mist.stacks, stacksPerCycle * (refreshes ? cycle + 1 : 1));
        mistTotal += mist.amount * stacks * Math.min(effectiveDuration, duration - cycle * direct.interval);
      }
    }
  }
  const regenerationRate = regeneration * allies + mistRate;
  const perSecond = direct || regenerationRate > 0 ? directRate + regenerationRate : null;
  const total = cast ? perHeal : direct?.ammo !== undefined ? perHeal * direct.ammo
    : duration && duration > 0 && perSecond !== null ? (directRate + regeneration * allies) * duration + mistTotal : null;
  return { perHeal, perSecond, total, directTargets, targets: regeneration > 0 ? allies : directTargets,
    regenerationRate,
    elementalPerHeal: elemental ? perHeal * elemental.ratio : null,
    elementalPerSecond: elemental ? directRate * elemental.ratio + mistRate + elemental.aura * allies : null,
    totalElementalRecovery: elemental && duration && duration > 0
      ? (directRate * elemental.ratio + elemental.aura * allies) * duration + mistTotal : null,
    elementalTargets: elemental?.aura ? allies : directTargets,
  };
}

export function healingDuration(build: Build) {
  if (build.operator === 'haruka' && build.skill === 2 && !build.firstHealingCast) return undefined;
  const skill = build.character.skills.find(s => s.slot === build.skill);
  return skill?.archive?.actions[build.rank - 1]?.permanent ? undefined : skill?.ranks[build.rank - 1]?.duration;
}

export function healingMeasures(build: Build, healing: HealingOutput, allies: number) {
  const { perHeal, perSecond, total, ...details } = healingForTargets(healing, allies, healingDuration(build));
  return { healingPerHeal: perHeal > 0 ? perHeal : null, hps: perSecond, totalHealing: total,
    injuryBarrier: healing.cast?.barrier.amount ?? null, ...details };
}
