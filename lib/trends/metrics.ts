import { calculate, createBuild, normalize, selectedModule, type Build, type Profile, type Target } from '@/lib/dps/calculator';
import { utilityKind } from '@/lib/dps/utilitySkills';
import { damagePerActivation } from '@/lib/dps/damageTimeline';
import type { ModelText } from '@/lib/dps/strings';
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
import { defaultSkill, type DefaultSkill } from './defaultSkill';
import { formatShortDate } from '@/lib/i18n/dateFormat';
import type { ObtainMethod } from '@/lib/operators/obtainMethods';

export type TrendsOperator = Pick<Partial<RosterMetadata>, 'stats' | 'bio' | 'combatBonuses' | 'hasUpgradeModule'> &
  ReleaseOperator & {
    name: string; rarity: number | null; class: string | null; branch: string | null; portraitPending?: boolean; isFuture?: boolean;
    /** The faction filter: the operator's own faction and the wider ones it belongs to. */
    faction?: string | null; umbrellaFactions?: string[];
    /** How the operator is obtained (lib/operators/obtainMethods.ts), for the Obtained by filter and colours. */
    obtain?: { methods: ObtainMethod[] };
  };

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
/** How an operator's skill is chosen when the reader has not picked one for it. */
export type SkillMode = 'none' | 'default' | 'best';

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

/** The unit an axis's value is written with, which the page words: 85%, 160 cm, 3 mo, 1.2 s. */
export type AxisUnit = 'percent' | 'cm' | 'months' | 'seconds';

export function axisUnit(axis: Axis): AxisUnit | undefined {
  return usesCommunity(axis) ? 'percent' : axis === 'height' ? 'cm' :
    axis === 'experience' ? 'months' : axis === 'interval' || axis === 'redeploy' ? 'seconds' : undefined;
}

/** An axis's value without its unit (axisUnit): a date, or the number as written. */
export function formatAxisNumber(axis: Axis, value: number, locale: string, tick = false) {
  if (axis === 'releaseDate') return formatShortDate(value, locale, { timeZone: SERVER_TIME.en.timeZone, precision: tick ? 'monthYear' : 'day' });
  if (axis === 'birthday') return formatShortDate(value, locale, { timeZone: 'UTC', precision: 'monthDay' });
  return (tick && Math.abs(value) >= 1000 ? compact : number).format(value);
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
  skill?: { slot: number; name: string; icon?: string; archive: boolean; note: ModelText[]; rank?: number;
    /** What the plotted skill value assumes: "max stacks", "later activation", "doubled". */
    assumes?: string[];
    /** Why this skill: the reader chose it, it is the operator's default, or it gives the highest value. */
    source?: 'chosen' | 'default' | 'highest' };
  /** The stat values without a skill, when a skill changes one of them. */
  plain?: { x: number; y: number };
  healing?: { directHps: number; regenerationHps: number; note: ModelText[] };
}

type Measurements = Partial<Record<CombatAxis, TrendValue>>;
const modeled = (value: number | null | undefined, targets: number): TrendValue | undefined =>
  value != null && Number.isFinite(value) && value > 0 ? { value, targets } : undefined;

function combatValues(build: Build, target: Target, allies: number, axes: Axis[]) {
  const result = calculate(build, target);
  const skill = build.character.skills.find(s => s.slot === build.skill);
  const heals = result.healing && healingMeasures(build, result.healing, allies);
  // Continuing or interrupting an ordinary attack cannot win a skill
  // damage ranking. Keep stat changes and personal combat buffs eligible.
  const utility = utilityKind(build);
  const ordinary = utility === 'pause' || utility === 'continue';
  const values: Measurements = skill ? {
    'skill-damage-per-hit': ordinary ? undefined : modeled(result.damagePerHit, result.targetCount),
    'skill-dps': ordinary ? undefined : modeled(result.dps, result.targetCount),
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
    note: result.healing?.note ?? [],
  } : undefined;
  return { values, note: result.healing?.note.length ? result.healing.note : result.note, healing };
}

/** The skills a build has unlocked, by slot. */
export function unlockedSkills(build: Build) {
  return build.character.skills.filter(entry => entry.elite <= build.elite && entry.ranks.length > 0);
}

