import { getCanonicalSchedule, resolveScheduleBanners } from '@/lib/schedule/canonicalServer';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { parseBannerDate } from '@/lib/gacha/realGachaBanners';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import { normalizeEventName } from './operatorReleaseSchedule';
import type { RosterOperator } from './operatorTypes';

type ForecastOperator = Pick<RosterOperator, 'name' | 'isFuture' | 'releaseAt' | 'releaseEstimate' | 'releaseTiming' | 'obtain'>;

/**
 * When the roster's Show CN expects each unreleased operator on Global, for an operator with no
 * Global date of its own on record: the earliest Global start the calendar forecasts for a
 * headhunting banner featuring it, or for the event that gives it away (its welfare note). The
 * same forecasts the Headhunting simulator and the Schedule show, CN date plus the usual gap
 * where nothing better is known. Name → ISO instant; operators with no forecast are left out.
 */
export function rosterReleaseForecasts(
  operators: readonly ForecastOperator[],
  banners: readonly HeadhuntingBanner[],
  calendar = getCanonicalSchedule().calendar,
): Record<string, string> {
  return resolvedRosterForecasts(operators, resolveScheduleBanners(banners, undefined, calendar), calendar);
}

export function resolvedRosterForecasts(
  operators: readonly ForecastOperator[],
  banners: readonly HeadhuntingBanner[],
  calendar: readonly { name: string; start: Date | number }[],
): Record<string, string> {
  // A CN projection on the operator is the calendar's day, not an independent
  // Global date. Keep the matching opening instant for Show CN's sort.
  const wanted = new Map(operators.filter(op => op.isFuture && !op.releaseAt && (!op.releaseEstimate || op.releaseTiming === 'cn-estimate'))
    .map(op => [op.name, op.releaseEstimate]));
  if (!wanted.size) return {};
  const earliest = new Map<string, number>();
  const offer = (name: string, at: number | undefined) => {
    if (at === undefined || !Number.isFinite(at)) return;
    const projectedDay = wanted.get(name);
    if (projectedDay && projectedDay !== serverCalendarTime(new Date(at), 'en').toISOString().slice(0, 10)) return;
    const known = earliest.get(name);
    if (known === undefined || at < known) earliest.set(name, at);
  };
  for (const banner of banners) {
    const at = parseBannerDate(banner)?.getTime();
    for (const name of [...(banner.six_stars ?? []), ...(banner.five_stars ?? []), ...(banner.four_stars ?? [])]) {
      if (wanted.has(name)) offer(name, at);
    }
  }
  const events = new Map(calendar.map(event => [normalizeEventName(event.name), +event.start]));
  for (const op of operators) {
    const note = op.obtain?.welfare?.note;
    if (wanted.has(op.name) && note) offer(op.name, events.get(normalizeEventName(note)));
  }
  return Object.fromEntries([...earliest].map(([name, at]) => [name, new Date(at).toISOString()]));
}
