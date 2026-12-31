import { isOperatorReleased, type ReleaseOperator } from '@/lib/operators/operatorAvailability';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';
import { plannerBannerTiming } from './bannerTimingLabel';
import type { HeadhuntingBanner } from './headhuntingBanners';
import { classifyLimitedBanner, getLimitedBannerInfoLookup, type LimitedAppearances, type LimitedBannerType, type LimitedOperatorInfo } from './limitedBannerType';
import { dateStringValue, daysUntil, limitedBannerSplit, limitedOperatorNote, nextOccurrenceOf, type LimitedNote } from './limitedRerunNotes';

interface ScheduleDetails {
  timing?: Record<string, ReleaseTiming>;
  seriesDates?: string[];
}
export type ScheduledLimitedNote = LimitedNote & { releaseTiming?: ReleaseTiming };

/** Enrich the shared appearance list with evidence from this release's resolved banners. */
export function limitedScheduleLookup(banners: readonly HeadhuntingBanner[]) {
  const limited = banners.filter(b => b.pull_type === 'limited' && !b.globalForecastWithdrawn);
  const lookup: Record<string, LimitedAppearances & ScheduleDetails> = getLimitedBannerInfoLookup(limited);
  const series = new Map<LimitedBannerType, Set<string>>();
  const seen = new Set<string>();
  for (const banner of limited) {
    const date = banner.global_date?.match(/^\d{4}\/\d{1,2}\/\d{1,2}/)?.[0];
    if (!date) continue;
    const type = classifyLimitedBanner(banner);
    if ((!banner.timingServer || banner.timingServer === 'en') && (type === 'Festival' || type === 'Carnival')) {
      const dates = series.get(type) ?? new Set<string>();
      series.set(type, dates.add(date));
    }
    const timing = plannerBannerTiming(banner);
    for (const name of Object.keys(getLimitedBannerInfoLookup([banner]))) {
      // The shared lookup records the first occurrence of each appearance.
      const key = `${date}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (timing !== 'confirmed') (lookup[name].timing ??= {})[date] = timing;
    }
  }
  for (const [type, dates] of series) {
    const sorted = [...dates].sort((a, b) => dateStringValue(a) - dateStringValue(b));
    for (const entry of Object.values(lookup)) if (entry.type === type) entry.seriesDates = sorted;
  }
  return lookup;
}

export function scheduledLimitedNote(
  op: ReleaseOperator, info: (LimitedOperatorInfo & ScheduleDetails) | undefined,
  celebrationDates: string[], now: number,
): ScheduledLimitedNote | null {
  if (!info) return null;
  const split = limitedBannerSplit(info, now);
  const { type, nextScheduledDate } = split;
  if (nextScheduledDate) {
    const note = limitedOperatorNote(op, split, celebrationDates, now);
    const releaseTiming = !isOperatorReleased(op, now) && op.releaseTiming ? op.releaseTiming : info.timing?.[nextScheduledDate];
    return note && releaseTiming ? { ...note, releaseTiming } : note;
  }
  // An expired forecast does not prove a debut took place.
  if (!isOperatorReleased(op, now) && (op.releaseEstimate || op.releaseAt)) return { type };

  // Prefer known openings. Beyond the published calendar project the last
  // series date forward one year, retaining the shared fallback for old exports.
  if ((type === 'Festival' || type === 'Carnival') && info.seriesDates?.length) {
    const opening = info.seriesDates.find(date => daysUntil(date, now) > 0);
    const [, month, day] = info.seriesDates[info.seriesDates.length - 1].split('/').map(Number);
    return { type, until: { kind: 'nextRerun', days: daysUntil(opening ?? nextOccurrenceOf(month, day, now), now) } };
  }
  return limitedOperatorNote(op, split, celebrationDates, now);
}
