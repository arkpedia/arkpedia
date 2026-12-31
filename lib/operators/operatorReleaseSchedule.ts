import { getCanonicalSchedule } from '@/lib/schedule/canonicalServer';
import { parseGameWindow } from '@/lib/schedule/gameWindow';
import { plannerBannerTiming } from '@/lib/gacha/bannerTimingLabel';
import { eventReleaseTiming, isReleaseEstimate, sourcedTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import type { Operator } from './operatorTypes';

interface TimedEvent {
  name: string;
  global?: { startAt?: string | null; endAt?: string | null; dateRange?: string | null; note?: string | null; timingSource?: string; status?: string; releaseTiming?: ReleaseTiming } | null;
  cn?: { dateRange?: string | null } | null;
}

interface ReleaseBanner {
  name?: string;
  linked_event?: string | null;
  global_window?: { startAt?: string; endAt?: string; timingSource?: string } | null;
  globalScheduleStatus?: 'datamined' | 'announced';
  global_date?: string | null;
  cn_date?: string | null;
  global_date_estimated?: boolean;
  globalLineupPending?: boolean;
  globalForecastWithdrawn?: boolean;
  pull_type?: string;
  six_stars?: string[];
  five_stars?: string[];
  four_stars?: string[];
}

interface DebutSchedule {
  banners: readonly ReleaseBanner[];
  events: readonly TimedEvent[];
}

export function normalizeEventName(value: string): string {
  return value.toLowerCase().replace(/\[[^\]]*\]/g, '').replace(/\brerun\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

type DebutOperator = Pick<Operator, 'name' | 'characterInfo' | 'howToObtain' | 'releaseTiming' | 'releaseEvidence' | 'isFuture' | 'releaseAt' | 'releaseEstimate'> & { obtain?: { welfare?: { note: string } } };
type Debut = { startAt: string; availableUntil: string | null; releaseTiming: 'datamined' | 'confirmed' };
type Forecast = { releaseEstimate: string; releaseTiming: ReleaseTiming };

function recordedReleaseDay(operator: DebutOperator): number | null {
  const raw = operator.releaseEstimate || operator.characterInfo?.['Release Date']?.trim() || operator.releaseAt?.slice(0, 10);
  const match = raw?.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  return match ? Date.UTC(+match[1], +match[2] - 1, +match[3]) : null;
}

const day = (date: Date) => serverCalendarTime(date, 'en').toISOString().slice(0, 10);
const exact = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value)) ? value : null;

function indexDebuts({ banners, events }: DebutSchedule) {
  const byEvent = new Map<string, TimedEvent>();
  const byName = new Map<string, ReleaseBanner[]>();
  for (const event of events) {
    if (!/\brerun\b/i.test(event.name)) byEvent.set(normalizeEventName(event.name), event);
  }
  for (const banner of banners) {
    if (banner.globalLineupPending || banner.globalForecastWithdrawn || /\brerun\b/i.test(banner.name ?? '')) continue;
    if (banner.pull_type && banner.pull_type !== 'featured' && banner.pull_type !== 'limited') continue;
    for (const name of [...(banner.six_stars ?? []), ...(banner.five_stars ?? []), ...(banner.four_stars ?? [])]) {
      byName.set(name, [...(byName.get(name) ?? []), banner]);
    }
  }
  // The opening roster predates its first featured rate-ups. Anchor launch
  // to the first Standard pool of this release, including date-only exports.
  const firstPool = banners.find(b => b.name === 'Standard Pool #01 (Global)');
  const launch = firstPool && parseGameWindow(firstPool.global_date, firstPool.global_window ?? {}, 'en', true);
  return { byName, byEvent, launchDay: launch && Date.parse(day(launch.start)) };
}

const indexes = new WeakMap<DebutSchedule, ReturnType<typeof indexDebuts>>();

/** Use only the supplied revision. A prior release date guards against old
 * rate-ups; an undated CN-only record can follow its debut banner too.
 * A banner closes independently of the event stages and their shop. */
