import { calculate, createBuild, normalize, type Build, type Profile, type Target } from '@/lib/dps/calculator';
import { damagePerActivation } from '@/lib/dps/damageTimeline';
import { healingForTargets } from '@/lib/dps/healing';
import {
  effectiveRosterStat, nextRosterBirthday, rosterCommunityValue, ROSTER_COMMUNITY_SORTS,
  ROSTER_PROFILE_SORTS, ROSTER_SORT_OPTIONS, ROSTER_STAT_SORTS, type RosterMetadata,
} from '@/lib/operators/rosterSort';
import { operatorRelease, type ReleaseOperator } from '@/lib/operators/operatorAvailability';
import { SERVER_TIME } from '@/lib/time/servers.mjs';
import type { CommunityRosterRankings, RosterRanking } from '@/lib/community/rankings';

export type TrendsOperator = Pick<Partial<RosterMetadata>, 'stats' | 'bio' | 'combatBonuses' | 'hasUpgradeModule'> &
  ReleaseOperator & { name: string; rarity: number | null; class: string | null; branch: string | null; portraitPending?: boolean; isFuture?: boolean };

const DAMAGE_AXES = [
  { value: 'damage-per-hit', label: 'Damage per hit', group: 'Damage', skill: false },
  { value: 'skill-damage-per-hit', label: 'Skill damage per hit', group: 'Damage', skill: true },
  { value: 'skill-dps', label: 'Skill DPS', group: 'Damage', skill: true },
  { value: 'total-skill-damage', label: 'Total skill damage', group: 'Damage', skill: true },
] as const;
const HEALING_AXES = [
  { value: 'healing-per-hit', label: 'Healing per heal', group: 'Healing', skill: false },
  { value: 'skill-healing-per-hit', label: 'Skill healing per heal', group: 'Healing', skill: true },
  { value: 'skill-hps', label: 'Skill HPS', group: 'Healing', skill: true },
  { value: 'total-skill-healing', label: 'Total skill healing', group: 'Healing', skill: true },
] as const;
export const AXES = [...ROSTER_SORT_OPTIONS, ...DAMAGE_AXES, ...HEALING_AXES];
export type Axis = typeof AXES[number]['value'];
type CombatAxis = (typeof DAMAGE_AXES | typeof HEALING_AXES)[number]['value'];
export type SkillChoice = 'best' | '1' | '2' | '3';

export const usesDamage = (axis: Axis) => DAMAGE_AXES.some(option => option.value === axis);
export const usesHealing = (axis: Axis) => HEALING_AXES.some(option => option.value === axis);
export const usesSkill = (axis: Axis) => [...DAMAGE_AXES, ...HEALING_AXES].some(option => option.value === axis && option.skill);
export const usesCommunity = (axis: Axis) => ROSTER_COMMUNITY_SORTS.some(option => option.value === axis);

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
  skill?: { slot: number; name: string; archive: boolean; note: string };
}

type Measurements = Partial<Record<CombatAxis, TrendValue>>;
const modeled = (value: number | null | undefined, targets: number): TrendValue | undefined =>
  value != null && Number.isFinite(value) && value > 0 ? { value, targets } : undefined;

function combatValues(build: Build, target: Target, allies: number, axes: Axis[]) {
  const result = calculate(build, target);
  const skill = build.character.skills.find(s => s.slot === build.skill);
  const rank = skill?.ranks[build.rank - 1];
  const heals = result.healing && healingForTargets(result.healing, allies);
  const duration = build.operator === 'haruka' && build.skill === 2 && !build.firstHealingCast
    ? undefined : rank?.duration;
  const totalHealing = heals && duration && duration > 0 && !skill?.archive?.actions[build.rank - 1]?.permanent
    ? heals.perSecond * duration : null;
  const values: Measurements = skill ? {
    'skill-damage-per-hit': modeled(result.damagePerHit, result.targetCount),
    'skill-dps': modeled(result.dps, result.targetCount),
    'total-skill-damage': axes.includes('total-skill-damage')
      ? modeled(damagePerActivation(build, target, result), Math.max(result.targetCount, result.openingTargets)) : undefined,
    'skill-healing-per-hit': heals ? modeled(heals.perHeal, Math.min(allies, result.healing?.direct?.targets ?? 0)) : undefined,
    'skill-hps': heals ? modeled(heals.perSecond, heals.targets) : undefined,
    'total-skill-healing': heals ? modeled(totalHealing, heals.targets) : undefined,
  } : {
    'damage-per-hit': modeled(result.damagePerHit, result.targetCount),
    'healing-per-hit': heals ? modeled(heals.perHeal, Math.min(allies, result.healing?.direct?.targets ?? 0)) : undefined,
  };
  return { values, note: result.healing?.note || result.note };
}

interface Scenario {
  x: Axis;
  y: Axis;
  skill: SkillChoice;
  target: Target;
  enemies: number;
  allies: number;
  today: number;
  rankings?: CommunityRosterRankings;
}

export function trendPoints(operators: TrendsOperator[], profiles: Profile[], scenario: Scenario): TrendPoint[] {
  const { x, y, skill, target, enemies, allies, today, rankings } = scenario;
  const axes = [x, y];
  const skillAxis = [y, x].find(usesSkill);
  const combat = axes.some(axis => usesDamage(axis) || usesHealing(axis));
  const normal = axes.some(axis => !usesSkill(axis) && (usesDamage(axis) || usesHealing(axis)));
  const byName = new Map(profiles.map(profile => [profile.name, profile]));
  const rankingByName = new Map(rankings?.roster?.map(row => [row.operator, row]));
  return operators.flatMap(operator => {
    const profile = combat ? byName.get(operator.name) : undefined;
    if (combat && !profile?.phases.length) return [];
    const build = profile && { ...createBuild(profile, 0), stage: 0, targetCount: enemies };
    const base = normal && build ? combatValues({ ...build, skill: 0 }, target, allies, axes).values : {};
    function read(axis: Axis, measured: Measurements): TrendValue | undefined {
      if (usesDamage(axis) || usesHealing(axis)) return measured[axis as CombatAxis];
      const value = rosterAxisValue(axis, operator, today, rankingByName.get(operator.name), rankings?.contributors);
      return value !== undefined && Number.isFinite(value) ? { value } : undefined;
    }
    if (skillAxis && build) {
      const picks = build.character.skills.flatMap(entry => {
        if (entry.elite > build.elite || !entry.ranks.length || skill !== 'best' && entry.slot !== Number(skill)) return [];
        const selected = normalize({ ...build, skill: entry.slot });
        const { values, note } = combatValues(selected, target, allies, axes);
        const measured = { ...base, ...values };
        const xv = read(x, measured), yv = read(y, measured);
        return xv && yv ? [{ operator, x: xv, y: yv, skill: {
          slot: entry.slot, name: entry.name, archive: !!entry.useArchiveAction, note,
        } }] : [];
      });
      picks.sort((a, b) => (skillAxis === y ? b.y.value - a.y.value : b.x.value - a.x.value) || a.skill.slot - b.skill.slot);
      return picks.slice(0, 1);
    }
    const xv = read(x, base), yv = read(y, base);
    return xv && yv ? [{ operator, x: xv, y: yv }] : [];
  });
}
