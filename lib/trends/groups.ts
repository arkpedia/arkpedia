import type { ObtainMethod } from '@/lib/operators/obtainMethods';
import type { EnemySummary } from '@/lib/enemies/enemyTypes';
import { yearOf } from './display';
import { introductionDay, NO_TYPE, type EnemyIntroductions } from './enemies';

/**
 * What colours or groups the points of each Trends view. Each grouping gives every point one
 * key, and keeps its keys in a fixed order, so a key's colour and column never depend on what
 * the filters leave.
 */

/** An operator's main way to get it, for colours and groups: the first of these that applies. */
export const HOW_OBTAINED = ['limited', 'standard', 'kernel', 'recruitment-only', 'welfare', 'other'] as const;
export type HowObtained = typeof HOW_OBTAINED[number];

export function howObtained(methods: readonly ObtainMethod[] | undefined): HowObtained {
  return HOW_OBTAINED.find(method => method !== 'other' && methods?.includes(method)) ?? 'other';
}

export const OPERATOR_COLORS = ['rarity', 'class', 'obtain'] as const;
export type OperatorColor = typeof OPERATOR_COLORS[number];
export const OPERATOR_GROUPS = ['rarity', 'class', 'obtain', 'year'] as const;
export type OperatorGroup = typeof OPERATOR_GROUPS[number];

export interface GroupedOperator {
  rarity: number | null;
  class: string | null;
  obtain?: { methods: ObtainMethod[] };
  /** The Global release day, when confirmed. */
  release?: number;
}

/** The operator's key in a grouping. Keys sort as their groups read: rarity and year ascending. */
export function operatorKey(by: OperatorGroup, operator: GroupedOperator): string {
  if (by === 'rarity') return operator.rarity ? String(operator.rarity) : '';
  if (by === 'class') return operator.class ?? '';
  if (by === 'obtain') return howObtained(operator.obtain?.methods);
  return operator.release === undefined ? '' : String(yearOf(operator.release));
}

/** The keys of a grouping in their fixed order, from the ones present. */
export function keyOrder(by: OperatorGroup | EnemyGroup, keys: Iterable<string>): string[] {
  const present = [...new Set(keys)].filter(Boolean);
  if (by === 'obtain') return HOW_OBTAINED.filter(key => present.includes(key));
  if (by === 'rank') return ENEMY_RANK_ORDER.filter(key => present.includes(key));
  if (by === 'rarity' || by === 'year') return present.sort((a, b) => Number(a) - Number(b));
  return present.sort((a, b) => a.localeCompare(b));
}

export const ENEMY_COLORS = ['rank', 'attack', 'movement', 'range', 'type'] as const;
export type EnemyColor = typeof ENEMY_COLORS[number];
export const ENEMY_GROUPS = ['rank', 'type', 'movement', 'range', 'attack', 'year'] as const;
export type EnemyGroup = typeof ENEMY_GROUPS[number];
const ENEMY_RANK_ORDER = ['Normal', 'Elite', 'Boss'];

/**
 * The enemy's key in a grouping. An enemy with several attack types takes the handbook's first;
 * an enemy that attacks both ways keeps the handbook's own "Melee and Ranged".
 */
export function enemyKey(by: EnemyGroup, enemy: EnemySummary, contents: EnemyIntroductions): string {
  if (by === 'rank') return enemy.rank;
  if (by === 'type') return enemy.race ?? NO_TYPE;
  if (by === 'movement') return enemy.movement ?? '';
  if (by === 'range') return enemy.attack_position ?? '';
  if (by === 'attack') return enemy.damage_type[0] ?? '';
  const day = introductionDay(enemy, contents);
  return day === undefined ? '' : String(yearOf(day));
}