function operatorWindows(op: DebutOperator, schedule: DebutSchedule): { debut?: Debut; forecast?: Forecast } {
  let index = indexes.get(schedule);
  if (!index) indexes.set(schedule, index = indexDebuts(schedule));
  const recorded = recordedReleaseDay(op);
  if (recorded !== null && recorded === index.launchDay && !op.releaseEstimate) return {};
  const near = (at: string) => recorded === null ? op.isFuture === true : Math.abs(Date.parse(at) - recorded) <= 45 * 86_400_000;
  const debuts: Debut[] = [], forecasts: Forecast[] = [];
  function offer(location?: string | null, banner?: ReleaseBanner) {
    const event = location ? index?.byEvent.get(normalizeEventName(location)) : undefined;
    const global = event?.global;
    const eventTiming = global && eventReleaseTiming(global, !!event?.cn?.dateRange);
    const bannerTiming = banner && plannerBannerTiming(banner);
    const pool = banner && parseGameWindow(banner.global_date, banner.global_window ?? {});
    const bannerStart = bannerTiming && !isReleaseEstimate(bannerTiming) && exact(banner?.global_window?.startAt);
    const eventStart = eventTiming && !isReleaseEstimate(eventTiming) && exact(global?.startAt);
    const startAt = bannerStart || eventStart;
    if (startAt && near(startAt)) {
      const timing = bannerStart ? bannerTiming : eventTiming;
      const availableUntil = pool && day(pool.start) === day(new Date(startAt)) ? pool.end.toISOString() : exact(global?.endAt);
      debuts.push({ startAt, availableUntil, releaseTiming: timing === 'datamined' ? 'datamined' : 'confirmed' });
      return;
    }
    const estimate = pool ?? parseGameWindow(global?.dateRange);
    const releaseTiming = pool && banner?.global_date_estimated ? bannerTiming : eventTiming;
    if (estimate && releaseTiming && isReleaseEstimate(releaseTiming) && near(estimate.start.toISOString())) {
      forecasts.push({ releaseEstimate: day(estimate.start), releaseTiming });
    }
  }
  for (const banner of index.byName.get(op.name) ?? []) offer(banner.linked_event, banner);
  const welfare = typeof op.howToObtain === 'object' && op.howToObtain ? op.howToObtain.Welfare : null;
  const unlockLocation = typeof welfare === 'object' && welfare ? welfare['Unlock Location'] : op.obtain?.welfare?.note;
  if (unlockLocation) offer(unlockLocation);
  return {
    debut: debuts.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0],
    forecast: forecasts.sort((a, b) => a.releaseEstimate.localeCompare(b.releaseEstimate))[0],
  };
}

type DebutFields = 'releaseAt' | 'releaseEstimate' | 'releaseTiming' | 'availableUntil' | 'characterInfo' | 'isFuture';
type ResolvedOperator<T> = Omit<T, DebutFields> & Pick<Operator, DebutFields>;

export function resolveOperatorDebut<T extends DebutOperator>(op: T, schedule: DebutSchedule = getCanonicalSchedule()): ResolvedOperator<T> {
  if (op.releaseAt && op.releaseTiming === 'confirmed') return op;
  const { debut, forecast } = operatorWindows(op, schedule);
  if (debut) {
    const resolved: ResolvedOperator<T> = { ...op, releaseAt: debut.startAt, releaseTiming: debut.releaseTiming,
      ...(debut.availableUntil ? { availableUntil: debut.availableUntil } : {}),
      characterInfo: { ...op.characterInfo, 'Release Date': day(new Date(debut.startAt)).replace(/-/g, '/') } };
    delete resolved.releaseEstimate;
    return resolved;
  }
  if (op.releaseAt) return op.releaseEvidence ? { ...op, releaseTiming: sourcedTiming(op.releaseEvidence) } : op;
  if (!forecast || (op.releaseEstimate && op.releaseEstimate !== forecast.releaseEstimate)) return op;
  return { ...op, ...forecast, isFuture: true, characterInfo: { ...op.characterInfo, 'Release Date': '' } };
}
