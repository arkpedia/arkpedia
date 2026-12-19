import type { TargetRule } from './archivedSkills';
import { profile, selectedModule, type Build } from './build';
import { companionCap } from './companionPackets';
import { moduleData } from './moduleData';
import { normalizeScenarios } from './scenarios';
import { secondarySkill } from './secondaryData';
import { activationOptions, timingFields } from './timing';
import { utilityKind } from './utilitySkills';
import { variableModes } from './variableTiming';

/** Bound the selected controls after a change of level, module or skill. */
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
  if (next.targetCount !== undefined) next.targetCount = boundedCount(next.targetCount, targetLimitsFor(next).maximum);
  return next;
}

const reviewedTargets: Record<string, TargetRule | 'rank'> = {
  'blaze2:3': 'area', 'clemnt:3': 'rank',
  'ling:2': 2, 'ling:3': 'area', 'mgllan:2': 'area', 'mgllan:3': 'area', 'otter:2': 'area',
  'chen:2': 'rank', 'logos:3': 'rank', 'caledo:1': 'block', 'caledo:2': 'block',
  'ifrit:1': 'area', 'skadi2:3': 'area', 'hsgma2:3': 'rank',
  'doroth:2': 'area', 'doroth:3': 'area', 'warmy:2': 2, 'qiubai:3': 3,
};
const rankTargets = (rank: Record<string, number>) => rank.max_target ?? rank['attack@max_target'];
const areaLimit = 100;
const maxForRule = (rule: TargetRule | undefined, block: number) => rule === 'area' ? areaLimit : rule === 'block' ? block : rule ?? 1;
export const boundedCount = (value = 1, maximum: number) =>
  Number.isFinite(value) ? Math.max(1, Math.min(maximum, Math.floor(value))) : 1;

/** Target caps for a build that has already been normalized. */
export function targetLimitsFor(b: Build) {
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
  return targetLimitsFor(normalize(build));
}

export function usableCustomDamage(build: Build) {
  const source = build.customDamage;
  if (!source || source.percent === undefined || !Number.isFinite(source.percent) || source.percent <= 0) return undefined;
  return { ...source, percent: source.percent };
}
