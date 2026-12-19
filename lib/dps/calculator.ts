import { personalSnapshot } from './personalUtility';
import { utilityKind } from './utilitySkills';
import { aakChance, averageCinder, nyamuVolley, schwarzHit, uptime } from './randomProcs';
import { priorContacts, contactWindow } from './contactSchedules';
import { droneWindow, hunterBasic, hunterCycle, hunterDamage, hunterOpeningAttack } from './branchSchedules';
import { applyScenario, normalizeScenarios, scenarioLabels } from './scenarios';
import { applyBaseTalent } from './baseTalents';
import { aimSeconds, droneAverage, variableModes } from './variableTiming';
import { applyModule, moduleData } from './modules';
import { actionTiming, activationOptions, laterRank, timingFields, timingNotes, type ActionTiming } from './timing';
import { frame } from './skillCasts';
import { secondaryScale, secondaryInjury, secondarySkill, secondaryTalent } from './secondaryData';
import { adjustToken, tokenStats } from './archiveTokens';
import { branchConditions } from './branchDamage';
import { adjustPartial } from './partialDamage';
import { elements, lexicalEvolution, sourceAction } from './sources';
import { sidePackets, typewriter, writerVolley } from './sidePackets';
import { companionCap, companionPackets } from './companionPackets';
import { schedulePackets } from './packetTiming';
import { additionalEffects, archivedEffects, type Effect } from './effects';
import { healingExtras } from './healingExtras';
import { healingTalentSpeed, healingAtkBonus, healingForTargets, healingOutput, usesHealingDistance } from './healing';
import type { SkillReference, TargetRule } from './archivedSkills';
import { named, rankLabel, say, type ModelKey, type ModelText } from './strings';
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
  position?: number;
  actors?: number;
  contacts?: number;
  activationIndex?: number;
  healingAtkStacks?: number;
  shuSquad?: number;
  shuEnemy?: boolean;
  includeCaster?: boolean;
  platformLevel?: number;
  companions?: number;
  servantUpgrades?: number;
  copyForm?: number;
  copyAtk?: number;
  copyFrames?: number;
  copyCount?: number;
  copySplits?: boolean;
  copyTheft?: number;
  highInjury?: boolean;
  reedContacts?: number;
  reedCinder?: boolean;
  titiVigor?: boolean;
  titiTarget?: 'moving' | 'stationary' | 'asleep';
  healingAllyMaxHp?: number;
  enemyCurrentHp?: number;
  allyDef?: number;
  casterDeployed?: boolean;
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
  damageCondition?: boolean;
  spCondition?: boolean;
  moduleActive?: boolean;
  moduleTalentActive?: boolean;
  talentStacks?: number;
  talentSecondary?: boolean;
  talentHp?: number;
  nearbyAllies?: number;
  variableMode?: number;
  moduleRoll?: 'hp' | 'atk' | 'speed';
  meleeAhead?: boolean;
  belowVigor?: boolean;
  strikeHp?: number;
  initialHp?: number;
  moveSpeed?: number;
  tileDistance?: number;
  targetSpacing?: number;
  weight?: number;
  sideTile?: boolean;
  freezeImmune?: boolean;
  stunImmune?: boolean;
  noBlock?: boolean;
  extraBlock?: boolean;
  mercenaryCharges?: number;
  externalBurst?: number;
  burstLocation?: number;
  dotStacks?: number;
  gnosisStatus?: 'auto' | 'immune' | 'cold' | 'frozen';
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
  moveSpeed?: number;
  massLevel?: number;
  frozenImmune?: boolean;
  stunImmune?: boolean;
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
// A deployed summon inherits the owner's level, but has its own attack
// keyframes and module stats. The same actor keeps attacking between casts.
export function summonStats(b: Build, token: NonNullable<Profile['skills'][number]['token']>, speed = 0) {
  const phase = token.phases[b.elite];
  // Some modules have no inline tokenStats in the reviewed profile.
  // The module table also contains the SUM-Y drone stat bonuses.
  const gear = moduleData(b);
  const mod = selectedModule(b)?.stages[b.stage - 1]?.tokenStats[token.id] ?? gear?.tokenStats?.[token.id];
  const passive = b.operator === 'lasher' ? gear?.talents[0]?.attack_speed ?? 0 : 0;
  const atk = Math.round(phase.start + (phase.end - phase.start) * (b.level - 1) / Math.max(1, phase.maxLevel - 1));
  const frames = Math.round(3000 * phase.interval / (100 + speed + passive + (mod?.attack_speed ?? 0)));
  return { atk: atk + (mod?.atk ?? 0), interval: Math.max(1, frames) / 30 };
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
  if (b.operator === 'siege2') next.nearbyAllies = Number.isFinite(b.nearbyAllies)
    ? Math.min(8, Math.max(0, Math.floor(b.nearbyAllies!))) : 0;
  if (b.enemyCurrentHp !== undefined) next.enemyCurrentHp = Number.isFinite(b.enemyCurrentHp)
    ? Math.max(1, Math.min(9999999, Math.round(b.enemyCurrentHp))) : undefined;
  normalizeScenarios(next);
  if (next.companions !== undefined) {
    const cap = companionCap(next);
    next.companions = cap && Number.isFinite(next.companions) ? Math.max(0, Math.min(cap, Math.floor(next.companions))) : undefined;
  }
  if (b.operator === 'mlyss') {
    if (next.skill < 2 || !Number.isInteger(next.copyForm) || !next.copyForm || next.copyForm < 0 || next.copyForm > 4)
      next.copyForm = undefined;
    if (!next.copyForm) {
      next.copyAtk = undefined;
      next.copyFrames = undefined;
    } else {
      if (next.copyAtk !== undefined) next.copyAtk = boundedCount(next.copyAtk, 9999);
      if (next.copyFrames !== undefined) next.copyFrames = boundedCount(next.copyFrames, 600);
    }
    if (!next.copyForm || next.copyForm > 2) next.copyTheft = undefined;
    if ((next.copyForm ?? 0) < 3 || next.skill !== 2 || (next.copyCount ?? 1) >= 5) next.copySplits = undefined;
    if ((next.copyForm ?? 0) < 3) next.copyCount = undefined;
    else if (next.copyCount !== undefined) next.copyCount = boundedCount(next.copyCount, 5);
  }
  if (next.variableMode !== undefined) {
    const modes = variableModes(next);
    if (!modes || !Number.isInteger(next.variableMode) || !modes[next.variableMode]) next.variableMode = undefined;
  }
  if (next.activationIndex !== undefined) {
    const options = activationOptions(next);
    next.activationIndex = options && Number.isFinite(next.activationIndex)
      ? Math.max(0, Math.min(options.length - 1, Math.round(next.activationIndex))) : undefined;
  }
  if (next.initialHp !== undefined) next.initialHp = Number.isFinite(next.initialHp)
    ? Math.max(1, Math.min(100, Math.round(next.initialHp))) : undefined;
  if (next.allyDef !== undefined) next.allyDef = Number.isFinite(next.allyDef)
    ? Math.max(0, Math.min(9999, Math.round(next.allyDef))) : 0;
  if (next.targetCount !== undefined) next.targetCount = boundedCount(next.targetCount, limits(next).maximum);
  return next;
}

