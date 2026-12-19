import { resist } from './mitigation';
import { recoverySkill, recoveryTalent } from './healingExtrasData';
import { moduleData } from './moduleData';
import { actionTiming, timingFields, type ActionTiming } from './timing';
import { framesPerSecond } from './skillCasts';
import { getBaseStats, getTrustBonus } from '../operators/operatorStats';
import type { Build, Profile } from './calculator';
import { say, type ModelText } from './strings';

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
  cast?: { amount: number; targets?: number; bounceAmounts?: number[]; barrier?: { amount: number; duration: number } };
  concurrent?: { amount: number; count: number; first: number; period: number };
  openingHeal?: number;
  triggered?: boolean;
  regenerationTargets?: number;
  injuryShield?: number;
  regeneration: number;
  mist?: { amount: number; stacks: number; duration: number };
  elemental?: { ratio: number; aura: number; targets?: number };
  support?: { maxHp: number; injuryReduction: number };
  conditional: { label: ModelText; amount: number } | null;
  hps: number | null;
  note: ModelText[];
}

type Coefficients = Record<string, number>;

export const maxHealingAllies = 100;

export const isHealingProfile = (p: Profile) => !!p.healingTrait || p.basicAttack === 'Healing' || ['physician', 'ringhealer'].includes(p.branch);

/** The archive roster does not include talent candidates. These self buffs
 * use the promotion and potential gates in character_table. */
function shuBonuses(b: Build) {
  const squad = recoveryTalent(b, 1);
  const enemy = b.skill === 3 && b.shuEnemy ? recoverySkill(b) : {};
  const speed = b.shuSquad === 1 || b.shuSquad === 3;
  const sui = b.shuSquad === 2 || b.shuSquad === 3;
  return {
    atk: (sui ? squad.atk ?? 0 : 0) + (enemy.e_atk ?? 0),
    speed: (speed ? squad.attack_speed ?? 0 : 0) + (enemy.e_attack_speed ?? 0),
  };
}

export function healingTalentSpeed(build: Build) {
  const { operator, elite, potential, titiVigor } = build;
  if (operator === 'shu') return shuBonuses(build).speed;
  if (operator === 'titi' && elite === 2 && titiVigor !== false) return potential >= 6 ? 22 : 20;
  if (operator === 'silent' && elite) return (elite === 2 ? 12 : 6) + (potential >= 5 ? 2 : 0);
  if (operator === 'shining' && elite === 2) return potential >= 3 ? 13 : 10;
  return 0;
}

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
  const { operator, elite, level, potential } = build;
  const buff = skill.atk ?? 0;
  if (operator === 'hibisc' && elite === 1) return buff + (level >= 55 ? 0.08 : 0.04);
  if (operator === 'shu') return buff + shuBonuses(build).atk;
  if (operator === 'rosesa') return buff - 0.05;
  if (operator === 'ceylon' && elite) return buff + (elite === 2 ? 0.05 : 0.03) + (potential >= 5 ? 0.01 : 0);
  if (operator === 'demkni' && elite && build.skill > 0)
    return buff + Math.min(5, Math.max(0, Math.floor(build.healingAtkStacks ?? 0))) *
      ((elite === 2 ? 0.05 : 0.02) + (potential >= 5 ? 0.01 : 0));
  return buff;
}

export function selfHp(build: Build, skill: Coefficients) {
  const { character, elite, operator, potential, level, stage } = build;
  const stats = character.buildStats;
  if (!stats) return 0;
  const equipped = build.thirdModule ? character.thirdModule : build.alternateModule ? character.alternateModule : character.module;
  const bonus = character.potential.slice(0, potential - 1).reduce((sum, values) => sum + (values.MAX_HP ?? 0), 0);
  const talent = operator === 'ardign' && elite === 1 ? (level === 55 ? 0.12 : 0.06)
    : operator === 'gyuki' && elite === 2 ? (potential >= 5 ? 0.23 : 0.2) : 0;
  const base = getBaseStats(stats.phases[elite], level).hp + getTrustBonus(stats, build.trust ?? 100).hp +
    bonus + (equipped?.stages[stage - 1]?.stats.max_hp ?? 0);
  const revived = operator === 'flameb' && build.moduleActive ? moduleData(build)?.trait.max_hp ?? 1 : 1;
  return base * revived * (1 + (skill.module_hp ?? talent) + (skill.max_hp_buff ?? 0));
}

