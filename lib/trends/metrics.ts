import { calculate, createBuild, normalize, selectedModule, type Build, type Profile, type Target } from '@/lib/dps/calculator';
import { damagePerActivation } from '@/lib/dps/damageTimeline';
import { healingMeasures } from '@/lib/dps/healing';
import {
  effectiveRosterStat, nextRosterBirthday, rosterCommunityValue, rosterStatBonuses, ROSTER_COMMUNITY_SORTS,
  ROSTER_PROFILE_SORTS, ROSTER_SORT_OPTIONS, ROSTER_STAT_SORTS, type RosterMetadata,
} from '@/lib/operators/rosterSort';
import { operatorRelease, type ReleaseOperator } from '@/lib/operators/operatorAvailability';
import { SERVER_TIME } from '@/lib/time/servers.mjs';
import type { CommunityRosterRankings, RosterRanking } from '@/lib/community/rankings';
import { getBaseStats, getTrustBonus } from '@/lib/operators/operatorStats';
import type { Owned, Roster } from '@/lib/planner/roster';
import { applyStatChange, skillStatChanges, SKILL_STATS, type SkillStat, type SkillStatChanges } from './skillStats';

export type TrendsOperator = Pick<Partial<RosterMetadata>, 'stats' | 'bio' | 'combatBonuses' | 'hasUpgradeModule'> &
  ReleaseOperator & { name: string; rarity: number | null; class: string | null; branch: string | null; portraitPending?: boolean; isFuture?: boolean };

const DAMAGE_AXES = [
  { value: 'damage-per-hit', label: 'Damage per hit', group: 'Damage', skill: false },
  { value: 'normal-dps', label: 'Normal DPS', group: 'Damage', skill: false },
  { value: 'skill-damage-per-hit', label: 'Skill damage per hit', group: 'Damage', skill: true },
  { value: 'skill-dps', label: 'Skill DPS', group: 'Damage', skill: true },
  { value: 'total-skill-damage', label: 'Total skill damage', group: 'Damage', skill: true },
] as const;
const HEALING_AXES = [
  { value: 'healing-per-hit', label: 'Healing per heal', group: 'Healing', skill: false },
  { value: 'normal-hps', label: 'Normal HPS', group: 'Healing', skill: false },
  { value: 'skill-healing-per-hit', label: 'Skill healing per heal', group: 'Healing', skill: true },
  { value: 'skill-hps', label: 'Skill HPS', group: 'Healing', skill: true },
  { value: 'total-skill-healing', label: 'Total skill healing', group: 'Healing', skill: true },
  { value: 'normal-elemental-per-second', label: 'Normal Elemental Injury recovery per second', group: 'Elemental Injury', skill: false },
  { value: 'skill-elemental-per-heal', label: 'Skill Elemental Injury recovery per heal', group: 'Elemental Injury', skill: true },
  { value: 'skill-elemental-per-second', label: 'Skill Elemental Injury recovery per second', group: 'Elemental Injury', skill: true },
  { value: 'total-skill-elemental-recovery', label: 'Total skill Elemental Injury recovery', group: 'Elemental Injury', skill: true },
  { value: 'skill-injury-barrier', label: 'Skill Elemental Injury barrier', group: 'Elemental Injury', skill: true },
] as const;
export const AXES = [...ROSTER_SORT_OPTIONS, ...DAMAGE_AXES, ...HEALING_AXES];
export type Axis = typeof AXES[number]['value'];
type CombatAxis = (typeof DAMAGE_AXES | typeof HEALING_AXES)[number]['value'];
export type SkillChoice = 'best' | '1' | '2' | '3';

