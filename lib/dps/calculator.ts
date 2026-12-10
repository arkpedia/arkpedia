import { elements, sourceAction } from './sources';
import { additionalEffects } from './effects';
import { healingAtkBonus, healingForTargets, healingOutput } from './healing';
import type { SkillReference, TargetRule } from './archivedSkills';
import { named, say, type ModelKey, type ModelText } from './strings';
import { getBaseStats, getTrustBonus, type OperatorStats } from '../operators/operatorStats';

type Values = Record<string, number>;
interface Candidate {
  elite: number;
  level: number;
  potential: number;
  values: Values;
}
export interface Profile {
  id: string;
  name: string;
  region: string;
  branch: string;
  rarity: number;
  subclass?: string;
  icon?: string;
  aliases?: string[];
  basicAttack?: 'Physical' | 'Arts' | 'Healing' | 'None';
  normalTargets?: TargetRule;
  skillTiming?: Record<number, 'manual' | 'auto'>;
  trust: number;
  buildStats?: OperatorStats;
  healingTrait?: Values;
  phases: { maxLevel: number; start: number; end: number; interval: number; block?: number }[];
  potential: Values[];
  talents: Candidate[][];
  skills: {
    manual: boolean;
    eventRecovery?: { kind: 'attack' | 'hit'; automatic: boolean; nextAttack?: boolean };
    token: null | { id: string; name: string; phases: Profile['phases'] };
    slot: number;
    name: string;
    icon?: string;
    elite: number;
    ranks: Values[];
    archive?: SkillReference;
    useArchiveAction?: true;
  }[];
  alternateModule: Profile['module'];
  thirdModule?: Profile['module'];
  module: null | {
    name: string;
    level: number;
    statsOnly?: true;
    importIndex?: number;
    stages: {
      stats: Values;
      tokenStats: Record<string, Values>;
      trait: Values;
      talents: Record<string, Candidate[]>;
    }[];
  };
}

export interface Build {
  character: Profile;
  id: number;
  operator: string;
  elite: number;
  level: number;
  potential: number;
  trust?: number;
  skill: number;
  rank: number;
  stage: number;
  tenacity: boolean;
  lastStand: boolean;
  plotSummon: boolean;
  trapInRange: boolean;
  alternateModule: boolean;
  thirdModule?: boolean;
  traitActive: boolean;
  control: 'none' | 'one' | 'both';
  stacked: boolean;
  penetrationStacks?: number;
  firstHealingCast?: boolean;
  healingTargetHasStatus?: boolean;
  distantHealingTarget?: boolean;
  abyssalAlly?: boolean;
  twoAlliesInRange?: boolean;
  lowCostHealingTarget?: boolean;
  healingTargetBelowHalf?: boolean;
  targetCount?: number;
  customDamage?: {
    type: DamageType;
    percent?: number;
    hits?: number;
    interval?: number;
  };
}
export interface Target {
  def: number;
  res: number;
  elementalRes: number;
  injuryRes: number;
  thresholdOverride?: number;
  tier: 'Grunt' | 'Elite' | 'Boss';
  burst: string;
}
export const initialTarget: Target = {
  def: 400,
  res: 20,
  elementalRes: 0,
  injuryRes: 0,
  tier: 'Boss',
  burst: 'None',
};
export function profile(b: Build) {
  return b.character;
}
export function createBuild(p: Profile, id: number): Build {
  const operator = p.id;
  const rank = [4, 7, 10][p.phases.length - 1];
  const recommendedSkill = p.skills.findLast(s => !s.useArchiveAction) ?? p.skills.findLast(s =>
    s.archive?.actions[Math.min(rank, s.ranks.length) - 1]);
  return {
    id,
    character: p,
    operator,
    elite: p.phases.length - 1,
    level: p.phases.at(-1)!.maxLevel,
    potential: 1,
    skill: ['phatm2', 'phatom', 'skadi2', 'haruka', 'agoat2'].includes(operator) ? 2 : (recommendedSkill?.slot ?? 0),
    rank,
    stage: ['mlyss', 'ifrit', 'logos', 'ebnhlz', 'thorns', 'vvana'].includes(operator) ? 3 : 0,
    tenacity: false,
    lastStand: false,
    plotSummon: false,
    trapInRange: false,
    alternateModule: false,
    traitActive: false,
    control: 'none',
    stacked: true,
  };
}
export function selectedModule(b: Build) {
  if (b.thirdModule) return b.character.thirdModule;
  return (b.alternateModule && b.character.alternateModule) || b.character.module;
}
export function normalize(b: Build): Build {
  const p = profile(b);
  const level = Math.min(p.phases[b.elite].maxLevel, Math.max(1, Math.round(b.level)));
  const sk = p.skills.find((s) => s.slot === b.skill && s.elite <= b.elite);
  const next = {
    ...b,
    level,
    skill: sk?.slot ?? 0,
    rank: Math.min(b.rank, [4, 7, 10][b.elite], sk?.ranks.length ?? 10),
    stage: b.elite === 2 && level >= (selectedModule(b)?.level ?? Infinity) ? b.stage : 0,
  };
  if (next.targetCount !== undefined) next.targetCount = boundedCount(next.targetCount, limits(next).maximum);
  return next;
}