export const healingAllyHp = (build: Build) => Math.max(1, Math.min(99999, Math.round(build.healingAllyMaxHp || 3000)));

// Token HP (Silence: drone ATK) at the first and last level of each
// promotion. These are the summoned actor's character_table keyframes.
// Never inherit the owner's attack, trust or module HP.
const recoveryFrames: Record<string, [number, number][]> = {
  kalts: [[2510, 3347], [3347, 4292], [4292, 5433]],
  silent: [[30, 55], [55, 90], [90, 125]],
  bstalk: [[863, 1121], [1180, 1440], [1516, 1895]],
  blkngt: [[1175, 1527], [1608, 1961], [2065, 2582]],
  vigil: [[500, 650], [685, 836], [880, 1100]],
  necras: [[919, 1149], [1210, 1458], [1535, 1850]],
  nasti: [[1891, 2456], [2586, 3154], [3320, 4150]],
};
export function recoveryStat(build: Build) {
  const [min, max] = recoveryFrames[build.operator][build.elite];
  // Necrass's special Servant starts with +200% HP. Upgrades
  // are additive to that bonus, not multiplicative. https://prts.wiki/w/死芒
  const scale = build.operator === 'necras' && build.skill === 3
    ? 3 + .8 * Math.min(6, Math.max(0, Math.floor(build.servantUpgrades || 0))) : 1;
  // sktok_nasti_nstbld adds flat HP at the second and third
  // active stages. Those stage bonuses replace one another.
  const bonus = build.operator === 'nasti' && build.skill === 3
    ? [0, 1000, 2000][(build.platformLevel ?? 1) - 1] ?? 0 : 0;
  return bonus + scale * Math.round(min + (max - min) * (build.level - 1) / (build.character.phases[build.elite].maxLevel - 1));
}

// WAH-Y removes the distance penalty. Ceylon S1 ignores it, and the
// regeneration fields from Lumen S1 and Nowell S2 do not scale direct heals.
export function usesHealingDistance(b: Build) {
  // Dedicated profiles carry the game's "healer" branch ID until the
  // published roster supplies its display name, Therapist.
  const therapist = b.character.subclass === 'Therapist' || b.character.branch === 'healer';
  return therapist && !['ceylon:1', 'lumen:1', 'nowell:2'].includes(b.operator + ':' + b.skill)
    && moduleData(b)?.code !== 'WAH-Y';
}

// Reed's S2 animation describes fireballs. Use the unmodified attack cue
// from S1 for her ordinary shots. Silence's S2 has her normal healing cue.
export function casterTiming(b: Build, skill: Coefficients, interval: number) {
  const cue = timingFields(b.operator === 'reed2' ? { ...b, skill: 1 } : b);
  const period = Math.max(1, Math.round(interval * framesPerSecond));
  const first = cue('length') ? Math.round(period * cue('release') / cue('length')) : 0;
  const span = Math.round((skill.heal_duration ?? skill.duration) * framesPerSecond);
  return { first, period, count: Math.max(0, Math.ceil((span - first) / period)) };
}

