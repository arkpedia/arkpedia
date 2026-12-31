import { loadRelease, readPageProps } from '@/lib/content/release';
import { getCelebrationBannerDates } from '@/lib/gacha/limitedBannerType';
import { limitedScheduleLookup } from '@/lib/gacha/limitedSchedule';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { resolveOperatorDebut } from './operatorReleaseSchedule';
import type { Operator, RosterOperator } from './operatorTypes';
import { resolvedRosterForecasts } from './rosterReleaseForecast';

export function resolveRosterDebuts(operators: readonly RosterOperator[], schedule: Parameters<typeof resolveOperatorDebut>[1],
  acquisition: readonly RosterOperator[] = []) {
  const sources = new Map(acquisition.map(op => [op.name, op.howToObtain]));
  return operators.map(op => {
    const howToObtain = op.howToObtain ?? sources.get(op.name);
    if (!howToObtain || op.howToObtain) return resolveOperatorDebut(op, schedule);
    // Keep the roster compact. The detail record supplies the unlock location
    // even for an operator whose note only names the shop currency.
    const resolved = resolveOperatorDebut({ ...op, howToObtain }, schedule);
    return { ...resolved, howToObtain: op.howToObtain };
  });
}

/** Only bridge older payloads. Never mix the deployment's roster, banner
 * forecasts or regional windows into the reader's published revision. */
export async function withReleasedRoster<P extends { operators: RosterOperator[]; sharedBannerWindows?: boolean }>(props: P) {
  const { sharedBannerWindows, ...page } = props;
  if (sharedBannerWindows) return page;
  const release = await loadRelease();
  const id = (props as { __contentRelease?: { release: string } }).__contentRelease?.release;
  if (!release || release.context.release !== id) return page;
  const [schedule, acquisition] = await Promise.all([
    readReleasedSchedule(props, release),
    page.operators.some(op => !op.howToObtain && op.obtain?.welfare) ? readPageProps(release, '/obtain-method') : null,
  ]);
  if (!schedule) return page;
  const operators = resolveRosterDebuts(page.operators, schedule, acquisition?.operators as RosterOperator[] | undefined);
  const forecasts = resolvedRosterForecasts(operators, schedule.banners, schedule.eventRows);
  return {
    ...page,
    operators: operators.map(op => {
      const { releaseForecast: _previous, ...row } = op as RosterOperator & { releaseForecast?: string };
      return forecasts[row.name] ? { ...row, releaseForecast: forecasts[row.name] } : row;
    }),
    limitedBannerInfo: limitedScheduleLookup(schedule.banners),
    celebrationBannerDates: getCelebrationBannerDates(schedule.banners),
  };
}

export async function withReleasedDebut<P extends { operator: Operator; sharedBannerWindows?: boolean }>(props: P) {
  const { sharedBannerWindows, ...page } = props;
  const schedule = !sharedBannerWindows && await readReleasedSchedule(props);
  return schedule ? { ...page, operator: resolveOperatorDebut(page.operator, schedule) } : page;
}