const reviewedTargets: Record<string, TargetRule | 'rank'> = {
  'blaze2:3': 'area', 'clemnt:3': 'rank',
  'ling:2': 2, 'ling:3': 'area', 'mgllan:2': 'area', 'mgllan:3': 'area', 'otter:2': 'area',
  'chen:2': 'rank', 'logos:3': 'rank', 'caledo:1': 'block', 'caledo:2': 'block',
  'ifrit:1': 'area', 'skadi2:3': 'area', 'hsgma2:3': 'rank',
  'doroth:2': 'area', 'doroth:3': 'area', 'warmy:2': 2, 'qiubai:3': 3,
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
  const branch = b.character.subclass ?? b.character.branch;
  const normal = branch === 'Chain Caster' ? (b.elite === 2 ? 4 : 3)
    : ['Flinger', 'Ambusher', 'Phalanx Caster'].includes(branch) ? 'area'
    : branch === 'Push Stroker' ? 'block' : b.character.normalTargets;
  const reviewed = reviewedTargets[b.operator + ':' + b.skill];
  const boundArea = b.operator === 'indigo' && b.skill === 2 && b.damageCondition;
  const rule = (b.operator === 'orchd2' && b.skill === 3 || b.operator === 'sntlla' && b.skill === 2) ? 'area'
    : b.operator === 'nightm' && b.skill === 2 ? [3,3,3,3,3,3,3,4,4,5][b.rank - 1]
    : b.operator === 'archet' && b.skill === 2 ? rank.hits
    : b.operator === 'oblvns' && b.skill === 2 && b.contacts ? 1
    : b.operator === 'halo' && skill ? (b.skill === 1 || b.elite === 2 ? 4 : 3)
    : b.operator === 'flamtl' && b.skill === 3 && b.moduleTalentActive ? 'block'
    : b.operator === 'takila' && b.skill === 2 && b.activationIndex ? timingFields(b)('chargedTargets')
    : b.operator === 'slbell' && b.skill === 2 && b.elite === 2 ? 2
    : boundArea ? 'area' : !skill || utilityKind(b) ? normal : skill.useArchiveAction
    ? action?.targets ?? (action?.kind === 'attack' || action?.nextAttack ? normal : undefined)
    : reviewed === 'rank' ? rankTargets(rank) : reviewed ?? (b.operator === 'ulpia' && b.skill === 3 ? normal : undefined);
  const custom = skill?.useArchiveAction && !action && usableCustomDamage(b);
  const upgradedTargets = b.operator === 'slbell' && b.skill === 1
    ? moduleData(b)?.talents[1]?.['attack@max_target'] ?? 1 : 1;
  const hit = Math.max(1, upgradedTargets, maxForRule(custom ? 'area' : rule, block));
  // Area hits at activation or expiry can reach more enemies than the
  // intervening strikes. Gnosis requires an explicitly pre-Frozen group.
  const opening = ['ulpia:3', 'amiya3:2', 'texas2:2', 'texas2:3', 'qiubai:2'].includes(b.operator + ':' + b.skill)
    || b.operator === 'gnosis' && b.skill === 3 && b.gnosisStatus === 'frozen' ? areaLimit : 1;
  const ramp = b.operator === 'closur' && b.skill === 3 ? 1 + secondarySkill(b).max_trigger_cnt : 1;
  return { hit, opening, maximum: Math.max(hit, opening, ramp),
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
  if (profile(b).basicAttack === 'None' || b.operator === 'therex') return say('source.noNormalAttack');
  if (['yu', 'cairn', 'cello'].includes(b.operator)) return say('source.talentAura');
  return say('source.normalAttack');
}
/** The conditions a build assumes, in pieces the page joins with ` · `. */
export function buildConditions(b: Build): ModelText[] {
  const labels = scenarioLabels(b);
  if (b.distantHealingTarget && usesHealingDistance(b)) labels.push(say('condition.distantAlly'));
  return [...labels, ...otherConditions(b)];
}
function otherConditions(b: Build): ModelText[] {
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
      return when(b.skill === 3 && (b.healingTargetHasStatus ? 'condition.cleanses' : 'condition.noStatus'));
    case 'susuro':
      return when(b.lowCostHealingTarget && 'condition.cheapAlly', b.healingTargetBelowHalf && b.stage && 'condition.allyBelowHalf');
    case 'hsgma2':
      return when(
        b.tenacity ? 'condition.maxTenacity' : 'condition.minTenacity',
        b.skill === 3 && (b.lastStand ? 'condition.lastStand' : 'condition.outsideLastStand'),
      );
    case 'qiubai':
      return when(
        b.skill !== 1 && `condition.control.${b.control}`,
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
      return branchConditions(b);
  }
}
export type DamageType = 'Physical' | 'Arts' | 'True' | 'Elemental';
function resist(amount: number, resistance: number) {
  return amount * Math.max(0.05, 1 - resistance / 100);
}
// https://prts.wiki/w/赤刃明霄陈 — choose per packet, after penetration,
// before final damage bonuses. The original Arts type wins ties.
export function weaknessType(raw: number, target: Target) {
  return mitigate(raw, 'Physical', target) > mitigate(raw, 'Arts', target) + 1e-9 ? 'Physical' : 'Arts';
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
// Dedicated profiles bypass archive timing. Count the initial magazine
// only. A selected Burn state does not imply a new burst or ammo refund.
// Clementia's S3 ammunition is triggered by bursts, not normal attacks.
function dedicatedMagazine(b: Build, skill: Values, interval: number): ActionTiming | null {
  if (b.skill !== 3 || (b.operator !== 'ela' && b.operator !== 'blaze2')) return null;
  const ammo = skill['attack@trigger_time'];
  if (!ammo) return null;
  const field = timingFields(b);
  const period = frame(interval);
  const cue = field('length') > 0;
  const first = cue ? Math.min(period - 1, Math.round(period * field('release') / field('length'))) : 0;
  return { kind: 'ammo', ammo, count: ammo, first, period, delay: 0, cue, duration: first + (ammo - 1) * period };
}

export function calculate(build: Build, t: Target, priorBursts = 0) {
  const kind = utilityKind(build);
  if (!kind || usableCustomDamage(build)) return calculateSource(build, t, priorBursts);
  const b = normalize(build);
  const result = calculateSource({ ...b, skill: 0 }, t, priorBursts);
  if (!b.skill) return result;
  if (kind === 'personal') personalSnapshot(b, t, result);
  const label = kind === 'personal' ? b.operator : kind;
  result.note.unshift(say(`utility.${label}` as ModelKey));
  return result;
}

function calculateSource(build: Build, t: Target, priorBursts: number) {
  // Charge γ grants DP without changing Saga's attack or applying a
  // damage packet. Keep normal attacks eligible in all comparison views.
  const basicOnly = build.operator === 'saga' && build.skill === 1 && !usableCustomDamage(build);
  const b = normalize(basicOnly ? { ...build, skill: 0 } : build),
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
  const archived = selected?.useArchiveAction ? selected.archive?.actions[b.rank - 1] : undefined;
  const firewhistle = p.id === 'firwhl' && b.skill === 2 && b.contacts;
  const archiveAction = firewhistle && archived ? { ...archived, kind: 'attack' as const, type: 'Physical' as const } : archived;
  const custom = selected?.useArchiveAction && !archiveAction ? usableCustomDamage(b) : undefined;
  const branch = p.subclass ?? p.branch;
  const noAttack = !selected && (p.id === 'therex' || p.basicAttack === 'None');
  // An ammunition cycle needs its own timing. Don't invent a continuous
  // damage rate using the interval between two loaded attacks.
  const loadedHunter = !selected && hunterBasic(p.id);
  const unknownRate = !selected && branch === 'Hunter' && !loadedHunter;
  const available = !noAttack && !unknownRate && (!selected?.useArchiveAction || !!archiveAction || !!custom);
  const extraNotes: ModelText[] = [];
  const original = available && !custom ? selected?.ranks[b.rank - 1] ?? {} : {};
  const targetLimits = limits(b);
  const targetCount = boundedCount(b.targetCount, targetLimits.hit);
  const openingTargets = boundedCount(b.targetCount, targetLimits.opening);
  const skill: Values = archiveAction ? adjustPartial(b, t, laterRank(b, original), extraNotes)
    : !selected && branch === 'Incantation Medic' ? { mixed_healing: 1, heal_damage: 0.5 } : original;
  if (p.id === 'firwhl' && b.skill === 2 && archiveAction) {
    if (firewhistle) skill.atk_scale = 1;
    skill.skip_scope = 1;
    extraNotes.push(say(firewhistle ? 'packet.fireDirect' : 'packet.fireGround'));
  }
  if (skill.amiya_opening) {
    // The burst uses pre-stack ATK. Its victim count controls the buff on subsequent hits.
    skill.opening_damage = mitigate(base * skill.amiya_opening, 'Arts', t) * openingTargets;
    skill.atk *= Math.min(5, openingTargets);
  }
  if (archiveAction && p.id === 'haak' && b.skill === 1) {
    skill.proc_chance = 0.25;
    skill.proc_scale = [1.3, 1.4, 1.5][b.elite];
    extraNotes.push(say('note.packet.cocktail'));
  }
  if (archiveAction && p.id === 'reed2') {
    if (b.skill === 2) skill.hits = boundedCount(b.reedContacts ?? 3, b.rank >= 7 ? 6 : 3);
    if (skill.cinder_dot || (b.reedCinder !== false && b.elite > 0)) {
      skill.final_scale = (b.elite === 2 ? 1.3 : 1.15) + (b.potential >= 3 ? 0.02 : 0);
    }
  }
  if (archiveAction && p.id === 'titi' && b.elite && (b.skill === 1 || b.skill === 3)
      && (b.titiTarget === 'stationary' || b.titiTarget === 'asleep')) {
    skill.atk_scale = 1 + (b.elite === 2 ? 0.15 : 0.1) + (b.potential >= 3 ? 0.01 : 0);
    if (b.titiTarget === 'asleep') skill.sleep_dot = (b.elite === 2 ? 0.3 : 0.18) + (b.potential >= 3 ? 0.02 : 0);
  }
  if (archiveAction && (skill.token_case || p.id === 'vigil')) adjustToken(b, skill);
  if (archiveAction && p.id === 'typhon' && b.elite > 0) {
    skill.def_penetrate = b.elite === 2 ? 0.5 : 0.4;
    extraNotes.push(say('note.packet.typhon'));
  }
  const gear = archiveAction ? moduleData(b) : undefined;
  if (gear) applyModule(b, t, skill, gear, targetCount, extraNotes);
  else if (archiveAction) applyBaseTalent(b, undefined, skill, extraNotes);
  if (archiveAction) {
    applyScenario(b, skill, extraNotes);
    priorContacts(b, skill, extraNotes);
  }
  if (p.id === 'tecno' && b.companions && gear?.talents[0]?.atk)
    skill.atk = (skill.atk ?? 0) + gear.talents[0].atk;
  const upgraded = gear?.talents[0];
  if (p.id === 'haak' && archiveAction && skill.proc_chance)
    skill.proc_chance = aakChance(upgraded?.prob);
  const coverage: 'unmodeled' | 'custom' | 'partial' | 'reviewed' = !available ? 'unmodeled' : custom ? 'custom'
    : !selected || (selected.useArchiveAction && !skill.damage_model) || (b.stage && selectedModule(b)?.statsOnly) ? 'partial' : 'reviewed';
  let buff = ['philae', 'deepcl', 'folivo', 'lasher'].includes(p.id) ? 0 : healingAtkBonus(b, skill, second, mod?.trait ?? {});
  if (p.id === 'closur' && b.elite === 2) {
    const bonus = gear?.talents[1]?.atk ?? .04;
    buff += bonus;
    extraNotes.push(say('talent.closure', { bonus: Math.round(100 * bonus) }));
  }
  if (p.id === 'siege2' && b.elite) {
    const bonus = upgraded?.atk ?? ((b.elite === 2 ? .05 : .03) + (b.potential >= 5 ? .01 : 0));
    const count = b.nearbyAllies ?? 0;
    buff += count * bonus;
    extraNotes.push(say(b.skill === 3 ? 'talent.vows' : 'talent.vina', { count, bonus: Math.round(100 * bonus) }));
  }
  if (['skadi', 'graceb'].includes(p.id)) buff += first.atk ?? 0;
  // A sonic boom requires another operator in range, activating Akkord's talent.
  if (skill.sonic && b.elite > 0) buff += (b.elite === 2 ? 0.15 : 0.08) + (b.potential >= 5 ? 0.02 : 0);
  if (p.id === 'phatom' && b.skill === 2) buff += (skill.times - 1) * skill.atk;
  if (p.id === 'phatom' && b.traitActive) buff += mod?.trait.atk ?? 0;
  if (p.id === 'angel' || p.id === 'threye' || p.id === 'chen') buff += second.atk ?? 0;
  let speed = 100 + potStat('ATTACK_SPEED') + (mod?.stats.attack_speed ?? 0) + (skill.attack_speed ?? 0);
  speed += healingTalentSpeed(b);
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
  if (p.id === 'tomimi' && archiveAction) buff += [0.5, 0.75, 1][b.elite] + (b.potential >= 5 ? 0.2 : 0);
  if (p.id === 'swllow' && b.elite > 0) speed += 6;
  if (p.id === 'rosmon' && b.elite === 2 && b.casterDeployed !== false && !custom) buff += 0.08;
  if (p.id === 'pudd' && b.elite > 0 && !custom) buff += b.elite === 2 ? 0.1 : 0.08;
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
  const actor = archiveAction ? tokenStats(b, skill, base) : undefined;
  const lightningScale = p.id === 'leizi2' && archiveAction && b.elite > 0
    ? skill.lightning ?? ((b.elite === 2 ? 1.07 : 1.04) + (b.potential >= 5 ? 0.04 : 0)) : 1;
  const atk = actor?.atk ?? ((base + burstAtk) * (1 + buff) + (skill.module_flat ?? 0)) * lightningScale * (skill.module_scale ?? 1);
  let interval = archiveAction && p.id === 'lemuen' && b.skill === 2 && b.variableMode === 1
    ? aimSeconds(timingFields(b)) : actor?.interval ?? Math.max(
      1, 30 * (skill.minimum_interval ?? 0),
      Math.round(
        (30 * (phase.interval * (skill.interval_scale ?? (1 + (skill.interval_delta ?? 0))) + (skill.base_attack_time ?? 0)) * 100) / Math.min(600, Math.max(10, speed)) + 1e-9,
      ),
    ) / 30;
  if (skill.roll_outcomes) {
    // Average rates after rounding each realized interval to a frame.
    const ordinary = Math.round(3000 * phase.interval / (speed - skill.attack_speed) + 1e-9) / 30;
    interval = skill.roll_outcomes / (1 / interval + (skill.roll_outcomes - 1) / ordinary);
  }
  // Surtr's first talent is unconditional at E1/E2. P5 raises it by 2 RES.
  const resIgnore = p.id === 'surtr' && b.elite > 0 ? upgraded?.magic_resist_penetrate_fixed ?? ((b.elite === 2 ? 20 : 12) + (b.potential >= 5 ? 2 : 0)) : 0;
  const defIgnore = (p.id === 'excu' || p.id === 'rosmon') && b.elite > 0
    ? upgraded?.def_penetrate_fixed ?? ((b.elite === 2 ? 160 : p.id === 'excu' ? 80 : 90) + (b.potential >= 5 ? 15 : 0)) : 0;
  const attackTarget = resIgnore ? { ...t, res: Math.max(0, t.res - resIgnore) }
    : defIgnore ? { ...t, def: Math.max(0, t.def - defIgnore) } : t;
  const packet = (scale: number, type: DamageType) => mitigate(atk * scale, type, attackTarget);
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
  const flinger = branch === 'Flinger';
  const hits = p.id === 'hsgma2' && b.skill === 3 ? (b.lastStand ? 4 : 2)
    : branch === 'Swordmaster' || flinger ? 2 : 1;
  const components: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
  // Dedicated profiles historically assume melee. Preserve the default
  // while allowing ranged attacks on the same basis as archive profiles.
  const rangedLord = branch === 'Lord' && !selected && (!!p.basicAttack !== !!b.position);
  if (p.basicAttack !== 'None') {
    const scale = p.id === 'skadi' && b.traitActive ? (mod?.trait.atk_scale ?? 1)
      : rangedLord ? 0.8
      : branch === 'Spreadshooter' && !selected && b.position ? 1.5 : 1;
    components[primary] = flinger ? packet(1, primary) + packet(0.5, primary) : hits * packet(scale, primary);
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
  let effectTarget = t;
  let secondaryDamage: number | undefined;
  let uniformHit: { type: DamageType; beforeDefense: number; multiplier: number; def: number; res: number } | undefined;
  let source = available && !archiveAction && !custom ? sourceAction({
    id: p.id,
    slot: b.skill,
    atk,
    interval,
    target: t,
    skill,
    talent: p.id === 'logos' ? secondaryTalent(b, 0) : first,
    second,
    trait: mod?.trait ?? {},
    proc: b.lastStand,
    inRange: b.trapInRange,
    traitActive: b.traitActive,
    penetrationStacks: b.penetrationStacks ?? 0,
    rangedLord,
  }) : null;
  if (source?.volley && targetCount === 1 && atk > 0) {
    uniformHit = { ...source.volley, type: 'Physical', multiplier: source.volley.beforeDefense / atk, res: t.res };
  }
  if (custom) {
    const parts: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    parts[custom.type] = boundedCount(custom.hits, 100) * mitigate(base * Math.min(10000, custom.percent) / 100, custom.type, t);
    const cadence = custom.interval && Number.isFinite(custom.interval) && custom.interval > 0
      ? Math.max(0.1, Math.min(1200, custom.interval)) : null;
    source = { parts, cadence, strikes: boundedCount(custom.hits, 100), injury: 0, name: named(selected!.name), unit: cadence ? 'attack' : 'cast',
      note: [say('note.custom')] };
  }
  if (archiveAction) {
    let type = archiveAction.type ?? (branch === 'Phalanx Caster' || branch === 'Arts Protector' ? 'Arts' : primary);
    // Arts Fighter and Arts Protector skills keep their normal Arts damage.
    if (p.id === 'oblvns' && b.skill === 2 && b.contacts) type = 'Arts';
    if (p.id === 'frncat' || p.id === 'aprot2') type = 'Arts';
    if (p.id === 'reed2') averageCinder(b, skill, interval, upgraded, extraNotes);
    if (p.id === 'chen3' && b.elite) {
      skill.weakness = 1;
      extraNotes.push(say('packet.weakness'));
    }
    const sleepRatio = b.elite === 2 ? 0.30 : 0.18;
    const sleepDamage = skill.sleeping ? skill.sleeping * (skill.module_sleep ?? (sleepRatio + (b.potential >= 3 ? 0.02 : 0))) : undefined;
    const scale = sleepDamage ?? (targetCount === 1 ? skill.single_target_scale : undefined) ?? skill.atk_scale ?? 1;
    const rangeScale = branch === 'Lord' && !archiveAction.melee && !b.position ? 0.8 : branch === 'Hunter' ? skill.module_range ?? 1.2 : 1;
    const damageTarget = { ...attackTarget };
    effectTarget = damageTarget;
    if (p.id === 'bgsnow' && b.skill === 1 && b.actors) skill.def_factor = typewriter(b, skill, t).reduction;
    if (skill.def_delta || skill.def_ignore || skill.def_penetrate || skill.def_factor) {
      damageTarget.def = Math.max(0, (t.def + (skill.def_delta ?? 0)) * (1 + (skill.def_factor ?? 0)) * (1 - (skill.def_penetrate ?? 0))
        - (skill.def_ignore ?? 0) - defIgnore);
    }
    if (p.id === 'ifrit')
      damageTarget.res = Math.max(0, t.res - (skill.res_down ?? 0)) * (1 + (first.magic_resistance ?? 0));
    if (skill.res_ignore || skill.res_factor)
      damageTarget.res = Math.max(0, t.res * (1 + (skill.res_factor ?? 0)) - (skill.res_ignore ?? 0) - resIgnore);
    if (skill.lock_step) {
      // Logos stacks after each tick. A held lock has scales 0..cap−1,
      // then cap until expiry. The flat vulnerability is applied per tick.
      const ticks = Math.max(1, Math.floor(skill.duration / skill.period));
      const rising = Math.min(ticks, skill.lock_cap);
      const stacks = rising * (rising - 1) / 2 + (ticks - rising) * skill.lock_cap;
      skill.flat = atk * (scale + skill.lock_step * stacks / ticks) + (second.atk_addition ?? 0);
    }
    if (p.id === 'logos' && (b.skill === 1 || skill.lock_step)) {
      if (b.skill === 1) {
        skill.flat = atk * scale + (second.atk_addition ?? 0);
        skill.skip_scope = 1;
      }
      damageTarget.res = Math.max(0, damageTarget.res + (second.magic_resistance ?? 0));
    }
    const parts: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    const baseShocks = skill.aftershock ? 1 + (skill.extra_shocks ?? 0)
      : flinger && archiveAction.kind === 'attack' ? 1 : 0;
    const shocks = baseShocks ? baseShocks + (skill.module_shock ?? 0) : 0;
    const repeats = skill.split_hits ? (targetCount === 1 ? skill.split_hits : 1) : skill.hits ??
      (archiveAction.kind === 'attack' && !skill.atk_scale && !flinger ? hits : 1);
    const bombs = skill.bombs ? Math.min(skill.bombs, targetCount) : 1;
    if (archiveAction.kind !== 'attack' || p.basicAttack !== 'None' || ['Liberator', 'Phalanx Caster'].includes(branch) || actor) {
      const multiplier = scale * rangeScale * secondaryScale(b, interval);
      if (skill.defense_buff && archivedPhase && p.buildStats) {
        sourceAtk = (getBaseStats(archivedPhase, b.level).def + getTrustBonus(p.buildStats, trust).def +
          potStat('DEF') + (mod?.stats.def ?? 0)) * (1 + skill.defense_buff);
      }
      const beforeDefense = skill.flat ?? sourceAtk * multiplier;
      if (skill.weakness) type = weaknessType(beforeDefense, damageTarget);
      const roll = (raw: number, target: Target) => Math.max(raw * (skill.floor_scale ?? 0), mitigate(raw, type, target));
      const hit = roll(beforeDefense, damageTarget);
      if (targetCount === 1 && !skill.weakness && !skill.followup_hits && !shocks && !skill.proc_chance && !skill.extra_arts && !skill.flat_dot && !skill.true_dot && !skill.arts_dot
          && !skill.flat && !skill.tone2 && !skill.atk_step && !skill.success && !skill.floor_scale
          && !skill.limited_arts && !skill.sleep_dot && !skill.final_scale && !skill.defense_buff && !skill.drones && !skill.overload && !skill.overload_arts && (type === 'Arts' || type === 'Physical')) {
        uniformHit = { type, multiplier, beforeDefense, def: damageTarget.def, res: damageTarget.res };
      }
      parts[type] = repeats * hit;
      if (skill.sword_begin) {
        // Only normal attacks can proc the extra Arts hit during the field.
        parts.Arts += components.Arts;
        if (b.control === 'both') parts.Physical *= first.value ?? 1;
        if (parts.Arts) uniformHit = undefined;
      }
      if (skill.atk_step) {
        parts[type] = Array.from({ length: repeats }, (_, n) =>
          roll((atk + base * skill.atk_step * n) * multiplier, damageTarget)).reduce((a, b) => a + b, 0);
      }
      if (skill.tone2) {
        for (let i = 2; i <= 8; i++) parts[type] += roll(atk * skill['tone' + i] * rangeScale, damageTarget);
      }
      if (skill.overload) {
        // The Overload bonus replaces Horn's base skill bonus halfway through.
        // Her Defender aura is present during both halves. Average after DEF.
        const later = atk + base * (skill.overload - original.atk);
        parts[type] = (hit + roll(later * multiplier, damageTarget)) / 2;
      }
      if (skill.overload_arts) parts.Arts += mitigate(atk * skill.overload_arts, 'Arts', damageTarget) / 2;
      if (skill.success) parts[type] *= skill.success;
      if (skill.drones && p.id !== 'malist') {
        if (p.id === 'gdglow' && b.elite && !b.variableMode) {
          const count = actionTiming(b, interval)?.count ?? 0;
          const average = droneAverage(b, count);
          skill.module_drone = average.scale;
          extraNotes.push(count ? say('scenario.average', { count: Number((skill.drones * average.explosions).toFixed(2)) }) : say('scenario.long'));
          skill.skip_scope = 1;
        }
        if (skill.drones_only) parts[type] = 0;
        parts.Arts += skill.drones * mitigate(atk * (skill.module_drone ?? 1.1), 'Arts', damageTarget);
        if (skill.aura) parts.Arts += mitigate(atk * skill.aura, 'Arts', damageTarget) * interval;
      }
      // A critical hit and a normal hit encounter DEF and the minimum floor
      // individually, before weighting the two outcomes.
      const procDef = gear?.code === 'SWO-Y'
        ? Math.max(0, t.def * (1 - (skill.proc_penetrate ?? 0)) - (skill.def_ignore ?? 0))
        : damageTarget.def * (1 - (skill.proc_penetrate ?? 0));
      const modified = skill.proc_penetrate ? { ...damageTarget, def: procDef } : damageTarget;
      if (skill.proc_chance) {
        const chance = skill.proc_chance / (skill.proc_choices ?? 1);
        const proc = roll(beforeDefense * (skill.proc_scale ?? 1), modified);
        parts[type] = parts[type] * (1 - chance) + proc * (skill.proc_hits ?? repeats) * chance;
        if (p.id === 'irene' && b.skill === 1 && skill.airborne_hits)
          parts[type] += (1 - chance) * (proc - hit);
        // Spuria's equally likely outcomes are a second ordinary shot,
        // a penetrating shot (already weighted above), or an ordinary stun.
        if (p.id === 'spuria') {
          const gain = (skill.module_proc_damage ?? 1) - 1;
          parts[type] += chance * (hit + gain * (3 * hit + proc));
        }
        // Degenbrecher S1 can Frighten on hit one and roll an ordinary
        // second hit. That second hit still ignores DEF in this outcome.
        if (p.id === 'blkkgt' && b.skill === 1 && skill.proc_penetrate)
          parts[type] += chance * (1 - chance) * (roll(beforeDefense, modified) - hit);
      }
      if (p.id === 'shwaz' && b.elite) {
        parts.Physical = schwarzHit(b, skill, interval, damageTarget.def, beforeDefense, upgraded,
          (raw, def) => roll(raw, { ...damageTarget, def }), extraNotes);
        uniformHit = undefined;
      }
      if (p.id === 'heyak' && b.skill === 2) {
        // skill_table attack@prob. The nine projectiles have no sub-hit
        // timestamps in the SD manifest, so don't assume aerial uptime.
        const chance = [.08, .08, .08, .10, .10, .10, .12, .13, .14, .15][b.rank - 1];
        extraNotes.push(say('note.levitateRoll', { chance: Math.round(100 * chance),
          any: Math.round(1000 * (1 - (1 - chance) ** repeats)) / 10 }));
      }
      if (p.id === 'aprot2' && b.elite === 2 && !skill.res_factor) {
        const z = gear?.talents[1];
        const chance = z?.prob ?? (b.potential >= 5 ? .25 : .2);
        const coverage = uptime(b, interval, z?.duration ?? 3, chance);
        const reduced = roll(beforeDefense, { ...damageTarget, res: damageTarget.res * (1 + (z?.magic_resistance ?? -.25)) });
        parts.Arts = repeats * ((1 - coverage) * hit + coverage * reduced);
        uniformHit = undefined;
        extraNotes.push(say('average.shalem', { chance: Math.round(100 * chance), coverage: Math.round(coverage * 1000) / 10 }));
      }
      if (p.id === 'logos')
        lexicalEvolution(parts, atk, secondaryTalent(b, 0), second, damageTarget, extraNotes);
      if (p.id === 'malist' && skill.drones) {
        // Minimalist’s precision bonus affects the caster's hit only.
        parts.Arts += repeats * mitigate(atk * scale * (skill.module_drone ?? 1.1), 'Arts', damageTarget);
      }
      if (shocks) parts[type] += shocks * mitigate(atk * rangeScale * (skill.aftershock ?? scale * 0.5), type, damageTarget);
      if (p.id === 'wisdel' && b.elite >= 1) {
        const talent = upgraded?.['attack@main_atk_scale'] ?? (b.elite === 2 ? 1.15 : 1);
        const chance = b.skill === 3 ? 1 : 1 - (1 - (upgraded?.['attack@prob'] ?? 0.15)) ** shocks;
        const blast = upgraded?.['attack@bomb_atk_scale'] ?? ((b.elite === 2 ? 1.5 : 1.2) + (b.potential >= 5 ? 0.1 : 0));
        const explosion = chance * mitigate(atk * blast, 'Physical', damageTarget);
        // Area victims receive the normal shell and shock. The talent's
        // increased multiplier is specific to the primary target.
        secondaryDamage = parts.Physical + explosion;
        const shock = b.skill === 1 ? skill.aftershock : scale * 0.5;
        parts.Physical = roll(beforeDefense * talent, damageTarget) +
          shocks * roll(atk * shock * talent, damageTarget) + explosion;
        if (b.skill === 2 && targetCount === 1) {
          const late = atk * timingFields(b)('overloadScale') * talent;
          skill.overload_volley = 4 * (roll(late, damageTarget) + shocks * roll(late / 2, damageTarget) + explosion);
        }
        extraNotes.push(say(chance === 1 ? 'note.packet.wisdelFull' : 'note.packet.wisdel'));
      }
      if (skill.displacement) {
        parts.True += skill.displacement;
        uniformHit = undefined;
      }
      if (skill.extra_arts) parts.Arts += mitigate(skill.extra_arts, 'Arts', damageTarget);
      const beforeDot = parts.Arts + parts.True;
      if (skill.true_dot) parts.True += skill.true_dot * interval;
      if (skill.arts_dot) parts.Arts += mitigate(atk * skill.arts_dot, 'Arts', damageTarget) * interval;
      if (skill.flat_dot) parts.Arts += mitigate(skill.flat_dot, 'Arts', damageTarget) * interval;
      skill.dot_per_second = (parts.Arts + parts.True - beforeDot) / interval;
      // https://prts.wiki/w/空弦 — five hits on the first victim,
      // then 4, 3, 2, 1. Keep the primary amount independent of the group.
      if (p.id === 'archet' && b.skill === 2 && targetCount > 1)
        secondaryDamage = hit * (skill.hits - targetCount / 2);
      if (skill.secondary_scale) secondaryDamage = mitigate(atk * skill.secondary_scale, type, skill.ordinary_secondary ? t : damageTarget);
      if (p.id === 'bluep' && b.skill === 2) secondaryDamage = hit + parts.Arts;
      if (skill.followup_hits) {
        const followup = skill.followup_true ? 'True' : skill.followup_arts ? 'Arts' : archiveAction.followupType ?? type;
        const target = skill.followup_original ? t : skill.followup_frozen ? { ...damageTarget, res: Math.max(0, damageTarget.res - 15) } : damageTarget;
        const raw = atk * skill.followup_scale * (p.id === 'oblvns' ? rangeScale : 1);
        const ordinary = mitigate(raw, followup, target);
        const prob = followup === type ? skill.proc_chance ?? 0 : 0;
        const proc = mitigate(raw * (skill.proc_scale ?? 1), followup, modified);
        const guaranteed = skill.airborne_hits ?? 0;
        parts[followup] += guaranteed * proc + (skill.followup_hits - guaranteed) * (ordinary * (1 - prob) + proc * prob);
        if (p.id === 'amoris' && b.damageCondition === undefined)
          parts.Physical = nyamuVolley(b, interval, secondaryTalent(b, 0), hit, ordinary, extraNotes);
      }
      if (skill.cinder_dot || skill.sleep_dot) {
        // The chart samples one attack interval. Keep the actual hit and
        // per-second burn separate for the detailed breakdown and trait heals.
        skill.direct_hit = parts[type] * (skill.final_scale ?? 1);
        const burn = mitigate(atk * (skill.cinder_dot ?? skill.sleep_dot), 'Arts', damageTarget);
        skill.damage_per_second = burn * (skill.final_scale ?? 1);
        parts.Arts += burn * interval;
      }
      parts[type] *= bombs;
      if (skill.final_scale) parts[type] *= skill.final_scale;
      if (archiveAction.splashScale) {
        secondaryDamage = repeats * mitigate(atk * scale * rangeScale * archiveAction.splashScale, type, skill.ordinary_secondary ? t : damageTarget);
      }
      if (p.id === 'leizi2' && b.skill > 1) {
        // https://prts.wiki/w/司霆惊蛰 — the tile counter advances every
        // 31 frames, rolls over at 15 and resets to a random 3..7.
        const perSecond = (3 / 31) * mitigate(atk * [0.5, 0.8, 1][b.elite], 'Arts', damageTarget);
        parts.Arts += perSecond * interval;
        skill.dot_per_second += perSecond;
        uniformHit = undefined;
        extraNotes.push(say('average.lightning', { amount: Number(perSecond.toFixed(2)) }));
      }
      if (skill.module_bonus_hit) {
        const bonusTarget = { ...damageTarget, def: Math.max(0, damageTarget.def - skill.module_bonus_ignore) };
        parts[type] += skill.module_bonus_hit * roll(beforeDefense, bonusTarget);
        uniformHit = undefined;
      }
      if (skill.module_physical) {
        parts.Physical += mitigate(atk * skill.module_physical, 'Physical', damageTarget);
        uniformHit = undefined;
      }
      if (skill.module_isolated) parts.Arts += mitigate(atk * skill.module_isolated, 'Arts', damageTarget);
      if (skill.module_necrosis) parts.Elemental += mitigate(atk * skill.module_necrosis, 'Elemental', t);
      if (skill.module_venom) {
        const venom = mitigate(skill.module_venom, 'Elemental', t);
        parts.Elemental += venom * interval;
        skill.dot_per_second = (skill.dot_per_second ?? 0) + venom;
      }
      if (t.burst === 'Burn') {
        if (skill.module_element) parts.Elemental += repeats * mitigate(atk * skill.module_element, 'Elemental', t);
        if (gear?.code === 'BLA-D' && gear.extra.element_atk_scale && b.skill !== 3)
          parts.Elemental += mitigate(atk * gear.extra.element_atk_scale, 'Elemental', t);
      }
      if (parts.Elemental || skill.module_isolated) uniformHit = undefined;
      if (p.id === 'bgsnow' && b.skill === 1 && b.actors) {
        parts.Physical += writerVolley(b, skill, t, interval);
        uniformHit = undefined;
      }
      if (skill.module_hit) {
        parts.Arts += mitigate(atk * skill.module_hit, 'Arts', damageTarget);
        uniformHit = undefined;
      }
      if (skill.module_damage || skill.module_arts) {
        // Damage bonuses apply after DEF, including to separate proc outcomes.
        const final = skill.module_damage ?? 1;
        parts.Physical *= final;
        parts.Arts *= final * (skill.module_arts ?? 1);
        if (secondaryDamage != null) secondaryDamage *= final;
        if (skill.direct_hit) skill.direct_hit *= final;
        if (skill.damage_per_second) skill.damage_per_second *= final;
        uniformHit = undefined;
      }
    }
    source = {
      parts,
      cadence: p.id === 'catap2' && b.skill === 1 ? null : skill.bound_tick ? skill.bound_tick : archiveAction.kind === 'cast' || archiveAction.kind === 'trigger' ? null
        : archiveAction.kind === 'tick' ? skill.period : interval,
      strikes: ((skill.drones_only ? 0 : repeats) + (skill.drones ?? 0) * (p.id === 'malist' ? repeats : 1) + (skill.module_hit || skill.module_physical || skill.module_isolated ? 1 : 0) + shocks + (p.id === 'wisdel' && b.skill === 3 ? 1 : 0) + (skill.extra_arts ? 1 : 0) + (skill.tone2 ? 7 : 0) + (skill.followup_hits ?? 0)) * bombs,
      unit: p.id === 'catap2' && b.skill === 1 ? 'trigger' : skill.bound_tick ? 'tick' : archiveAction.kind,
      name: named(selected!.name),
      injury: skill.module_injury && t.burst === 'None'
        ? resist((parts.Arts + parts.Physical) * skill.module_injury, t.injuryRes)
        : secondaryInjury(b, t, parts, atk) * (skill.module_injury_bonus ?? 1),
      note: ([
        archiveAction.splashScale && 'note.archive.splash',
        archiveAction.cluster && 'note.archive.cluster',
        !skill.revised_notes && p.id === 'mlynar' && 'note.archive.mlynr',
        p.id === 'leizi2' && b.skill === 1 && 'note.packet.thunderOne',
        p.id === 'bgsnow' && b.skill === 1 && (b.actors ? 'packet.steady' : 'note.archive.probability'),
        p.id === 'toddi' && b.skill === 1 && 'note.archive.marked',
        p.id === 'shu' && b.skill === 3 && 'note.archive.shu',
        !skill.revised_notes && p.id === 'franka' && b.skill === 2 && 'note.archive.franka',
        !skill.revised_notes && p.id === 'shwaz' && 'note.archive.schwarz',
        p.id === 'fartth' && b.skill === 3 && !b.position && 'note.archive.fartooth',
        p.id === 'dusk' && b.skill === 2 && 'note.archive.saga',
        p.id === 'weedy' && b.skill === 3 && !b.contacts && !b.actors && 'note.archive.weedy',
        p.id === 'oxi' && b.skill === 2 && 'note.archive.talulah',
        p.id === 'yu' && b.skill === 3 && 'note.archive.yu',
        p.id === 'tippi' && b.skill === 2 && 'note.archive.tippi',
        p.id === 'wscoot' && (skill.followup_hits ? 'note.archive.windExtra' : 'note.archive.windBase'),
        !skill.revised_notes && p.id === 'takila' && b.skill !== 2 && 'note.archive.liberator',
        p.id === 'absin' && b.skill === 2 && 'note.archive.absinthe',
        p.id === 'ifrit' && b.skill === 3 && 'note.archive.ifrit',
        !skill.revised_notes && p.id === 'gnosis' && b.skill === 3 && 'note.archive.gnosis',
        p.id === 'saga' && b.skill === 3 && 'note.archive.saga',
        p.id === 'ctrail' && b.skill === 2 && 'note.archive.flying',
        p.id === 'halo2' && b.skill === 2 && 'note.archive.links',
        p.id === 'surfer' && b.skill === 2 && 'note.archive.steal',
        p.id === 'archet' && b.skill === 2 && 'note.archive.ricochet',
        p.id === 'aglina' && b.skill === 3 && 'note.archive.noAttack',
        p.id === 'amgoat' && b.skill === 1 && !b.contacts && 'note.archive.later',
        p.id === 'clemnt' && b.skill === 1 && 'note.archive.corrosion',
        ['cuttle', 'prove', 'ju', 'ebnhlz', 'lessng'].includes(p.id) && 'note.archive.eligible',
        branch === 'Mech-Accord Caster' && skill.drones == null && 'note.archive.drone',
        branch === 'Loopshooter' && 'note.archive.loop',
        flinger && archiveAction.kind === 'attack' && !skill.module_shock && !skill.aftershock && p.id !== 'wisdel' && 'note.archive.flinger',
        p.id === 'amiya' && b.skill === 2 && 'note.archive.amiya',
        !skill.revised_notes && branch === 'Lord' && !archiveAction.melee && !b.position && 'note.archive.lord',
        !skill.revised_notes && branch === 'Spreadshooter' && !b.position && !(gear?.code === 'RPR-X' && b.moduleActive) && !(p.id === 'chen2' && b.skill !== 2) && p.id !== 'excu' && 'note.archive.spreadshooter',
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
    const { atk: tokenAtk, interval: tokenInterval } = summonStats(b, token, skill.attack_speed);
    const parts = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
    const usesOwner = (p.id === 'otter' && b.skill === 2) || (p.id === 'ling' && b.skill === 3);
    const type =
      usesOwner || p.id === 'ling' || (p.id === 'mgllan' && b.skill === 2) || p.id === 'lasher'
        ? 'Arts'
        : 'Physical';
    const oneUse = (p.id === 'otter' && b.skill === 2) || (p.id === 'ling' && b.skill === 2);
    const actorAtk = usesOwner ? atk : tokenAtk * (1 + (skill.atk ?? 0));
    sourceAtk = actorAtk;
    const count = 1 + (b.actors ?? 0);
    parts[type] = count * mitigate(actorAtk * (skill.atk_scale ?? 1), type, t);
    source = {
      parts,
      name: say(oneUse ? 'source.tokenActivation' : usesOwner ? 'source.tokenAura' : 'source.tokenAttack', { name: token.name }),
      injury: 0,
      cadence: oneUse ? null : usesOwner ? skill.interval : tokenInterval,
      strikes: count,
      unit: oneUse ? (p.id === 'otter' ? 'detonation' : 'activation') : usesOwner ? 'tick' : 'attack',
      note: [count > 1 ? say('scenario.join', { count }) : say('note.token.one'), say(usesOwner ? 'note.token.owner' : 'note.token.own'), say('note.token.active')],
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
  const ownerSpeed = 100 + potStat('ATTACK_SPEED') + (mod?.stats.attack_speed ?? 0) + (skill.owner_speed ?? 0);
  const ownerInterval = actor ? Math.round(phase.interval * 3000 / ownerSpeed) / 30 : interval;
  if (skill.dodge_bonus) skill.opening_damage = mitigate(base * skill.dodge_bonus, 'Arts', effectTarget);
  if (p.id === 'reed2' && b.skill === 2 && skill.hits)
    skill.ordinary_damage = mitigate(atk, 'Arts', t) * (skill.ordinary_scale ?? skill.final_scale ?? 1) * (skill.module_damage ?? 1);
  const healing = available && !custom ? healingOutput(b, actor ? base : atk, ownerInterval, skill, first, second, gear?.trait ?? mod?.trait ?? {},
    Object.values(components).reduce((sum, value) => sum + value, 0), targetCount, t.res) : null;
  // Aak fires before either stimpack takes effect. His own ATK, enemy DEF
  // and the ally's subsequent DEF buff cannot modify these fixed hits.
  const allyDef = b.allyDef ?? 0;
  const allyHit = skill.ally_hit ? mitigate(skill.ally_hit, 'Physical', { ...t, def: allyDef }) : 0;
  const friendlyFire = allyHit ? {
    rawPerHit: skill.ally_hit, hits: skill.ally_hits, def: allyDef, perHit: allyHit, damage: allyHit * skill.ally_hits,
  } : null;
  const healingOnly = !skill.mixed_healing && !!(skill.healing || healing?.direct || healing?.cast || healing?.regeneration);
  if (!available || healingOnly || skill.ally_only) {
    components.Physical = 0;
    components.Arts = 0;
    components.True = 0;
    components.Elemental = 0;
  }
  let cadence = !available || healingOnly || skill.ally_only ? null : source ? source.cadence : interval;
  if (loadedHunter) {
    const beforeDefense = hunterOpeningAttack(b, atk);
    components.Physical = mitigate(beforeDefense, 'Physical', t);
    uniformHit = { type: 'Physical', beforeDefense, multiplier: 1, def: t.def, res: t.res };
    cadence = null;
  }
  if (archiveAction && p.id === 'ray' && b.skill === 2) {
    const { extra, reload } = hunterCycle(b);
    cadence = interval + reload / (30 * (1 + extra));
    skill.skip_scope = 1;
    extraNotes.push(say('scenario.rayLong', { rounds: 1 + extra, reload: reload / 30 }));
  }
  const ordinaryDamage = Object.values(components).reduce((sum, amount) => sum + amount, 0);
  const extraArts = !healingOnly && skill.limited_arts ? packet(skill.limited_arts, 'Arts') : 0;
  const doubleChain = p.id === 'halo' && !!archiveAction && targetCount >= 2;
  const bounceFalloff = p.id === 'leizi' && b.skill === 2 ? 1 : skill.module_chain ?? 0.85;
  // The chain stores a cap on landed hits. With exactly two enemies
  // in 1.7 tiles it returns to the first after visiting the second.
  const returnJump = p.id === 'halo2' && b.skill === 1 && targetCount === 2 && !!archiveAction;
  const primaryDamage = returnJump ? ordinaryDamage * 2 : doubleChain ? ordinaryDamage * (1 + bounceFalloff) : ordinaryDamage + extraArts;
  const chain = branch === 'Chain Caster' && !doubleChain && !custom;
  const secondary = doubleChain
    ? primaryDamage + 2 * ordinaryDamage * Array.from({ length: targetCount - 2 }, (_, i) => bounceFalloff ** (i + 2)).reduce((a, b) => a + b, 0)
    : chain
    ? Array.from({ length: targetCount - 1 }, (_, i) => primaryDamage * bounceFalloff ** (i + 1)).reduce((a, b) => a + b, 0)
    : (secondaryDamage ?? ordinaryDamage) * (targetCount - 1)
      + extraArts * (Math.min(targetCount, skill.limited_count ?? 1) - 1);
  const damage = primaryDamage + secondary;
  const totalScale = (doubleChain || returnJump) && ordinaryDamage > 0 ? damage / ordinaryDamage : primaryDamage > 0 ? damage / primaryDamage : 1;
  if (extraArts) {
    components.Physical *= targetCount;
    components.Arts = components.Arts * targetCount + extraArts * Math.min(targetCount, skill.limited_count ?? 1);
  } else if (p.id === 'bluep' && b.skill === 2 && skill.flat_dot) {
    components.Arts *= targetCount;
    components.Physical = damage - components.Arts;
  } else {
    for (const type of Object.keys(components) as DamageType[]) components[type] *= totalScale;
  }
  const effects: Effect[] = !available || custom ? [] : archiveAction
    ? archivedEffects(b, base, atk, skill, first, second, mod?.trait ?? {}, t, effectTarget)
    : additionalEffects(p.id, b.skill, atk, skill, first, mod?.trait ?? {}, t);
  if (skill.dodge_bonus) {
    const description = say('scenario.dodgeTotal', {
      damage: Number(skill.opening_damage.toFixed(2)), hp: Number((skill.opening_damage * skill.heal_damage).toFixed(2)),
    });
    effects.push({ label: say('scenario.dodgeBonus'), type: 'Arts', amount: skill.opening_damage,
      activation: { first: 0 }, condition: description });
  }
  if (gear?.code === 'CCR-D' || gear?.code === 'TAC-D')
    effects.push(...additionalEffects(p.id, b.skill, atk, skill, first, mod?.trait ?? {}, t));
  if (gear?.code === 'HOK-X') effects.push({
    label: say('module.pull'), type: 'Arts', amount: mitigate(gear.trait.value, 'Arts', t),
    condition: say('module.distance'),
  });
  if (gear?.code === 'PHY-X' && p.id === 'kalts' && gear.token.value) effects.push({
    label: say('module.mon3tr'), type: 'True', amount: gear.token.value,
    condition: say(gear.token.hp_ratio ? 'module.half' : 'module.retreat'),
  });
  if (gear?.code === 'AST-X' && skill.module_hit) effects.push({
    label: say('module.arts'), type: 'Arts', amount: mitigate(atk * skill.module_hit, 'Arts', t),
    condition: say('module.counter'),
  });
  if (p.id === 'reed2' && b.skill === 2 && skill.hits) effects.push({
    label: say('effect.reedAttack'), type: 'Arts', amount: skill.ordinary_damage,
    ...(healing?.concurrent && { activation: { first: healing.concurrent.first, period: healing.concurrent.period, count: healing.concurrent.count } }),
    condition: say(healing?.concurrent ? 'recovery.reedCount' : 'effect.when.reedAttack',
      { seconds: Number(interval.toFixed(2)), count: healing?.concurrent?.count ?? 0 }),
  });
  if (skill.shield_contact) effects.push({
    label: say('effect.shield'), type: 'Arts', amount: mitigate(atk * skill.shield_contact, 'Arts', t),
    condition: say('effect.when.shield'),
  });
  if (skill.amiya_opening) effects.push({
    activation: { first: 0 },
    label: say('effect.opening'), type: 'Arts', amount: skill.opening_damage,
    condition: say('effect.when.amiya', { count: openingTargets }),
  });
  if (skill.damage_per_second) effects.push({
    label: say('effect.direct'), type: 'Arts', amount: skill.direct_hit, condition: say('effect.when.direct'),
  }, {
    label: say(skill.sleep_dot ? 'effect.sleep' : 'effect.cinder'), type: 'Arts',
    amount: skill.damage_per_second, condition: say('effect.when.dot'),
  });
  if (skill.cinder_blast) effects.push({
    label: say('effect.cinderBlast'), type: 'Arts', amount: mitigate(atk * skill.cinder_blast, 'Arts', t) * skill.final_scale * (skill.module_damage ?? 1),
    condition: say('effect.when.cinderBlast'),
  });
  if (skill.wake) effects.push({
    label: say('effect.wake'), type: 'Arts', amount: mitigate(atk * skill.wake, 'Arts', t),
    condition: say('effect.when.wake'),
  });
  if (skill.frozen_finisher) effects.push({
    activation: { first: 0, phase: 'end', targets: Math.max(targetCount, openingTargets) },
    label: say('effect.frozen'), type: 'Arts', amount: mitigate(atk * skill.frozen_finisher, 'Arts', { ...t, res: Math.max(0, t.res - 15) }), condition: say('effect.when.frozen'),
  });
  if (skill.opening) effects.push({
    activation: { first: 0, targets: openingTargets },
    label: say('effect.opening'), type: 'Arts', amount: (skill.opening_hits ?? 1) * mitigate(atk * skill.opening, 'Arts', t),
    condition: say(b.skill === 3 ? 'effect.when.rain' : 'effect.when.opening'),
  });
  if (skill.finisher) effects.push({
    activation: { first: 0, phase: 'end', targets: targetCount },
    label: say('effect.frozen'), type: 'Arts', amount: packet(skill.finisher, 'Arts'),
    condition: say('effect.when.finisher'),
  });
  const basicNote = loadedHunter ? 'note.packet.hunter' : branch === 'Mech-Accord Caster' ? 'note.archive.drone' : flinger ? 'note.archive.flinger'
    : branch === 'Loopshooter' ? 'note.archive.loop' : rangedLord ? 'note.archive.lord'
    : 'note.archive.baseline';
  const hunter = p.id === 'coldst' || p.id === 'ray' && b.skill === 3;
  const timing = archiveAction ? actionTiming(b, hunter ? interval : cadence, healing, source?.unit === 'tick', speed, interval)
    : dedicatedMagazine(b, skill, interval);
  if (timing) contactWindow(b, timing, skill, atk, interval, t, effectTarget, targetCount, effects, extraNotes);
  if (timing && hunter) {
    skill.skip_scope = 1;
    hunterDamage(b, timing, base, atk, skill, effectTarget, extraNotes);
  }
  // Goldenglow only unlocks self-destruction at E1. Her E0 S1 uses
  // ordinary drone contacts in both the activation total and Timeline.
  if (timing && (p.id !== 'gdglow' || !b.elite) && skill.drones != null) {
    skill.skip_scope = 1;
    droneWindow(b, timing, base, atk, damage, skill, effectTarget, extraNotes);
    if (!timing.count && !b.contacts && skill.drones) extraNotes.push(say('scenario.full'));
  }
  if (timing && ['delphn', 'hamoni', 'indigo'].includes(p.id))
    timing.mainBasis = say(skill.bound_tick ? 'basis.tick' : 'scenario.ordinaryVolley');
  if (timing && b.contacts && ['delphn', 'hamoni', 'indigo'].includes(p.id) && !skill.bound_tick) {
    skill.skip_scope = 1;
    const amount = (damage - (skill.damage_per_second ?? skill.dot_per_second ?? 0) * interval) * b.contacts;
    const condition = say('scenario.mystic', { count: b.contacts, extra: Number(amount.toFixed(2)) });
    effects.push({ label: say('scenario.charges'), type: 'Arts', amount, activation: { first: timing.first }, condition });
    extraNotes.push(condition);
  }
  if (timing && !custom && available) sidePackets(b, skill, t, atk, targetCount, timing, effects, extraNotes);
  if (timing && !custom && available)
    schedulePackets(b, timing, base, atk, speed, interval, skill, effects, effectTarget, targetCount, extraNotes);
  if (timing && !custom && available)
    companionPackets(b, skill, t, base, atk, ownerInterval, timing, effects, extraNotes);
  if (timing?.overloadCount != null) timing.overloadDamage = skill.overload_volley;
  const healingTiming = archiveAction && healing ? actionTiming(b, null, healing) : null;
  const recoveryEffects = available && !custom && b.skill
    ? healingExtras(b, skill, actor ? base : atk, base, healing, effects, speed) : [];
  if (healing) healing.note.push(...recoveryEffects.map(e => e.note));
  const notes = healingOnly && healing ? healing.note : source?.note ?? (available && !selected ? [say(basicNote)] : []);
  if (!custom && available) {
    if (b.position || b.actors || b.contacts) notes.push(...scenarioLabels(b));
    const variable = archiveAction && variableModes(b)?.[b.variableMode ?? 0];
    if (variable) notes.push(say('timing.selected', { mode: say(`timing.${variable}`) }));
    if (archiveAction?.scope && !skill.skip_scope && !(p.id === 'catap2' && b.skill === 1)) notes.push(say(p.id === 'aglna2' && b.skill === 3 ? 'note.archive.fourth' : archiveAction.scope));
    notes.push(...extraNotes);
    if (skill.mixed_healing && healing) notes.push(...healing.note);
    if (!healing) notes.push(...recoveryEffects.map(e => e.note));
    if (p.id === 'rosmon' && b.elite === 2) notes.push(say(b.casterDeployed !== false ? 'note.packet.caster' : 'note.packet.noCaster'));
    if (resIgnore) notes.push(say('note.archive.surtr', { resIgnore }));
    if (defIgnore) notes.push(say('note.archive.defIgnore', { defIgnore }));
    if (!skill.revised_notes && p.id === 'swllow' && b.elite === 2) notes.push(say('note.archive.greyThroat'));
    if (returnJump) notes.push(say('companion.jump'));
    if (doubleChain) notes.push(say('scenario.doubleChain', { loss: Math.round(100 * (1 - bounceFalloff)) }));
    if (chain && targetCount > 1) notes.push(say('note.archive.bounces', { falloff: Math.round(100 * (1 - bounceFalloff)) }));
  }
  if (timing?.count && p.id === 'closur' && b.skill === 3) {
    const { attack_trigger_cnt, max_trigger_cnt } = secondarySkill(b);
    notes.push(say('timing.closure', { attacks: attack_trigger_cnt, cap: max_trigger_cnt + 1 }));
  }
  if (timing && healingTiming && p.id === 'kalts' && skill.token_case) {
    notes.push(say('timing.kalts', { attacks: timing.count, heals: healingTiming.count, period: healingTiming.period }));
  } else if (timing) notes.push(...timingNotes(b, timing));
  if (timing?.count && (skill.damage_per_second || skill.dot_per_second) && p.id !== 'puzzle'
      && !(p.id === 'leizi2' && b.skill === 2))
    notes.push(say('timing.dot'));
  if (timing?.count && p.id === 'cerber' && gear?.talents[0]?.delta_atk_scale)
    notes.push(say('timing.reap'));
  return {
    coverage,
    available,
    custom: !!custom,
    targetCount,
    openingTargets,
    primaryDamage,
    friendlyFire,
    base,
    firstTalent: first,
    atk,
    sourceAtk,
    effects,
    recoveryEffects,
    periodicDamage: skill.damage_per_second ?? skill.dot_per_second ?? 0,
    interval: cadence,
    timing,
    healingTiming,
    attackInterval: interval,
    attackSpeed: speed,
    moduleScale: skill.module_scale ?? 1,
    moduleDamage: skill.module_damage ?? 1,
    source: !available ? selected ? named(selected.name) : defaultSource(b) : healingOnly && healing
      ? say(healing.direct ? 'source.directHealing' : healing.cast ? 'source.groupHeal' : 'source.regenerationAura')
      : source?.name ?? (b.skill ? say('source.skillAttacks') : defaultSource(b)),
    strikes: source?.strikes ?? hits,
    hit: available && !healingOnly && damage > 0 ? uniformHit : undefined,
    damageUnit: source?.unit ?? 'attack',
    note: notes,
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