const reviewedTargets: Record<string, TargetRule | 'rank'> = {
  'chen:2': 'rank', 'caledo:1': 'block', 'caledo:2': 'block',
  'ifrit:1': 'area', 'skadi2:3': 'area', 'hsgma2:3': 'rank',
  'doroth:2': 'area', 'doroth:3': 'area', 'warmy:2': 2,
};
const rankTargets = (rank: Values) => rank.max_target ?? rank['attack@max_target'];
const areaLimit = 100;
const maxForRule = (rule: TargetRule | undefined, block: number) => rule === 'area' ? areaLimit : rule === 'block' ? block : rule ?? 1;
const boundedCount = (value = 1, maximum: number) =>
  Number.isFinite(value) ? Math.max(1, Math.min(maximum, Math.floor(value))) : 1;

function limits(b: Build) {
  const skill = b.character.skills.find(s => s.slot === b.skill);
  const action = skill?.archive?.actions[b.rank - 1];
  const rank = skill?.ranks[b.rank - 1] ?? {};
  const block = Math.max(1, (b.character.phases[b.elite].block ?? 1) + (rank.block ?? 0)
    + (selectedModule(b)?.stages[b.stage - 1]?.stats.block_cnt ?? 0));
  const normal = b.character.normalTargets;
  const reviewed = reviewedTargets[b.operator + ':' + b.skill];
  const rule = !skill ? normal : skill.useArchiveAction
    ? action?.targets ?? (action?.kind === 'attack' || action?.nextAttack ? normal : undefined)
    : reviewed === 'rank' ? rankTargets(rank) : reviewed ?? (b.operator === 'ulpia' && b.skill === 3 ? normal : undefined);
  const custom = skill?.useArchiveAction && !action && usableCustomDamage(b);
  const hit = Math.max(1, maxForRule(custom ? 'area' : rule, block));
  const opening = b.operator === 'ulpia' && b.skill === 3 ? areaLimit : 1;
  return { hit, opening, maximum: Math.max(hit, opening),
    assumptionLimit: !!custom || rule === 'area' || opening === areaLimit, clustered: !!action?.cluster };
}

export function buildTargetLimit(build: Build) {
  return limits(normalize(build));
}

