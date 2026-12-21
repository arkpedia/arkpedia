/** What the Trends chart needs from either view: operators and enemies both become these. */
export interface PlotAxis {
  label: string;
  /**
   * A date axis spaces its labels along a timeline; a step axis only has whole values. A
   * category axis plots groups side by side: a value is a group's index in `categories`.
   */
  kind?: 'date' | 'step' | 'category';
  /** The groups of a category axis, in order. */
  categories?: readonly string[];
  format: (value: number, tick?: boolean) => string;
  /** A log axis spreads values that span orders of magnitude. Zero keeps its own place at the origin. */
  scale?: 'log';
}

/**
 * A log scale that still has a place for zero: log10(1 + value / unit), where unit is the
 * smallest positive value plotted. Zero maps to 0 and every positive value lies above it.
 */
export function logScale(values: readonly number[]) {
  const positive = values.filter(value => value > 0);
  const unit = positive.length ? Math.min(...positive) : 1;
  return {
    unit,
    forward: (value: number) => Math.log10(1 + Math.max(0, value) / unit),
    inverse: (position: number) => (10 ** position - 1) * unit,
  };
}

/** Zero and the 1-2-5 values (or only powers of ten across many decades) between two values. */
export function logTicks(low: number, high: number, unit: number, count: number): number[] {
  const from = Math.max(low, 0);
  if (!(high > from)) return [];
  const first = Math.floor(Math.log10(Math.max(from, unit / 10)));
  const last = Math.ceil(Math.log10(high));
  const decades = Math.log10(1 + high / unit) - Math.log10(1 + from / unit);
  const factors = decades >= count * 0.6 ? [1] : decades >= count * 0.25 ? [1, 3] : [1, 2, 5];
  const every = Math.max(1, Math.ceil(decades / count));
  const ticks = low <= 0 ? [0] : [];
  for (let power = first; power <= last; power++) {
    if (factors.length === 1 && (power - first) % every) continue;
    for (const factor of factors) {
      const value = Number((factor * 10 ** power).toPrecision(12));
      if (value >= from && value <= high && value >= unit / 2) ticks.push(value);
    }
  }
  return ticks;
}

export interface PlotPoint {
  /** Unique in the plot. Enemy names repeat, so enemies use their handbook slug. */
  id: string;
  name: string;
  icon?: string | null;
  /** A CSS color for the dot and the portrait underline. */
  color: string;
  x: number;
  y: number;
  /** Marks the point on the plot: an operator whose skill the reader chose. */
  flag?: boolean;
  /** The colour group the point belongs to, for per-group trend lines. */
  group?: string;
}

/** What the plot shows, which picks the words that name it. */
export type PlotNoun = 'operator' | 'enemy';