export const usesDamage = (axis: Axis) => DAMAGE_AXES.some(option => option.value === axis);
export const usesHealing = (axis: Axis) => HEALING_AXES.some(option => option.value === axis);
export const usesSkill = (axis: Axis) => [...DAMAGE_AXES, ...HEALING_AXES].some(option => option.value === axis && option.skill);
export const usesCommunity = (axis: Axis) => ROSTER_COMMUNITY_SORTS.some(option => option.value === axis);
export const usesStats = (axis: Axis) => ROSTER_STAT_SORTS.some(option => option.value === axis);
/** The stats a skill can raise for the operator using it: HP, ATK, DEF, RES and block count. */
export const usesSkillStats = (axis: Axis): axis is SkillStat => (SKILL_STATS as readonly string[]).includes(axis);

export type TrendModule = 'none' | `${'p' | 'a' | 't'}${1 | 2 | 3}`;
export const moduleStages = [1, 2, 3] as const;

const editKeys = ['elite', 'level', 'potential', 'trust', 'tenacity', 'lastStand', 'plotSummon', 'trapInRange',
  'traitActive', 'control', 'stacked', 'penetrationStacks', 'firstHealingCast', 'healingTargetHasStatus',
  'distantHealingTarget', 'abyssalAlly', 'twoAlliesInRange', 'lowCostHealingTarget', 'healingTargetBelowHalf'] as const;
export type TrendBuildEdit = Partial<Pick<Build, typeof editKeys[number]>> & { ranks?: Record<number, number> };

export function editTrendBuild(before: Build, after: Build, previous: TrendBuildEdit = {}): TrendBuildEdit {
  const next = { ...previous };
  for (const key of editKeys) {
    if (before[key] !== after[key]) Object.assign(next, { [key]: after[key] });
  }
  if (before.skill && before.elite === after.elite && before.rank !== after.rank)
    next.ranks = { ...next.ranks, [before.skill]: after.rank };
  return next;
}

export function importedTrendModule(profile: Profile, owned: Owned): TrendModule {
  const equipped = owned.equippedModule;
  if (equipped == null) return 'none';
  const index = [profile.module, profile.alternateModule, profile.thirdModule]
    .findIndex(module => module?.importIndex === equipped);
  const stage = (owned.modules?.[equipped] ?? -1) + 1;
  return index >= 0 && stage >= 1 && stage <= 3 ? `${'pat'[index]}${stage}` as TrendModule : 'none';
}

export function trendBuild(profile: Profile, module: TrendModule = 'none', injuredAlly = false,
  owned?: Owned, edits?: TrendBuildEdit): Build {
  const alternateModule = module[0] === 'a';
  const thirdModule = module[0] === 't';
  const selected = thirdModule ? profile.thirdModule : alternateModule ? profile.alternateModule : profile.module;
  const stage = module === 'none' ? 0 : Number(module[1]);
  const base = createBuild(profile, 0);
  const elite = Math.min(owned?.elite ?? base.elite, base.elite);
  return normalize({ ...base, elite, level: owned?.level ?? base.level,
    potential: Math.min(owned?.potential ?? 1, profile.potential.length + 1), trust: owned?.trust ?? 100,
    stage: selected?.stages[stage - 1] ? stage : 0, alternateModule, thirdModule,
    traitActive: injuredAlly && profile.id === 'agoat2', ...edits });
}

export function trendSkill(build: Build, slot: number, owned?: Owned, edits?: TrendBuildEdit) {
  const { elite } = build;
  const rank = owned ? owned.skillLevel + (elite === 2 && owned.skillLevel === 7 ? owned.masteries[slot - 1] ?? 0 : 0)
    : [4, 7, 10][elite];
  return normalize({ ...build, skill: slot, rank: edits?.ranks?.[slot] ?? rank });
}

const moduleStats: Partial<Record<Axis, string>> = {
  hp: 'max_hp', atk: 'atk', def: 'def', res: 'magic_resistance',
  dp: 'cost', block: 'block_cnt', redeploy: 'respawn_time', interval: 'base_attack_time',
};
const potentialStats: Record<string, string> = {
  max_hp: 'MAX_HP', atk: 'ATK', def: 'DEF', magic_resistance: 'MAGIC_RESISTANCE',
  cost: 'COST', block_cnt: 'BLOCK_CNT', respawn_time: 'RESPAWN_TIME', attack_speed: 'ATTACK_SPEED',
};