function usableCustomDamage(build: Build) {
  const source = build.customDamage;
  if (!source || source.percent === undefined || !Number.isFinite(source.percent) || source.percent <= 0) return undefined;
  return { ...source, percent: source.percent };
}
export const rankLabel = (n: number): ModelText => (n > 7 ? say('rank.mastery', { level: n - 7 }) : say('rank.level', { level: n }));
/** A build at a glance, in pieces the page joins with ` · `. */
export function buildLabel(b: Build): ModelText[] {
  return [
    say('build.level', { elite: b.elite, level: b.level }),
    say('build.potential', { potential: b.potential }),
    b.skill ? say('build.skill', { slot: b.skill, rank: rankLabel(b.rank) }) : defaultSource(b),
    b.stage ? say('build.module', { name: selectedModule(b)!.name, stage: b.stage }) : say('build.noModule'),
    ...((b.targetCount ?? 1) > 1 ? [say('build.targets', { count: b.targetCount! })] : []),
  ];
}
export function defaultSource(b: Build): ModelText {
  if (b.operator === 'skadi2') return say('source.regenerationAura');
  if (profile(b).basicAttack === 'Healing' || ['physician', 'ringhealer'].includes(profile(b).branch)) return say('source.normalHeal');
  if (profile(b).basicAttack === 'None') return say('source.noNormalAttack');
  if (['yu', 'cairn', 'cello'].includes(b.operator)) return say('source.talentAura');
  return say('source.normalAttack');
}
/** The conditions a build assumes, in pieces the page joins with ` · `. */
export function buildConditions(b: Build): ModelText[] {
  const when = (...parts: (ModelKey | ModelText | false | 0 | undefined | null)[]) =>
    parts.filter((part): part is ModelKey | ModelText => !!part).map(part => typeof part === 'string' ? say(part) : part);
  switch (b.operator) {
    case 'skadi2':
      return when(b.abyssalAlly && 'condition.abyssalAlly', b.twoAlliesInRange && b.stage && !b.alternateModule && 'condition.twoAllies');
    case 'haruka':
      return when(b.skill === 2 && (b.firstHealingCast ? 'condition.firstActivation' : 'condition.laterActivation'));
    case 'agoat2':
      return when(b.stage && b.alternateModule && b.traitActive && 'condition.injuredAlly');
    case 'lumen':
      return when(b.skill === 3 && (b.healingTargetHasStatus ? 'condition.cleanses' : 'condition.noStatus'),
        b.distantHealingTarget && 'condition.distantAlly');
    case 'susuro':
      return when(b.lowCostHealingTarget && 'condition.cheapAlly', b.healingTargetBelowHalf && b.stage && 'condition.allyBelowHalf');
    case 'hsgma2':
      return when(
        b.tenacity ? 'condition.maxTenacity' : 'condition.minTenacity',
        b.skill === 3 && (b.lastStand ? 'condition.lastStand' : 'condition.outsideLastStand'),
      );
    case 'qiubai':
      return when(
        `condition.control.${b.control}`,
        b.skill === 3 && (b.stacked ? 'condition.maxAspd' : 'condition.initialAspd'),
      );
    case 'angel':
      return when(
        b.stage && b.traitActive && (b.alternateModule ? 'condition.groundEnemy' : 'condition.aerialTarget'),
        b.stage >= 2 && b.alternateModule && say('condition.defIgnoreStacks', { count: b.penetrationStacks ?? 0 }),
      );
    case 'skadi':
      return when(b.stage && b.traitActive && (b.alternateModule ? 'condition.targetBlocked' : 'condition.afterRevival'));
    case 'phatom':
      return when(b.stage && b.alternateModule && b.traitActive && 'condition.phantomAlone');
    case 'rfrost':
    case 'robin':
    case 'doroth':
    case 'wulfen':
      return when(
        b.stage && b.lastStand && 'condition.enhancedTrap',
        b.operator === 'rfrost' && b.skill === 2 && (b.trapInRange ? 'condition.trapInRange' : 'condition.trapOutOfRange'),
      );
    default:
      return [];
  }
}
export type DamageType = 'Physical' | 'Arts' | 'True' | 'Elemental';
function resist(amount: number, resistance: number) {
  return amount * Math.max(0.05, 1 - resistance / 100);
}
export function mitigate(amount: number, type: DamageType, target: Target) {
  switch (type) {
    case 'Physical':
      return Math.max(amount * 0.05, amount - target.def);
    case 'Arts':
      return resist(amount, target.res);
    case 'Elemental':
      return resist(amount, target.elementalRes);
    case 'True':
      return amount;
  }
}
export const threshold = (tier: Target['tier']) => (tier === 'Boss' ? 2000 : 1000);
export function burstThreshold(target: Target) {
  return target.thresholdOverride ?? threshold(target.tier);
}
export const hitsRequired = (gauge: number, amount: number) =>
  amount > 0 ? Math.ceil(gauge / amount - 1e-10) : null;