/** The default skill for a build: see defaultSkill. */
export function trendDefaultSkill(build: Build, rarity: number | null | undefined, row?: RosterRanking, owned?: Owned): DefaultSkill {
  return defaultSkill(unlockedSkills(build).map(entry => entry.slot), rarity ?? build.character.rarity, row,
    owned?.defaultSkill === undefined ? undefined : owned.defaultSkill + 1);
}

/** The axis whose value a "highest" skill mode maximises: Y when a skill can change it, else X. */
export function skillDrivingAxis(x: Axis, y: Axis, statsWithSkill: boolean): Axis | undefined {
  return [y, x].find(usesSkill) ?? (statsWithSkill ? [y, x].find(usesSkillStats) : undefined);
}

/**
 * The stat the Skill bonuses option maximises, which names it: "Highest Attack skill". With a
 * skill stat on both axes, `which` is the axis that chooses: "(Y axis)".
 */
export function highestSkill(x: Axis, y: Axis): { axis?: Axis; which?: 'x' | 'y' } {
  const axis = skillDrivingAxis(x, y, true);
  const both = usesSkillStats(x) && usesSkillStats(y);
  return { ...(axis && { axis }), ...(both && { which: axis === y ? 'y' : 'x' }) };
}

/** highestSkill in English: the site's words are TRENDS_TEXT's `operators.skills.highest*`. */
export function highestSkillLabel(x: Axis, y: Axis) {
  const { axis, which } = highestSkill(x, y);
  return `Highest ${axis ? axisLabel(axis) : 'stat'} skill${which ? ` (${which === 'y' ? 'Y' : 'X'} axis)` : ''}`;
}

