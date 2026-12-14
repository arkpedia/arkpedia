import { eventReleaseTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { parseGameRangeDays, type GameDay } from './gameWindow';

/** Used when too few events have both a CN and a confirmed Global date to measure the gap. */
export const FALLBACK_GAP_DAYS = 175;
/** How many of the latest confirmed CN→Global pairs the gap is measured over. */
export const GAP_SAMPLE_SIZE = 10;
/** Fewer confirmed pairs than this, and the fallback is used instead. */
export const GAP_MIN_PAIRS = 5;

interface DatedWindow { dateRange?: string | null; note?: string | null; status?: string; startAt?: string | null; timingSource?: string | null; releaseTiming?: ReleaseTiming }
export interface GapEvent { modeId?: string; cn?: DatedWindow | null; global?: DatedWindow | null }

const dayNumber = ({ year, month, day }: GameDay) => Date.UTC(year, month - 1, day) / 86_400_000;

/**
 * Days Global trails CN, for events that only have a CN date so far: the median of the
 * GAP_SAMPLE_SIZE latest gaps (by Global start) between an event's CN start and its
 * confirmed or datamined Global start. Global has closed the gap over time (about 185 days
 * in 2022, about 162 in 2026), so a fixed figure drifts; a recent median follows it and
 * ignores the odd rerun or crossover Global moved. A backtest over 2023-2026 halved the mean
 * error of the old fixed 175 days. Estimated Global windows never count: they are guesses.
 */
export function localizationGapDays(events: readonly GapEvent[]): number {
  const pairs: { globalStart: number; gap: number }[] = [];
  for (const event of events) {
    if (event.modeId || !event.global?.dateRange || !event.cn?.dateRange) continue;
    const timing = eventReleaseTiming(event.global, true);
    if (timing !== 'confirmed' && timing !== 'datamined') continue;
    const cn = parseGameRangeDays(event.cn.dateRange);
    const global = parseGameRangeDays(event.global.dateRange);
    if (!cn || !global) continue;
    const gap = dayNumber(global.start) - dayNumber(cn.start);
    if (gap > 0) pairs.push({ globalStart: dayNumber(global.start), gap });
  }
  if (pairs.length < GAP_MIN_PAIRS) return FALLBACK_GAP_DAYS;
  const recent = pairs.sort((a, b) => a.globalStart - b.globalStart).slice(-GAP_SAMPLE_SIZE).map(pair => pair.gap).sort((a, b) => a - b);
  const middle = recent.length >> 1;
  return Math.round(recent.length % 2 ? recent[middle] : (recent[middle - 1] + recent[middle]) / 2);
}
