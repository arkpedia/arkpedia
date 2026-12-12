import type { EnemyContent, EnemySummary } from '@/lib/enemies/enemyTypes';
import { dateFormat } from '@/lib/i18n/dateFormat';

/**
 * The Enemies view of Trends. It plots the enemy handbook's own index (/enemies-index.json),
 * which carries each enemy's level-0 stats, and dates an enemy by the Global release of the
 * content that introduced it.
 */
export const ENEMY_AXES = [
  { value: 'introduced', label: 'Introduction date', group: 'Handbook' },
  { value: 'hp', label: 'HP', group: 'Stats' },
  { value: 'atk', label: 'Attack', group: 'Stats' },
  { value: 'def', label: 'Defense', group: 'Stats' },
  { value: 'res', label: 'Resistance', group: 'Stats' },
  { value: 'weight', label: 'Weight', group: 'Stats' },
  // Offered once the loaded index carries the field (availableEnemyAxes).
  { value: 'attack_interval', label: 'Attack interval', group: 'Stats' },
  { value: 'move_speed', label: 'Move speed', group: 'Stats' },
] as const;
export type EnemyAxis = typeof ENEMY_AXES[number]['value'];

/**
 * The axes the loaded index can plot. Attack interval and move speed arrive with a newer data
 * release, so an index without the field simply does not offer the axis.
 */
export function availableEnemyAxes(enemies: readonly EnemySummary[]) {
  return ENEMY_AXES.filter(axis => (axis.value !== 'attack_interval' && axis.value !== 'move_speed')
    || enemies.some(enemy => typeof enemy[axis.value] === 'number'));
}

export const ENEMY_RANKS = ['Normal', 'Elite', 'Boss'] as const;
export const ENEMY_MOVEMENTS = ['Ground', 'Flying'] as const;
export const ENEMY_POSITIONS = ['Melee', 'Ranged'] as const;
/** The handbook's label for an enemy whose record names no type. */
export const NO_TYPE = 'No type';

export type EnemyIntroductions = ReadonlyMap<string, Pick<EnemyContent, 'name' | 'label' | 'release_date'>>;

/** Midnight UTC of the introducing content's Global release date. */
export function introductionDay(enemy: Pick<EnemySummary, 'introduced_by'>, contents: EnemyIntroductions) {
  const date = contents.get(enemy.introduced_by)?.release_date;
  const day = date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(day) ? day : undefined;
}

export function enemyAxisValue(axis: EnemyAxis, enemy: EnemySummary, contents: EnemyIntroductions): number | undefined {
  if (axis === 'introduced') return introductionDay(enemy, contents);
  const value = enemy[axis];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
// Dates in the reader's language: `locale` is useSiteLocale()'s.
const day = (locale: string) => dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const month = (locale: string) => dateFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** An axis's value without its unit: a date, or the number as written. Attack interval is in
 *  seconds (enemyAxisInSeconds), which the page words. */
export function formatEnemyNumber(axis: EnemyAxis, value: number, locale: string, tick = false) {
  if (axis === 'introduced') return (tick ? month : day)(locale).format(value);
  return (tick && Math.abs(value) >= 1000 ? compact : number).format(value);
}

export const enemyAxisInSeconds = (axis: EnemyAxis) => axis === 'attack_interval';

/** formatEnemyNumber with its unit in English: the site's words are TRENDS_TEXT's `unit.seconds`. */
export function formatEnemyAxis(axis: EnemyAxis, value: number, locale: string, tick = false) {
  return formatEnemyNumber(axis, value, locale, tick) + (enemyAxisInSeconds(axis) ? ' s' : '');
}

export interface EnemyFilters {
  rank?: string;
  /** A handbook type such as Sarkaz, or NO_TYPE. */
  type?: string;
  movement?: string;
  /** Melee or Ranged; an enemy that attacks both ways matches either. */
  position?: string;
  /** A damage type the handbook lists for the enemy: Physical, Arts, Healing or No Damage. */
  damage?: string;
}

export function filterEnemies(enemies: readonly EnemySummary[], filters: EnemyFilters) {
  const { rank, type, movement, position, damage } = filters;
  return enemies.filter(enemy => (!rank || enemy.rank === rank)
    && (!type || (enemy.race ?? NO_TYPE) === type)
    && (!movement || enemy.movement === movement)
    && (!position || enemy.attack_position === position || enemy.attack_position === 'Melee and Ranged')
    && (!damage || enemy.damage_type.includes(damage)));
}

export interface EnemyPoint { enemy: EnemySummary; x: number; y: number }

export function enemyPoints(enemies: readonly EnemySummary[], contents: EnemyIntroductions, x: EnemyAxis, y: EnemyAxis): EnemyPoint[] {
  return enemies.flatMap(enemy => {
    const xv = enemyAxisValue(x, enemy, contents), yv = enemyAxisValue(y, enemy, contents);
    return xv === undefined || yv === undefined ? [] : [{ enemy, x: xv, y: yv }];
  });
}

/** Search order for the plotted table and the finder: name first, then handbook code. */
export function enemyRank(query: string) {
  const term = query.trim().toLowerCase();
  return (enemy: Pick<EnemySummary, 'name' | 'index'>) => {
    if (!term) return 0;
    const name = enemy.name.toLowerCase();
    if (name.startsWith(term)) return 0;
    if (name.includes(term)) return 1;
    return enemy.index?.toLowerCase().startsWith(term) ? 2 : Infinity;
  };
}
