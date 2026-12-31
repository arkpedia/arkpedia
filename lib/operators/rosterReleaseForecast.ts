import { getCanonicalSchedule, resolveScheduleBanners } from '@/lib/schedule/canonicalServer';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { parseBannerDate } from '@/lib/gacha/realGachaBanners';
import { normalizeEventName } from './operatorReleaseSchedule';
import type { RosterOperator } from './operatorTypes';

type ForecastOperator = Pick<RosterOperator, 'name' | 'isFuture' | 'releaseAt' | 'releaseEstimate' | 'obtain'>;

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
  const wanted = new Set(operators.filter(op => op.isFuture && !op.releaseAt && !op.releaseEstimate).map(op => op.name));
  if (!wanted.size) return {};
  const earliest = new Map<string, number>();
  const offer = (name: string, at: number | undefined) => {
    if (at === undefined || !Number.isFinite(at)) return;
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