export function healingOutput(
  build: Build,
  atk: number,
  interval: number,
  skill: Coefficients,
  firstTalent: Coefficients,
  secondTalent: Coefficients,
  moduleTrait: Coefficients,
  primaryDamage = 0,
  targetCount = 1,
  targetRes = 0,
): HealingOutput | null {
  const { character, operator } = build;
  const trait = { ...character.healingTrait, ...moduleTrait };
  const distance = build.distantHealingTarget && usesHealingDistance(build) ? trait.heal_scale ?? 0.8 : 1;
  let concurrent: HealingOutput['concurrent'];
  let direct: HealingOutput['direct'] = null;
  let cast: HealingOutput['cast'];
  let mist: HealingOutput['mist'];
  let elemental: HealingOutput['elemental'];
  let support: HealingOutput['support'];
  let regeneration = 0;
  let conditional: HealingOutput['conditional'] = null;
  let note: ModelText[] = [];

  let regenerationTargets: number | undefined;
  const talent = recoveryTalent(build, 0);
  const rose = operator === 'rosesa' ? talent.heal_scale ?? 1 : 1;
  let openingHeal = skill.opening_damage ? skill.opening_damage * skill.heal_damage : 0;
  let triggered = false;
  if (skill.healing || skill.mixed_healing) {
    const key = operator + ':' + build.skill;
    const { elite, potential } = build;
    const allyHp = healingAllyHp(build);
    triggered = ['ascln:3', 'highmo:2', 'ulpia:2', 'makoto:1', 'oxi:2', 'pedro:2', 'necras:3'].includes(key);
    const hp = skill.regen_hp || skill.heal_hp || operator === 'kirara' ? selfHp(build, skill) : 0;
    const nearl = operator === 'nearl' && elite ? skill.module_nearl ?? (potential >= 5 ? 1.12 : 1.1) : 1;
    const targets = operator === 'cgbird' ? moduleData(build)?.extra['skill@max_target'] ?? skill.heal_targets ?? 3
      : skill.heal_targets ?? 1;
    let amount = 0;
    if (skill.drone) {
      amount = recoveryStat(build);
      if (!build.includeCaster) note.push(say('heal.drone'));
    } else if (skill.token_restore) {
      amount = recoveryStat(build) * skill.token_restore;
    } else if (skill.shield_contact) {
      amount = resist(atk * skill.shield_contact * skill.shield_drain, targetRes);
    } else if (skill.reaper) {
      amount = (skill.module_reaper ?? 50) * Math.min(targetCount, 2) * skill.reaper;
    } else if (skill.heal_damage) {
      amount = (skill.direct_hit ?? primaryDamage) * targetCount * skill.heal_damage;
      note.push(say('heal.mitigated'));
    } else if (skill.heal_hp) {
      amount = hp * skill.heal_hp;
    } else if (skill.triggered_heal) {
      amount = skill.triggered_heal * (talent.value1 ?? 0);
    } else if (skill.heal_flat) {
      amount = skill.heal_flat;
    } else if (skill.heal_scale || !(skill.heal_regen || skill.regen_hp || skill.flat_regen || skill.ep_flat
      || skill.token_regen || skill.copied_regen || skill.injury_shield || operator === 'kirara')) {
      amount = atk * (skill.heal_scale ?? 1) * nearl * rose * distance + allyHp * (skill.ally_hp ?? 0);
    }
    if (skill.module_heal && !skill.drone && !skill.token_restore) amount *= skill.module_heal;
    if (key === 'gvial2:1') amount *= recoveryTalent(build, 1).heal_scale_1 ?? 1;
    if (operator === 'sensi' || operator === 'cgbird') amount *= talent.heal_scale ?? 1;
    if (operator === 'finlpp') amount *= moduleData(build)?.extra.heal_scale ?? 1;
    const extra = skill.heal_chain
      ? Array.from({ length: targets - 1 }, (_, i) => amount * (trait['attack@chain.atk_scale'] ?? 0.75) ** (i + 1))
      : skill.heal_splash ? Array.from({ length: targets - 1 }, (_, i) => amount * (key === 'taraxa:2' && i === 0 ? 1 : skill.heal_splash))
      : undefined;
    if (amount > 0) {
      const packet = { amount, targets, ...(extra && { bounceAmounts: extra }) };
      if (skill.heal_once) cast = packet;
      else direct = { ...packet, interval: skill.heal_tick ?? interval };
    }
    const regenScale = skill.injured_regen && build.healingTargetBelowHalf ? skill.injured_regen : skill.heal_regen;
    regeneration = (skill.regen_hp ?? 0) * hp + (skill.flat_regen ?? 0) + atk * (regenScale ?? 0);
    regenerationTargets = skill.regen_hp ? 1 : skill.regen_targets;
    if (skill.token_regen) regeneration = recoveryStat(build) * skill.token_regen;
    if (skill.copied_regen && !(build.copyForm && build.copyForm > 2)) regeneration = allyHp * skill.copied_regen;
    if (skill.damage_per_second) {
      regeneration += skill.damage_per_second * targetCount * skill.heal_damage;
      regenerationTargets = 1;
    }
    if (build.includeCaster && (key === 'reed2:2' || key === 'silent:2')) {
      const packet = skill.drone ? atk * (skill.module_heal ?? 1) : skill.ordinary_damage * skill.heal_damage;
      concurrent = { ...casterTiming(build, skill, interval), amount: packet };
      note.push(say(skill.drone ? 'recovery.droneOwner' : 'recovery.reedOwner', {
        first: concurrent.first, count: concurrent.count, amount: Number(packet.toFixed(2)),
        interval: Number(interval.toFixed(3)),
      }));
    }
    if (key === 'reed2:2' && direct && skill.hits > 3) {
      const perContact = amount / skill.hits;
      direct = { amount: perContact * 3, interval: skill.heal_tick, targets: 2, bounceAmounts: [perContact * (skill.hits - 3)] };
    }
    if (operator === 'reed2') {
      if ((build.skill === 1 || build.skill === 2) && (build.reedCinder !== undefined || !elite))
        note.push(say(skill.final_scale ? 'heal.cinderActive' : 'heal.cinderOff'));
      if (elite === 2) note.push(say('heal.reedSelf', { percent: skill.module_self ? Math.round(skill.module_self * 100) : potential >= 6 ? 55 : 50 }));
    }
    if (operator === 'shu' && elite) {
      regeneration += (skill.module_shu ?? ((elite === 2 ? 70 : 40) + (potential >= 5 ? 5 : 0))) * (skill.regen_talent ?? 1);
      note.push(say('heal.sown'));
      const bonus = shuBonuses(build);
      if (bonus.atk || bonus.speed)
        note.push(say('recovery.shuApplied', { atk: Math.round(100 * bonus.atk), speed: bonus.speed }));
    }
    if (operator === 'hpsts') {
      regeneration += hp * (talent.hp_recovery_per_sec_by_max_hp_ratio ?? 0);
      regenerationTargets = 1;
      openingHeal = hp * (moduleData(build)?.extra.hp_ratio ?? 0);
      if (openingHeal) note.push(say('recovery.opening', { amount: Number(openingHeal.toFixed(2)) }));
    }
    if (key === 'whispr:1' && talent.atk_to_hp_recovery_ratio) {
      regeneration = atk * talent.atk_to_hp_recovery_ratio;
      regenerationTargets = targets;
      note.push(say('recovery.resistance', { seconds: recoverySkill(build)['status_resistance[limit]'] }));
    }
    if (key === 'whispr:2') {
      regeneration = atk * (skill.module_regen ?? ((elite === 2 ? 0.06 : 0.03) + (potential >= 5 ? 0.01 : 0))) * skill.regen_talent;
      regenerationTargets = 1;
      note.push(say('heal.resistance'));
    }
    if (key === 'kirara:2') {
      regeneration = hp * (skill.module_regen ?? (elite === 2 ? 0.02 : 0.01)) * skill.regen_talent;
      regenerationTargets = 1;
      note.push(say('heal.nearby'));
    }
    if (operator === 'amiya3' && build.skill > 0) {
      regeneration = allyHp * (skill.module_regen ?? [0, 0.015, 0.025][elite]);
      note.push(say('heal.allyHp', { hp: allyHp }));
      if (skill.heal_area) {
        // One ally gets the trait heal, every ally gets the additional area heal.
        const splash = skill.heal_area * atk;
        direct = { amount: amount + splash, interval, targets: maxHealingAllies, bounceAmounts: Array(maxHealingAllies - 1).fill(splash) };
      }
    }
    if (character.subclass === 'Wandering Medic') {
      elemental = { ratio: (skill.module_recovery ?? 0.5) * (build.highInjury && skill.ep_injured ? skill.ep_injured : skill.ep_bonus ?? 1), aura: atk * (skill.ep_tick ?? 0), targets };
    }
    if (skill.ep_flat) elemental = { ratio: 0, aura: skill.ep_flat, targets: 1 };
    if (operator === 'ansel' && elite && direct) {
      const probability = (build.level === 55 ? 0.15 : 0.07) + (potential >= 5 ? 0.03 : 0);
      direct.targets = 2;
      direct.bounceAmounts = [direct.amount * probability];
      note.push(say('heal.ansel', { percent: Math.round(probability * 100) }));
    }
    if (skill.heal_hp || skill.regen_hp || (skill.heal_flat && operator !== 'nasti') || ['yak:1', 'rdoc:1', 'monstr:3', 'ulpia:2', 'tiger:2', 'gvial2:1', 'oxi:2'].includes(key))
      note.push(say('heal.self'));
    if (operator === 'sensi') note.push(say('recovery.cooking', { seconds: skill.duration }));
    if (build.skill === 1 && ['demkni', 'nearl', 'baslin', 'shu', 'bldsk', 'zebra'].includes(operator)) note.push(say('heal.underHalf'));
    if (operator === 'demkni') note.push(say('heal.saria', { count: build.healingAtkStacks ?? 0 }));
    if (operator === 'ccheal') note.push(say(build.healingTargetBelowHalf ? 'heal.low' : 'heal.high'));
    switch (key) {
      case 'blkngt:1': note.push(say('heal.asleep')); break;
      case 'bstalk:1': note.push(say('heal.crab')); break;
      case 'vigil:2': note.push(say('heal.wolf')); break;
      case 'nasti:2': note.push(say('heal.overseer')); break;
      case 'nasti:3': note.push(say('heal.platform', { hp: recoveryStat(build) })); break;
      case 'necras:3': note.push(say('heal.servant', { hp: Math.round(recoveryStat(build)) })); break;
      case 'mlyss:2': note.push(say('heal.meleeCopy', { hp: allyHp })); break;
      case 'excu2:3': note.push(say('heal.reaper')); break;
      case 'surtr:3': note.push(say('heal.surtr')); break;
      case 'hsgma2:2': note.push(say('heal.shield')); break;
      case 'bldsk:1': note.push(say('heal.allyHp', { hp: allyHp })); break;
      case 'baslin:2': note.push(say('note.archive.bassline')); break;
      case 'kalts:2': case 'kalts:3': if (!skill.mixed_healing) note.push(say('heal.kalts')); break;
      case 'sunbr:2': note.push(say('heal.cooking')); break;
      case 'chnut:2': note.push(say('heal.consecutive')); break;
      case 'monstr:3': note.push(say('heal.monstrDrain')); break;
      case 'harold:2': note.push(say(build.highInjury ? 'heal.elementHigh' : 'heal.elementLow')); break;
      case 'amiya3:2': note.push(say('heal.amiya', { amount: Number((skill.opening_damage * skill.heal_damage).toFixed(2)) })); break;
      case 'reed2:2':
        note.push(say(build.includeCaster ? 'recovery.balls' : 'heal.reedBalls', { count: skill.hits }));
        if (skill.hits > 3) note.push(say('heal.reedSecondHost'));
        break;
      case 'reed2:3': note.push(say('heal.cinder')); break;
      case 'titi:1': case 'titi:3': note.push(say(skill.sleep_dot ? 'heal.titiAsleep' : skill.atk_scale ? 'heal.stationary' : 'heal.titi')); break;
      case 'marcil:1': case 'makoto:1': case 'makoto:3': note.push(say('heal.alternate')); break;
      case 'highmo:2': case 'ascln:3': case 'ulpia:2': note.push(say('heal.triggered')); break;
      case 'tuye:2': note.push(say('heal.tuye')); break;
      case 'cetsyr:2': note.push(say('heal.particle')); break;
      case 'tanya:1': case 'philae:1': note.push(say('heal.onlyInjury')); break;
    }
  } else if (operator === 'skadi2' && build.skill !== 3) {
    const key = 'attack@atk_to_hp_recovery_ratio';
    regeneration = atk * (skill[key] ?? trait[key] ?? 0);
    note = [say('heal.skadi2')];
  } else if (operator === 'haruka') {
    if (build.skill > 0) {
      direct = {
        amount: atk * trait.heal_scale,
        interval,
        targets: trait['attack@max_target_heal'] + (skill['attack@max_target_heal_add'] ?? 0),
      };
      if (build.skill === 2) note = [say(build.firstHealingCast ? 'heal.haruka.first' : 'heal.haruka.later'), say('heal.haruka.arts')];
    }
    if (secondTalent.heal_scale > 0) {
      conditional = { amount: atk * secondTalent.heal_scale, label: say('heal.haruka.bubble') };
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
    note = [say(usesReconstruction ? 'heal.monstr.reconstruction' : 'heal.monstr.chain')];
  } else if (operator === 'agoat2' && trait.ep_heal_ratio > 0) {
    const multiplier = skill.talent_scale ?? 1;
    if (secondTalent.max_hp) support = {
      maxHp: secondTalent.max_hp * multiplier, injuryReduction: secondTalent.ep_damage_resistance * multiplier,
    };
    if (build.skill === 2 && skill.barrier_duration > 0) {
      cast = { amount: atk, barrier: { amount: atk * skill['agoat2_s_2[shield].atk_scale'], duration: skill.barrier_duration } };
      note = [say('heal.agoat2.barrier')];
    } else {
      const repeats = build.skill === 3 ? 5 : undefined;
      direct = { amount: atk * (skill['attack@heal_scale'] ?? 1), interval,
        targets: repeats ?? (build.skill === 1 ? 2 : 1), ...(repeats && { repeats }) };
      if (firstTalent.max_stack_cnt) mist = { amount: atk * firstTalent.heal_scale, stacks: firstTalent.max_stack_cnt, duration: firstTalent.duration };
      elemental = { ratio: trait.ep_heal_ratio, aura: atk * (skill['agoat2_s_1[aura].ep_heal_ratio'] ?? 0) };
      note = repeats ? [say('heal.agoat2.pulses')] : [];
      if (mist) note = [...note, say('heal.agoat2.mist')];
    }
  } else if (operator === 'lumen') {
    const cleanse = build.skill === 3 && skill['attack@trigger_time'] > 0 && build.healingTargetHasStatus;
    direct = {
      amount: atk * distance * (cleanse ? skill.heal_scale : 1), interval, targets: 1,
      ...(cleanse && { ammo: skill['attack@trigger_time'] }),
    };
    if (build.skill === 3) note = [cleanse ? say('heal.lumen.cleanse', { ammo: direct.ammo! }) : say('heal.lumen.ordinary')];
  } else if (character.branch === 'Chain Medic') {
    const targets = 3 + (skill.extra_bounce ?? 0);
    direct = { amount: atk, interval, targets, bounceAmounts: Array.from({ length: targets - 1 }, (_, i) => atk * 0.75 ** (i + 1)) };
  } else if (character.basicAttack === 'Healing' || character.branch === 'physician' || character.branch === 'ringhealer') {
    const talent = operator === 'susuro' && build.lowCostHealingTarget ? firstTalent.heal_scale ?? 1 : 1;
    const moduleMultiplier = operator === 'susuro' && build.healingTargetBelowHalf ? moduleTrait.heal_scale ?? 1 : 1;
    direct = {
      amount: atk * talent * moduleMultiplier * rose * distance,
      interval,
      targets: character.branch === 'ringhealer' || character.branch === 'Multi-target Medic'
        ? (moduleTrait['attack@max_target'] ?? (operator === 'breeze' && build.skill === 1 ? 2 : 3))
        : (operator === 'ceylon' || operator === 'myrrh') && build.skill === 2 ? 2 : skill.heal_targets || 1,
    };
    if (operator === 'flower') regeneration = atk * (firstTalent.atk_to_hp_recovery_ratio ?? 0);
    if (character.subclass === 'Wandering Medic' && build.skill === 0) {
      elemental = { ratio: 0.5, aura: 0 };
    }
  }

  if (!direct && !cast && !regeneration && !conditional && !elemental && !skill.injury_shield) return null;
  const output = {
    direct,
    ...(cast && { cast }),
    ...(concurrent && { concurrent }),
    ...(mist && { mist }),
    ...(elemental && { elemental }),
    ...(support && { support }),
    regeneration,
    regenerationTargets,
    ...(openingHeal && { openingHeal }),
    ...(triggered && { triggered }),
    ...(skill.injury_shield && { injuryShield: skill.injury_shield }),
    conditional,
    note,
  };
  return { ...output, hps: healingForTargets(output, 1).perSecond };
}

/** Direct heals stop at their target cap. A modeled regeneration aura applies
 * to each requested ally in range. Conditional heals have no assumed frequency. */
export function healingForTargets(healing: Omit<HealingOutput, 'hps'>, allies: number, duration?: number, plan?: ActionTiming | null) {
  const { cast, direct, regeneration, mist, elemental } = healing;
  const directTargets = cast ? Math.min(cast.targets ?? allies, allies) : direct ? Math.min(direct.targets, allies) : 0;
  const packet = cast ?? direct;
  const perHeal = packet && directTargets > 0
    ? packet.amount + (packet.bounceAmounts?.slice(0, directTargets - 1).reduce((sum, amount) => sum + amount, 0)
      ?? packet.amount * ((direct?.repeats ?? directTargets) - 1)) : 0;
  const owner = allies > 0 && healing.concurrent;
  const ownerRate = owner ? owner.amount * framesPerSecond / owner.period : 0;
  const directRate = direct ? perHeal * (direct.echoDelay ? 2 : 1) / direct.interval + ownerRate : 0;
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
  const recipients = Math.min(allies, healing.regenerationTargets ?? allies);
  const elementalTargets = elemental?.aura ? Math.min(allies, elemental.targets ?? allies) : directTargets;
  const regenerationRate = regeneration * recipients + mistRate;
  const perSecond = direct || regenerationRate > 0 ? directRate + regenerationRate : null;
  const timed = duration && duration > 0 ? duration : 0;
  const counted = plan && (plan.kind === 'ammo' || plan.kind === 'attack' || plan.kind === 'tick');
  const directTotal = counted ? perHeal * (plan.expectedHits ?? plan.count) + (owner ? owner.count * owner.amount : 0) : directRate * timed;
  const total = healing.triggered ? null : cast ? perHeal + regenerationRate * timed : direct?.ammo !== undefined ? perHeal * direct.ammo
    : (timed || counted) && perSecond !== null
      ? directTotal + regeneration * recipients * timed + mistTotal + (healing.openingHeal ?? 0) : null;
  const auraRate = (elemental?.aura ?? 0) * elementalTargets;
  return { perHeal, perSecond, total, directTargets, targets: regeneration > 0 ? Math.max(recipients, directTargets) : directTargets,
    regenerationRate,
    elementalPerHeal: elemental && packet ? perHeal * elemental.ratio : null,
    elementalPerSecond: elemental && (direct || auraRate) ? directRate * elemental.ratio + mistRate + auraRate : null,
    totalElementalRecovery: elemental && (cast || timed || counted)
      ? ((cast ? perHeal : directTotal) * elemental.ratio + auraRate * timed + mistTotal) : null,
    elementalTargets,
  };
}

export function healingDuration(build: Build) {
  if (build.operator === 'whispr' && build.skill === 1) return recoverySkill(build)['status_resistance[limit]'];
  if (build.operator === 'haruka' && build.skill === 2 && !build.firstHealingCast) return undefined;
  const skill = build.character.skills.find(s => s.slot === build.skill);
  const rank = skill?.ranks[build.rank - 1];
  if (rank?.no_heal_total) return undefined;
  return rank?.heal_duration ?? (skill?.archive?.actions[build.rank - 1]?.permanent ? undefined : rank?.duration);
}

export function healingMeasures(build: Build, healing: HealingOutput, allies: number) {
  const plan = actionTiming(build, null, healing);
  const duration = plan && ['trigger', 'unbounded', 'variable'].includes(plan.kind) ? undefined : healingDuration(build);
  // Damage-linked regeneration (Cinder, Sleep) starts at the first hit.
  // Continuous auras instead start immediately and last the entire window.
  const linked = build.operator === 'reed2' && build.skill === 3 || build.operator === 'titi' && build.titiTarget === 'asleep';
  const span = duration && linked && plan ? Math.floor(Math.max(0, duration - (plan.first + 1) / framesPerSecond)) : duration;
  const { perHeal, perSecond, total, ...details } = healingForTargets(healing, allies, span, plan);
  return { healingPerHeal: perHeal > 0 ? perHeal : null, hps: perSecond, totalHealing: total,
    injuryBarrier: healing.cast?.barrier?.amount ?? healing.injuryShield ?? null, ...details };
}