function builtStat(build: Build, axis: Axis, stat: string) {
  const data = build.character.buildStats;
  const phase = data?.phases[build.elite];
  const key = ROSTER_STAT_SORTS.find(option => option.value === axis)?.value;
  if (!data || !phase || !key) return undefined;
  const base = getBaseStats(phase, build.level)[key];
  const trust = key === 'atk' || key === 'def' || key === 'hp' ? getTrustBonus(data, build.trust ?? 100)[key] : 0;
  const equipped = selectedModule(build)?.stages[build.stage - 1]?.stats;
  const potential = (key: string) => build.character.potential.slice(0, build.potential - 1)
    .reduce((sum, entry) => sum + (entry[potentialStats[key]] ?? 0), 0);
  if (key === 'interval') return (base + (equipped?.[stat] ?? 0)) * 100 / (100 + potential('attack_speed') + (equipped?.attack_speed ?? 0));
  return base + trust + potential(stat) + (equipped?.[stat] ?? 0);
}

export function axisLabel(axis: Axis) {
  return AXES.find(option => option.value === axis)!.label;
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const releaseDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: SERVER_TIME.en.timeZone });
const releaseYear = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: SERVER_TIME.en.timeZone });
const birthday = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function formatAxis(axis: Axis, value: number, tick = false) {
  if (axis === 'releaseDate') return (tick ? releaseYear : releaseDate).format(value);
  if (axis === 'birthday') return birthday.format(value);
  const unit = usesCommunity(axis) ? '%' : axis === 'height' ? ' cm' :
    axis === 'experience' ? ' mo' : axis === 'interval' || axis === 'redeploy' ? ' s' : '';
  return (tick && Math.abs(value) >= 1000 ? compact : number).format(value) + unit;
}

export function trendsRelease(op: TrendsOperator) {
  const release = operatorRelease(op);
  return release && !release.estimated ? release : null;
}

export function rosterAxisValue(axis: Axis, op: TrendsOperator, today: number, row?: RosterRanking, contributors = 0): number | undefined {
  if (axis === 'rarity') return op.rarity ?? undefined;
  if (axis === 'releaseDate') return trendsRelease(op)?.dayStart;
  if (axis === 'birthday') return nextRosterBirthday(op.bio?.birthday, today);
  const stat = ROSTER_STAT_SORTS.find(option => option.value === axis);
  if (stat) return effectiveRosterStat(op, stat.value);
  const profile = ROSTER_PROFILE_SORTS.find(option => option.value === axis);
  if (profile) return op.bio?.[profile.value]?.value;
  const community = ROSTER_COMMUNITY_SORTS.find(option => option.value === axis);
  if (community) return rosterCommunityValue(community.value, op, row, contributors);
}

export interface TrendValue {
  value: number;
  targets?: number;
}

export interface TrendPoint {
  operator: TrendsOperator;
  x: TrendValue;
  y: TrendValue;
  skill?: { slot: number; name: string; icon?: string; archive: boolean; note: string; rank?: number;
    /** What the plotted skill value assumes: "max stacks", "later activation", "doubled". */
    assumes?: string[] };
  /** The values without a skill, when the skill-stat mode picked one. */
  plain?: { x: number; y: number };
  healing?: { directHps: number; regenerationHps: number; note: string };
}

type Measurements = Partial<Record<CombatAxis, TrendValue>>;
const modeled = (value: number | null | undefined, targets: number): TrendValue | undefined =>
  value != null && Number.isFinite(value) && value > 0 ? { value, targets } : undefined;