interface Scenario {
  x: Axis;
  y: Axis;
  /** Earlier callers: 'best', or one slot for every operator. skillMode replaces it. */
  skill?: SkillChoice;
  /** Earlier callers: read stat axes with the skill giving the highest value. skillMode replaces it. */
  skillStats?: boolean;
  /** none: stats without a skill. default: each operator's default skill. best: the skill with the highest value. */
  skillMode?: SkillMode;
  /** The reader's choice of skill slot per profile id. It wins over the mode on every axis. */
  skillOverrides?: ReadonlyMap<string, number>;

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
  const { x, y, skill = 'best', skillStats, skillMode, skillOverrides, pinnedSkills, onlyPinned, module, modules,
    injuredAlly, accountBuilds, edits, target, enemies, allies, today, rankings } = scenario;
  const axes = [x, y];
  const skillAxis = [y, x].find(usesSkill);
  const mode: SkillMode = skillMode ?? (skillAxis || skillStats ? 'best' : 'none');
  const fixedSlot = skillMode === undefined && skillAxis && skill !== 'best' ? Number(skill) : undefined;
  const statsWithSkill = !!skillAxis || mode !== 'none';
  // The Y axis chooses the skill when both axes can change; both values then come from it.
  const driving = skillDrivingAxis(x, y, statsWithSkill) === y || !skillDrivingAxis(x, y, statsWithSkill) ? 'y' : 'x';
  const combat = axes.some(axis => usesDamage(axis) || usesHealing(axis));
  const normal = axes.some(axis => !usesSkill(axis) && (usesDamage(axis) || usesHealing(axis)));
  const skillHealing = axes.some(axis => usesSkill(axis) && usesHealing(axis));
  const statAxes = axes.some(usesSkillStats);
  const byName = new Map(profiles.map(profile => [profile.name, profile]));
  const rankingByName = new Map(rankings?.roster?.map(row => [row.operator, row]));
  return operators.flatMap((operator): TrendPoint[] => {
    const profile = byName.get(operator.name);
    const owned = accountBuilds?.[operator.name];
    if (accountBuilds && !owned) return [];
    if (combat && !profile?.phases.length) return [];
    const pinned = pinnedSkills?.get(profile?.id ?? operator.name);
    if (onlyPinned && pinned === undefined) return [];
    const edit = profile && edits?.get(profile.id);
    const chosen = profile ? skillOverrides?.get(profile.id) : undefined;
    const build = profile && (combat || axes.some(usesStats))
      ? { ...trendBuild(profile, modules?.get(profile.id) ?? (owned ? importedTrendModule(profile, owned) : module), injuredAlly, owned, edit),
        targetCount: enemies } : undefined;
    if (owned && axes.some(usesStats) && !build?.character.buildStats) return [];
    const stats = build?.stage ? selectedModule(build)?.stages[build.stage - 1]?.stats : undefined;
    const unlocked = build ? unlockedSkills(build) : [];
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
    const withSkill = (axis: Axis, plain: TrendValue, changes: SkillStatChanges): TrendValue =>
      usesSkillStats(axis) ? { ...plain, value: applyStatChange(plain.value, changes[axis]) } : plain;

    function evaluate(slot: number, source: NonNullable<TrendPoint['skill']>['source']): TrendPoint | undefined {
      const entry = slot ? unlocked.find(candidate => candidate.slot === slot) : undefined;
      if (!entry || !build || !profile) {
        const xv = read(x, base?.values ?? {}), yv = read(y, base?.values ?? {});
        return xv && yv ? { operator, x: xv, y: yv, healing: base?.healing } : undefined;
      }
      const selected = trendSkill(build, slot, owned, edit);
      const active = skillAxis ? combatValues(selected, target, allies, axes) : undefined;
      const changes = statAxes ? skillStatChanges(entry.archive?.descriptions[selected.rank - 1], profile.name, operator.class) : {};
      const measured = { ...base?.values, ...active?.values };
      const plainX = read(x, measured), plainY = read(y, measured);
      if (!plainX || !plainY) return undefined;
      const xv = withSkill(x, plainX, changes), yv = withSkill(y, plainY, changes);
      return { operator, x: xv, y: yv, healing: skillHealing ? active?.healing : base?.healing,
        ...((xv.value !== plainX.value || yv.value !== plainY.value) && { plain: { x: plainX.value, y: plainY.value } }),
        skill: { slot, name: entry.name, icon: entry.icon, archive: !!entry.useArchiveAction, note: active?.note ?? [], rank: selected.rank,
          ...(statAxes && { assumes: [...new Set(axes.flatMap(axis => usesSkillStats(axis) ? changes[axis]?.assumes ?? [] : []))] }),
          source } };
    }

    const has = (slot: number | undefined) => !!slot && unlocked.some(entry => entry.slot === slot);
    // A pin made with a skill, from earlier links, chooses the skill wherever skills are in play.
    const override = has(chosen) ? chosen : statsWithSkill && has(pinned) ? pinned : undefined;
    if (override) {
      const point = evaluate(override, 'chosen');
      return point ? [point] : [];
    }
    if (!unlocked.length || !statsWithSkill) {
      const point = evaluate(0, undefined);
      return point ? [point] : [];
    }
    if (fixedSlot !== undefined || statsWithSkill && pinned && skillMode === undefined) {
      // Earlier callers name one slot for everyone; an operator without it has no point.
      const point = has(fixedSlot ?? pinned) ? evaluate((fixedSlot ?? pinned)!, 'chosen') : undefined;
      return point ? [point] : [];
    }
    if (mode === 'best') {
      // On stat axes the value without a skill competes too, and wins a tie, so a skill is
      // named only when it raises the stat.
      const candidates = [...(skillAxis ? [] : [evaluate(0, undefined)]), ...unlocked.map(entry => evaluate(entry.slot, 'highest'))]
        .filter((point): point is TrendPoint => !!point);
      candidates.sort((a, b) => b[driving].value - a[driving].value || (a.skill?.slot ?? 0) - (b.skill?.slot ?? 0));
      const best = candidates[0];
      if (!best) return [];
      const plain = candidates.find(point => !point.skill);
      // The card compares a winning skill with the plain stat.
      return [best.skill && plain && !best.plain ? { ...best, plain: { x: plain.x.value, y: plain.y.value } } : best];
    }
    const point = evaluate(trendDefaultSkill(build!, operator.rarity, rankingByName.get(operator.name), owned).slot, 'default');
    return point ? [point] : [];
  });
}
