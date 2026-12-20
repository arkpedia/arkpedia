/** Which way a stat improves. Block has no better direction: more is not always wanted. */
export type StatPreference = 'higher' | 'lower' | 'neutral';

export type StatRank = 'best' | 'worst';

/**
 * Marks the best and worst of one stat across the compared operators, by position.
 *
 * - A missing value is never ranked, so an operator without published stats is not "worst".
 * - Nothing is marked with fewer than two values, when every value is equal, or for a
 *   neutral stat.
 * - Ties share the mark: two operators at the top are both best.
 */
export function rankStat(values: readonly (number | undefined)[], preference: StatPreference): (StatRank | undefined)[] {
  const known = values.filter((value): value is number => value !== undefined && Number.isFinite(value));
  if (preference === 'neutral' || known.length < 2) return values.map(() => undefined);
  const high = Math.max(...known);
  const low = Math.min(...known);
  if (high === low) return values.map(() => undefined);
  const [best, worst] = preference === 'lower' ? [low, high] : [high, low];
  return values.map(value => value === best ? 'best' : value === worst ? 'worst' : undefined);
}
