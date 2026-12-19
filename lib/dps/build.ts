import type { OperatorStats } from '../operators/operatorStats';
import type { SkillReference, TargetRule } from './archivedSkills';
import type { DamageType } from './mitigation';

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