function combatValues(build: Build, target: Target, allies: number, axes: Axis[]) {
  const result = calculate(build, target);
  const skill = build.character.skills.find(s => s.slot === build.skill);
  const heals = result.healing && healingMeasures(build, result.healing, allies);
  const values: Measurements = skill ? {
    'skill-damage-per-hit': modeled(result.damagePerHit, result.targetCount),
    'skill-dps': modeled(result.dps, result.targetCount),
    'total-skill-damage': axes.includes('total-skill-damage')
      ? modeled(damagePerActivation(build, target, result), Math.max(result.targetCount, result.openingTargets)) : undefined,
    'skill-healing-per-hit': heals ? modeled(heals.healingPerHeal, heals.directTargets) : undefined,
    'skill-hps': heals ? modeled(heals.hps, heals.targets) : undefined,
    'total-skill-healing': heals ? modeled(heals.totalHealing, heals.targets) : undefined,
    'skill-elemental-per-heal': heals ? modeled(heals.elementalPerHeal, heals.directTargets) : undefined,
    'skill-elemental-per-second': heals ? modeled(heals.elementalPerSecond, heals.elementalTargets) : undefined,
    'total-skill-elemental-recovery': heals ? modeled(heals.totalElementalRecovery, heals.elementalTargets) : undefined,
    'skill-injury-barrier': heals ? modeled(heals.injuryBarrier, heals.targets) : undefined,
  } : {
    'damage-per-hit': modeled(result.damagePerHit, result.targetCount),
    'normal-dps': modeled(result.dps, result.targetCount),
    'healing-per-hit': heals ? modeled(heals.healingPerHeal, heals.directTargets) : undefined,
    'normal-hps': heals ? modeled(heals.hps, heals.targets) : undefined,
    'normal-elemental-per-second': heals ? modeled(heals.elementalPerSecond, heals.elementalTargets) : undefined,
  };
  const healing = heals?.hps != null && heals.regenerationRate > 0 ? {
    directHps: heals.hps - heals.regenerationRate,
    regenerationHps: heals.regenerationRate,
    note: result.healing?.note ?? '',
  } : undefined;
  return { values, note: result.healing?.note || result.note, healing };
}

interface Scenario {
  x: Axis;
  y: Axis;
  skill: SkillChoice;
  /** Read HP, ATK, DEF, RES and block count with the operator's best skill active. */
  skillStats?: boolean;
  pinnedSkills?: ReadonlyMap<string, number>;
  onlyPinned?: boolean;
  module?: TrendModule;
  modules?: ReadonlyMap<string, TrendModule>;
  injuredAlly?: boolean;
  accountBuilds?: Roster;
  edits?: ReadonlyMap<string, TrendBuildEdit>;
  target: Target;
  enemies: number;
  allies: number;
  today: number;
  rankings?: CommunityRosterRankings;
}

