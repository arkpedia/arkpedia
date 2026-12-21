/**
 * How the Trends chart displays what it plots, shared by the Operators and Enemies views:
 * axis scales, value and year ranges, colour groups, trend lines and group boxes.
 *
 * Everything here works in the values the reader sees. Medians and quartiles do not change
 * when an axis goes from linear to log, so the chart can map them with the axis's own scale.
 */

/** An axis a reader can put on a log scale: a stat, never a date, a step or a category, and never below zero. */
export function canLog(kind: 'date' | 'step' | 'category' | undefined, values: readonly number[]) {
  return !kind && values.every(value => value >= 0);
}

/**
 * Whether an axis plots on a log scale. The address keeps the reader's choice as `log` or
 * `linear`; without one, an axis follows its default (startsLog: stat axes start on log).
 */
export function usesLog(choice: string, loggable: boolean, startsLog: boolean) {
  return loggable && (choice === 'log' || (choice !== 'linear' && startsLog));
}

/** A number from the address, or undefined when the field is empty or not a number. */
export function readNumber(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export interface ValueRange { min?: number; max?: number }

export const inRange = (value: number, { min, max }: ValueRange) =>
  (min === undefined || value >= min) && (max === undefined || value <= max);

/** The calendar year (UTC) of a day, for the release and introduction year filters and groups. */
export const yearOf = (day: number) => new Date(day).getUTCFullYear();

/** A year from the address, or undefined. */
export function readYear(value: string): number | undefined {
  const year = /^\d{4}$/.test(value) ? Number(value) : NaN;
  return Number.isFinite(year) ? year : undefined;
}

export const inYears = (day: number | undefined, from?: number, to?: number) =>
  (from === undefined && to === undefined) || (day !== undefined && (from === undefined || yearOf(day) >= from)
    && (to === undefined || yearOf(day) <= to));

/**
 * The categorical colours, in their fixed order (`--series-1` … `--series-8` in
 * styles/core/shared.css). Neighbours in the order stay apart for colour-blind readers, but
 * not all eight from each other, so a chart names each colour in a legend that can hide groups.
 * A colour follows its group: hiding a group never repaints the others. Groups past the eighth
 * share `--series-other`.
 */
export const SERIES_COLORS = Array.from({ length: 8 }, (_, index) => `var(--series-${index + 1})`);
export const OTHER_COLOR = 'var(--series-other)';

export interface ColorGroup { key: string; label: string; color: string; count: number }

/**
 * Colour groups for a set of keys, in the order given (a fixed order such as classes A to Z, or
 * the largest groups first). Keys past the eighth fold into one shared colour.
 */
export function colorGroups(order: readonly string[], counts: ReadonlyMap<string, number>, label = (key: string) => key): ColorGroup[] {
  return order.map((key, index) => ({
    key, label: label(key), color: SERIES_COLORS[index] ?? OTHER_COLOR, count: counts.get(key) ?? 0,
  }));
}

/** The legend's entries: groups past the eighth share one Other entry, as they share its colour. */
export function legendGroups(groups: readonly ColorGroup[], other: string): (ColorGroup & { members: string[] })[] {
  const named = groups.filter(group => group.color !== OTHER_COLOR).map(group => ({ ...group, members: [group.key] }));
  const rest = groups.filter(group => group.color === OTHER_COLOR);
  return rest.length ? [...named, { key: '', label: other, color: OTHER_COLOR, count: rest.reduce((sum, group) => sum + group.count, 0),
    members: rest.map(group => group.key) }] : named;
}

export function countBy<T>(items: readonly T[], key: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** Hidden colour groups from the address: keys joined by commas, each encoded. */
export function readKeys(value: string): ReadonlySet<string> {
  return new Set(value.split(',').filter(Boolean).flatMap(key => {
    try { return [decodeURIComponent(key)]; } catch { return []; }
  }));
}

export function writeKeys(keys: Iterable<string>) {
  return [...keys].map(encodeURIComponent).join(',');
}

type XY = { x: number; y: number };

function median(sorted: readonly number[]) {
  const middle = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * A rolling median: the median y of the points within a window either side of evenly spaced
 * places along x. Places are taken on the x axis's own scale (forward, such as a log scale's),
 * so the window is the same width wherever it sits on the plot. A window with fewer than three
 * points leaves a gap in the line, and fewer than six points make no line at all. Many points
 * on one x, such as the operators of launch day, give one place, not a vertical zigzag.
 */
export function rollingMedian(points: readonly XY[], forward: (value: number) => number = value => value,
  inverse: (position: number) => number = value => value, steps = 48): XY[][] {
  if (points.length < 6) return [];
  const sorted = points.map(point => ({ at: forward(point.x), y: point.y })).sort((a, b) => a.at - b.at);
  const first = sorted[0].at, last = sorted[sorted.length - 1].at;
  if (!(last > first)) return [];
  const half = (last - first) / 10;
  const runs: XY[][] = [];
  let run: XY[] = [];
  let low = 0, high = 0;
  for (let step = 0; step <= steps; step++) {
    const at = first + (last - first) * step / steps;
    while (low < sorted.length && sorted[low].at < at - half) low++;
    while (high < sorted.length && sorted[high].at <= at + half) high++;
    const window = sorted.slice(low, high);
    if (window.length < 3) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run.push({ x: inverse(at), y: median(window.map(point => point.y).sort((a, b) => a - b)) });
  }
  if (run.length) runs.push(run);
  return runs.filter(line => line.length > 1);
}

export interface BoxStats {
  /** The lowest and highest values within 1.5 interquartile ranges of the box. */
  low: number;
  high: number;
  q1: number;
  median: number;
  q3: number;
  count: number;
}

/** Linear-interpolated quantile of sorted values. */
function quantile(sorted: readonly number[], q: number) {
  const at = (sorted.length - 1) * q;
  const below = Math.floor(at);
  return sorted[below] + (sorted[Math.ceil(at)] - sorted[below]) * (at - below);
}

/**
 * A box plot's numbers. Quartiles are taken on the axis's own scale (forward, such as a log
 * scale's), so the box and whiskers look the same as the points they summarise, then mapped back.
 */
export function boxStats(values: readonly number[], forward: (value: number) => number = value => value,
  inverse: (position: number) => number = value => value): BoxStats | undefined {
  if (!values.length) return undefined;
  const scaled = values.map(forward).sort((a, b) => a - b);
  const q1 = quantile(scaled, 0.25), q3 = quantile(scaled, 0.75);
  const reach = (q3 - q1) * 1.5;
  const inside = scaled.filter(value => value >= q1 - reach && value <= q3 + reach);
  return {
    low: inverse(inside[0]), high: inverse(inside[inside.length - 1]),
    q1: inverse(q1), median: inverse(quantile(scaled, 0.5)), q3: inverse(q3), count: values.length,
  };
}

/**
 * Where a point sits across its group's column, from -1 to 1, the same on every render: a
 * hash of its id. The chart spreads a group's points across part of the column with it.
 */
export function spread(id: string) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) / 0xffffffff) * 2 - 1;
}