export function calculate(build: Build, t: Target, priorBursts = 0) {
  const b = normalize(build),
    p = profile(b),
    phase = p.phases[b.elite];
  const mod = selectedModule(b)?.stages[b.stage - 1];
  const potential = p.potential.slice(0, b.potential - 1);
  const potStat = (key: string) => potential.reduce((sum, x) => sum + (x[key] ?? 0), 0);
  const archivedPhase = p.buildStats?.phases[b.elite];
  const trust = Math.min(100, b.trust ?? 100);
  const base =
    (archivedPhase ? getBaseStats(archivedPhase, b.level).atk
      : Math.round(phase.start + ((phase.end - phase.start) * (b.level - 1)) / Math.max(1, phase.maxLevel - 1))) +
    (p.buildStats ? getTrustBonus(p.buildStats, trust).atk : Math.round(p.trust * Math.floor(trust / 2) / 50)) +
    potStat('ATK') +
    (mod?.stats.atk ?? 0);
  function talent(index: number): Values {
    const upgraded = mod?.talents[index];
    const candidates = upgraded?.length ? upgraded : (p.talents[index] ?? []);
    return (
      candidates
        .filter(
          (c) =>
            (c.elite < b.elite || (c.elite === b.elite && c.level <= b.level)) && c.potential <= b.potential,
        )
        .at(-1)?.values ?? {}
    );
  }
  const first = talent(0),
    second = talent(1);
  const selected = p.skills.find((s) => s.slot === b.skill);
  const archiveAction = selected?.useArchiveAction ? selected.archive?.actions[b.rank - 1] : undefined;
  const custom = selected?.useArchiveAction && !archiveAction ? usableCustomDamage(b) : undefined;
  const available = !selected?.useArchiveAction || !!archiveAction || !!custom;
  const skill = available && !custom ? selected?.ranks[b.rank - 1] ?? {} : {};
  let buff = ['philae', 'deepcl', 'folivo', 'lasher'].includes(p.id) ? 0 : healingAtkBonus(b, skill, second, mod?.trait ?? {});
  if (['skadi', 'graceb'].includes(p.id)) buff += first.atk ?? 0;
  if (p.id === 'phatom' && b.skill === 2) buff += (skill.times - 1) * skill.atk;
  if (p.id === 'phatom' && b.traitActive) buff += mod?.trait.atk ?? 0;
  if (p.id === 'angel' || p.id === 'threye' || p.id === 'chen') buff += second.atk ?? 0;
  let speed = 100 + potStat('ATTACK_SPEED') + (mod?.stats.attack_speed ?? 0) + (skill.attack_speed ?? 0);
  if (p.id === 'agoat2' && b.traitActive) speed += mod?.trait.attack_speed ?? 0;
  if (p.id === 'monstr' && (!b.skill || b.skill === 2)) {
    if (b.skill === 2) buff += first.atk ?? 0;
    speed += (second.attack_speed ?? 0) * (skill.talent_scale ?? 1);
  }
  if (p.id === 'skadi' && b.traitActive) speed += mod?.trait.attack_speed ?? 0;
  if (p.id === 'angel') {
    speed += first.attack_speed ?? 0;
    if (b.traitActive) speed += mod?.trait.attack_speed ?? 0;
  }
  if (p.id === 'melan') buff += first.atk ?? 0;
  if (p.id === 'kaitou' && t.burst === 'Necrosis') buff += first.atk ?? 0;
  if (p.id === 'hsgma2' && b.tenacity) buff += (second.min_atk ?? 0) + (second.atk ?? 0);
  if (p.id === 'threye') speed += second.attack_speed ?? 0;
  if (p.id === 'botany')
    speed +=
      Math.min(first.max_stack_cnt ?? 0, Math.max(priorBursts, t.burst === 'Corrosion' ? 1 : 0)) *
      (first.attack_speed ?? 0);
  if (p.id === 'qiubai' && b.skill === 3)
    speed += ((b.stacked ? skill.max_stack_cnt : 0) - 1) * skill.attack_speed;
  const burstAtk =
    p.id === 'thumpy' ? Math.min(priorBursts, second.max_stack_cnt ?? 0) * (second.atk ?? 0) : 0;
  const atk = (base + burstAtk) * (1 + buff);
  const interval =
    Math.max(
      1,
      Math.round(
        (30 * (phase.interval + (skill.base_attack_time ?? 0)) * 100) / Math.min(600, Math.max(10, speed)),
      ),
    ) / 30;
  const packet = (scale: number, type: DamageType) => mitigate(atk * scale, type, t);
  let primary: DamageType = [
    'ritualist',
    'primcaster',
    'corecaster',
    'blastcaster',
    'mystic',
    'summoner',
    'artsfghter',
    'blessing',
  ].includes(p.branch)
    ? 'Arts'
    : 'Physical';
  if ((p.id === 'hsgma2' && b.skill) || (p.id === 'qiubai' && b.skill === 3)) primary = 'Arts';
  if (p.id === 'amiya' && b.skill === 3) primary = 'True';
  if (p.basicAttack === 'Arts') primary = 'Arts';
  const hits = p.id === 'hsgma2' && b.skill === 3 ? (b.lastStand ? 4 : 2)
    : p.basicAttack && p.branch === 'Swordmaster' ? 2 : 1;
  const components: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
  if (p.basicAttack !== 'None') {
    components[primary] = hits * packet(p.id === 'skadi' && b.traitActive ? (mod?.trait.atk_scale ?? 1) : 1, primary);
  }
  if (p.id === 'hsgma2') components.Arts += hits * packet(mod?.trait.atk_scale ?? 0, 'Arts');
  if (p.id === 'qiubai') {
    if (b.control !== 'none') {
      components.Arts += packet(
        (first.atk_scale_t ?? first.atk_scale ?? 0) * (skill.talent_scale ?? 1),
        'Arts',
      );
      const amp = b.control === 'both' ? (first.value ?? 1) : 1;
      components[primary] *= amp;
      if (primary !== 'Arts') components.Arts *= amp;
    }
    components.Arts += packet(mod?.trait.atk_scale_m ?? 0, 'Arts');
  }
  let injury = 0,
    splash = 0,
    periodic = 0;
  let summon: { ticks: number; damage: number; injury: number; ticksToBurst: number | null } | null = null;
  let empowered: { damagePerHit: number; injuryPerHit: number; hits: number } | null = null;
  const scale = p.id === 'phatm2' && t.tier !== 'Grunt' ? (mod?.trait.ep_damage_scale ?? 1) : 1;
  const buildup = (raw: number) => (t.burst !== 'None' ? 0 : resist(raw * scale, t.injuryRes));
  if (p.id === 'phatm2') {
    injury = buildup(atk * (first['attack@ep_damage_ratio'] ?? 0));
    splash = buildup(atk * (first.ep_damage_ratio ?? 0));
    if (b.skill === 1) {
      // One empowered attack follows sp ordinary attacks (offensive recovery, no external SP).
      const cycle = 1 + skill.sp;
      empowered = {
        damagePerHit: packet(skill.atk_scale, 'Arts'),
        injuryPerHit: injury * skill.ep_damage_scale,
        hits: skill.times,
      };
      components.Arts = (skill.sp * components.Arts + skill.times * empowered.damagePerHit) / cycle;
      const boundNormals = Math.min(skill.sp, Math.max(0, Math.ceil(skill.unmove / interval) - 1));
      injury =
        (injury * (skill.sp + boundNormals * (skill.ep_damage_scale - 1)) +
          skill.times * empowered.injuryPerHit) /
        cycle;
      // Splash lands on adjacent, unbound enemies.
      splash *= (skill.sp + skill.times) / cycle;
    }
    if (b.skill === 2) {
      const ticks = Math.round(skill.buff_time / skill.interval_damage);
      const perTick = buildup(atk * skill.ep_damage_ratio_token);
      summon = {
        ticks,
        damage: ticks * packet(skill.atk_scale, 'Arts'),
        injury: ticks * perTick,
        ticksToBurst: hitsRequired(burstThreshold(t), perTick),
      };
    }
    if (b.skill === 3) periodic = buildup(atk * skill.ep_damage_ratio) / skill.interval;
  }
  const token = selected?.token;
  let sourceAtk = atk;
  let secondaryDamage: number | undefined;
  let source = available && !archiveAction && !custom ? sourceAction({
    id: p.id,
    slot: b.skill,
    atk,
    interval,
    target: t,
    skill,
    talent: first,
    second,
    trait: mod?.trait ?? {},
    proc: b.lastStand,
    inRange: b.trapInRange,
    traitActive: b.traitActive,
    penetrationStacks: b.penetrationStacks ?? 0,
  }) : null;
  const targetLimits = limits(b);
  const targetCount = boundedCount(b.targetCount, targetLimits.hit);
  const openingTargets = boundedCount(b.targetCount, targetLimits.opening);
  if (custom) {
    const parts: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    parts[custom.type] = boundedCount(custom.hits, 100) * mitigate(base * Math.min(10000, custom.percent) / 100, custom.type, t);
    const cadence = custom.interval && Number.isFinite(custom.interval) && custom.interval > 0
      ? Math.max(0.1, Math.min(1200, custom.interval)) : null;
    source = { parts, cadence, strikes: boundedCount(custom.hits, 100), injury: 0, name: named(selected!.name), unit: cadence ? 'attack' : 'cast',
      note: [say('note.custom')] };
  }
  if (archiveAction) {
    const branch = p.subclass ?? p.branch;
    const type = archiveAction.type ?? (branch === 'Phalanx Caster' ? 'Arts' : primary);
    const scale = (targetCount === 1 ? skill.single_target_scale : undefined) ?? skill.atk_scale ?? 1;
    const rangeScale = branch === 'Lord' && !archiveAction.melee ? 0.8 : 1;
    const damageTarget = type === 'Physical' && skill.def_ignore
      ? { ...t, def: Math.max(0, t.def - skill.def_ignore) } : t;
    const parts: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    const repeats = skill.hits ?? (archiveAction.kind === 'attack' && !skill.atk_scale ? hits : 1);
    const bombs = skill.bombs ? Math.min(skill.bombs, targetCount) : 1;
    if (archiveAction.kind !== 'attack' || p.basicAttack !== 'None' || ['Liberator', 'Phalanx Caster'].includes(branch)) {
      parts[type] = repeats * mitigate(atk * scale * rangeScale, type, damageTarget);
      if (skill.followup_hits) parts[type] += skill.followup_hits * mitigate(atk * skill.followup_scale, type, damageTarget);
      parts[type] *= bombs;
      if (archiveAction.splashScale) {
        secondaryDamage = repeats * mitigate(atk * scale * rangeScale * archiveAction.splashScale, type, damageTarget);
      }
    }
    source = {
      parts,
      cadence: archiveAction.kind === 'cast' || archiveAction.kind === 'trigger' ? null
        : archiveAction.kind === 'tick' ? skill.period : interval,
      strikes: (repeats + (skill.followup_hits ?? 0)) * bombs,
      unit: archiveAction.kind,
      name: named(selected!.name),
      injury: 0,
      note: ([
        archiveAction.splashScale && 'note.archive.splash',
        archiveAction.cluster && 'note.archive.cluster',
        p.id === 'mlynr' && 'note.archive.mlynr',
        p.id === 'amiya' && b.skill === 2 && 'note.archive.amiya',
        branch === 'Lord' && !archiveAction.melee && 'note.archive.lord',
        branch === 'Spreadshooter' && 'note.archive.spreadshooter',
      ] as const).filter((key): key is Exclude<typeof key, false | 0 | undefined> => !!key).map(key => say(key)),
    };
  }
  if (summon && b.plotSummon) {
    source = {
      parts: { Physical: 0, Arts: summon.damage / summon.ticks, True: 0, Elemental: 0 },
      injury: summon.injury / summon.ticks,
      name: say('source.bloodsWhisperTick'),
      cadence: skill.interval_damage,
      unit: 'tick',
      strikes: 1,
      note: [say('note.summon.window')],
    };
    splash = 0;
  }
  if (token) {
    const phase = token.phases[b.elite];
    const tokenAtk =
      Math.round(
        phase.start + ((phase.end - phase.start) * (b.level - 1)) / Math.max(1, phase.maxLevel - 1),
      ) + (mod?.tokenStats[token.id]?.atk ?? 0);
    const tokenInterval =
      Math.max(
        1,
        Math.round(
          (30 * phase.interval * 100) /
            (100 + (skill.attack_speed ?? 0) + (mod?.tokenStats[token.id]?.attack_speed ?? 0)),
        ),
      ) / 30;
    const parts = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    const usesOwner = (p.id === 'otter' && b.skill === 2) || (p.id === 'ling' && b.skill === 3);
    const type =
      usesOwner || p.id === 'ling' || (p.id === 'mgllan' && b.skill === 2) || p.id === 'lasher'
        ? 'Arts'
        : 'Physical';
    const oneUse = (p.id === 'otter' && b.skill === 2) || (p.id === 'ling' && b.skill === 2);
    const actorAtk = usesOwner ? atk : tokenAtk * (1 + (skill.atk ?? 0));
    sourceAtk = actorAtk;
    parts[type] = mitigate(actorAtk * (skill.atk_scale ?? 1), type, t);
    source = {
      parts,
      name: say(oneUse ? 'source.tokenActivation' : usesOwner ? 'source.tokenAura' : 'source.tokenAttack', { name: token.name }),
      injury: 0,
      cadence: oneUse ? null : usesOwner ? skill.interval : tokenInterval,
      strikes: 1,
      unit: oneUse ? (p.id === 'otter' ? 'detonation' : 'activation') : usesOwner ? 'tick' : 'attack',
      note: [say('note.token.one'), say(usesOwner ? 'note.token.owner' : 'note.token.own'), say('note.token.active')],
    };
  }
  if (source) {
    Object.assign(components, source.parts);
    injury = source.injury;
  }
  if (p.id === 'cello' && (b.skill === 1 || b.skill === 2)) {
    periodic =
      t.burst === 'None'
        ? atk *
          (first.ep_damage_ratio ?? 0) *
          (second.ep_damage_scale ?? 1) *
          (t.tier === 'Grunt' ? 1 : (mod?.trait.ep_damage_scale ?? 1)) *
          Math.max(0.05, 1 - t.injuryRes / 100)
        : 0;
  }
  const healing = available && !custom ? healingOutput(b, atk, interval, skill, first, second, mod?.trait ?? {}) : null;
  const healingOnly = !!(healing?.direct || healing?.cast || healing?.regeneration);
  if (!available || healingOnly) {
    components.Physical = 0;
    components.Arts = 0;
    components.True = 0;
    components.Elemental = 0;
  }
  const cadence = !available || healingOnly ? null : source ? source.cadence : interval;
  const primaryDamage = Object.values(components).reduce((sum, amount) => sum + amount, 0);
  const damage = primaryDamage + (secondaryDamage ?? primaryDamage) * (targetCount - 1);
  const totalScale = primaryDamage > 0 ? damage / primaryDamage : 1;
  for (const type of Object.keys(components) as DamageType[]) components[type] *= totalScale;
  return {
    available,
    custom: !!custom,
    targetCount,
    openingTargets,
    primaryDamage,
    base,
    firstTalent: first,
    atk,
    sourceAtk,
    effects: available && !archiveAction && !custom ? additionalEffects(p.id, b.skill, atk, skill, first, mod?.trait ?? {}, t) : [],
    interval: cadence,
    attackInterval: interval,
    source: !available ? named(selected!.name) : healingOnly
      ? say(healing.direct ? 'source.directHealing' : healing.cast ? 'source.groupHeal' : 'source.regenerationAura')
      : source?.name ?? (b.skill ? say('source.skillAttacks') : defaultSource(b)),
    damageUnit: source?.unit ?? 'attack',
    note: source?.note ?? [],
    element: elements[p.id],
    components,
    damage,
    // Mean damage of one strike across all affected enemies. Secondary damage
    // components on the same strike are included in that strike.
    damagePerHit: empowered ? empowered.damagePerHit * targetCount : damage / (source?.strikes ?? hits),
    dps: cadence ? damage / cadence : null,
    healing,
    healingPerHeal: healing && (healing.direct || healing.cast) ? healingForTargets(healing, 1).perHeal : null,
    hps: healing?.hps ?? null,
    injury: available ? injury : 0,
    splash: available ? splash : 0,
    injuryRate: cadence ? injury / cadence + periodic : null,
    periodic: available ? periodic : 0,
    summon: available ? summon : null,
    empowered: available ? empowered : null,
    attacks: !available || empowered ? null : hitsRequired(burstThreshold(t), injury),
  };
}