export function trendPoints(operators: TrendsOperator[], profiles: Profile[], scenario: Scenario): TrendPoint[] {
  const { x, y, skill, skillStats, pinnedSkills, onlyPinned, module, modules, injuredAlly, accountBuilds, edits, target, enemies, allies, today, rankings } = scenario;
  const axes = [x, y];
  const skillAxis = [y, x].find(usesSkill);
  // The Y axis chooses the skill when both axes can change; both values then come from it.
  const boosted = skillStats && !skillAxis ? (usesSkillStats(y) ? 'y' : usesSkillStats(x) ? 'x' : undefined) : undefined;
  const combat = axes.some(axis => usesDamage(axis) || usesHealing(axis));
  const normal = axes.some(axis => !usesSkill(axis) && (usesDamage(axis) || usesHealing(axis)));
  const skillHealing = axes.some(axis => usesSkill(axis) && usesHealing(axis));
  const byName = new Map(profiles.map(profile => [profile.name, profile]));
  const rankingByName = new Map(rankings?.roster?.map(row => [row.operator, row]));
  return operators.flatMap(operator => {
    const profile = byName.get(operator.name);
    const owned = accountBuilds?.[operator.name];
    if (accountBuilds && !owned) return [];
    if (combat && !profile?.phases.length) return [];
    const pinned = pinnedSkills?.get(profile?.id ?? operator.name);
    if (onlyPinned && pinned === undefined) return [];
    const edit = profile && edits?.get(profile.id);
    const build = profile && (combat || axes.some(usesStats))
      ? { ...trendBuild(profile, modules?.get(profile.id) ?? (owned ? importedTrendModule(profile, owned) : module), injuredAlly, owned, edit),
        targetCount: enemies } : undefined;
    if (owned && axes.some(usesStats) && !build?.character.buildStats) return [];
    const stats = build?.stage ? selectedModule(build)?.stages[build.stage - 1]?.stats : undefined;
    const base = normal && build ? combatValues({ ...build, skill: 0 }, target, allies, axes) : undefined;
    function read(axis: Axis, measured: Measurements): TrendValue | undefined {
      if (usesDamage(axis) || usesHealing(axis)) return measured[axis as CombatAxis];
      const stat = moduleStats[axis];
      const configured = build && stat ? builtStat(build, axis, stat) : undefined;
      if (configured !== undefined) return { value: configured };
      const value = rosterAxisValue(axis, operator, today, rankingByName.get(operator.name), rankings?.contributors);
      if (value === undefined || !Number.isFinite(value)) return undefined;
      if (!stat) return { value };
      const rosterModule = (axis === 'block' || axis === 'redeploy') && (module !== undefined || modules?.size)
        ? rosterStatBonuses(operator, axis)?.module ?? 0 : 0;
      const adjusted = value - rosterModule + (stats?.[stat] ?? 0);
      return { value: axis === 'interval' ? adjusted * 100 / (100 + (stats?.attack_speed ?? 0)) : adjusted };
    }
    if (skillAxis && build) {
      const slot = pinned || (skill === 'best' ? undefined : Number(skill));
      const picks = build.character.skills.flatMap(entry => {
        if (entry.elite > build.elite || !entry.ranks.length || slot !== undefined && entry.slot !== slot) return [];
        const selected = trendSkill(build, entry.slot, owned, edit);
        const { values, note, healing } = combatValues(selected, target, allies, axes);
        const measured = { ...base?.values, ...values };
        const xv = read(x, measured), yv = read(y, measured);
        return xv && yv ? [{ operator, x: xv, y: yv, healing: skillHealing ? healing : base?.healing, skill: {
          slot: entry.slot, name: entry.name, icon: entry.icon, archive: !!entry.useArchiveAction, note,
        } }] : [];
      });
      picks.sort((a, b) => (skillAxis === y ? b.y.value - a.y.value : b.x.value - a.x.value) || a.skill.slot - b.skill.slot);
      return picks.slice(0, 1);
    }
    const xv = read(x, base?.values ?? {}), yv = read(y, base?.values ?? {});
    if (!xv || !yv) return [];
    let best: TrendPoint = { operator, x: xv, y: yv, healing: base?.healing };
    if (boosted && build && profile) {
      const slot = pinned || undefined;
      const withSkill = (axis: Axis, plain: TrendValue, changes: SkillStatChanges): TrendValue =>
        usesSkillStats(axis) ? { ...plain, value: applyStatChange(plain.value, changes[axis]) } : plain;
      for (const entry of build.character.skills) {
        if (entry.elite > build.elite || !entry.ranks.length || slot !== undefined && entry.slot !== slot) continue;
        const { rank } = trendSkill(build, entry.slot, owned, edit);
        const changes = skillStatChanges(entry.archive?.descriptions[rank - 1], profile.name, operator.class);
        const candidate = { x: withSkill(x, xv, changes), y: withSkill(y, yv, changes) };
        // A skill is named only when it raises the stat above the value without one.
        if (candidate[boosted].value > best[boosted].value) {
          best = { operator, ...candidate, healing: base?.healing, plain: { x: xv.value, y: yv.value },
            skill: { slot: entry.slot, name: entry.name, icon: entry.icon, archive: !!entry.useArchiveAction, note: '', rank,
              assumes: [...new Set([x, y].flatMap(axis => usesSkillStats(axis) ? changes[axis]?.assumes ?? [] : []))] } };
        }
      }
    }
    return [best];
  });
}
