import type { TableRewardGroup } from '@/lib/events/tableRewards';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import { parseGameRangeDays } from '@/lib/schedule/gameWindow';
import { PREDICTED_GAP_DAYS } from '@/lib/schedule/predictedGap';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { parseInstant, serverCalendarTime, serverDayBoundary } from '@/lib/time/servers.mjs';
import type { PackOffer } from './paidPacks';

// Matched CN and Global shop tiers (yuan to US cents), never an exchange rate.
// IDs are from https://backend.yituliu.cn/item/v5/store/pack. Global examples
// use the product IDs in event-rewards.json, the standing shop, or historic
// event comparisons at https://ironcarrotarchives.com/guides/shop-packs/.
const tiers = new Map<number, number>([
  [6, 99],      // 2265469104211000 — Deterministic Chaos singles, GP_Once_461
  [12, 199],    // 2260178176161000 — Magic Guardian, GP_Once_459
  [30, 499],    // 1615960758740129 — Monthly Card
  [45, 699],    // 2047739065731000 — Duck Lord's Change Purse
  [58, 899],    // 2265471188031000 — Deterministic Chaos bundle, GP_Once_462
  [68, 999],    // 2265473290111000 — Genetic Genesis, GP_Once_464
  [78, 1199],   // 2260177704341000 — Genuine Friendship, GP_Once_460
  [98, 1499],   // 2265474448541000 — Comprehensive Skill Training, GP_Once_468
  [128, 1999],  // 2209230698021000 — Advanced Special Training
  [168, 2599],  // 1615960758740123 — Monthly Headhunting Pack
  [198, 2999],  // 2047755661221000 — Thank-You Celebration Combat Kit
  [328, 4999],  // 2047753446761000 — Thank-You Celebration Pack
]);
export function predictedUsdCents(yuan: number): number | undefined {
  return tiers.get(yuan);
}

type RegionalPack = PackOffer & {
  priceCny?: number;
  priceOriginitePrime?: number;
  cnSale?: { name: string; start: string };
};

// The schedule moves as announcements arrive. The source sale key does not.
function forecastKey(pack: { name: string; start?: string }) {
  const opening = parseInstant(pack.start);
  return opening ? 'forecast/' + +opening + '/' + pack.name : undefined;
}
export interface EventOffer {
  pack: RegionalPack;
  source: string;
  forecastId?: string;
  previousIds?: string[];
}

const calendarDay = (date: Date, region: 'en' | 'cn') =>
  Date.parse(serverCalendarTime(date, region).toISOString().slice(0, 10));

// Same calendar convention as projected login rewards. A later wave can start
// after opening day, and the sale can continue after the stages close.
function projectedWindow(event: ScheduleEvent, pack: PackOffer) {
  const opening = eventCalendarWindow(event.global, event.cn, PREDICTED_GAP_DAYS);
  const day = parseGameRangeDays(event.cn.dateRange)?.start;
  const from = parseInstant(pack.start), to = parseInstant(pack.end);
  if (!day || !opening || !from || !to || to <= from) return;
  const cnDay = Date.UTC(day.year, day.month - 1, day.day);
  const offset = calendarDay(opening.start, 'en') - cnDay;
  const first = calendarDay(from, 'cn');
  const start = first === cnDay ? +opening.start : serverDayBoundary(first + offset, 'en', 'reset');
  const end = serverDayBoundary(calendarDay(to, 'cn') + offset, 'en', 'reset');
  if (end > start) return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

function signature(pack: PackOffer) {
  return JSON.stringify(pack.contents.map(({ name, count }) => [name, count]).sort());
}

/** Never offer CN and Global editions of an event together. A translated
 * listing can inherit a saved quantity only when its full contents are unique. */
export function eventOffers(groups: TableRewardGroup[], event?: ScheduleEvent): EventOffer[] {
  const confirmed: EventOffer[] = [];
  const forecasts = new Map<string, EventOffer>();
  for (const { kind, inherited, region, source, packs } of groups) {
    if (kind !== 'packs' || inherited) continue;
    for (const pack of (packs ?? []) as RegionalPack[]) {
      if (region === 'Global') {
        const id = pack.cnSale && forecastKey(pack.cnSale);
        confirmed.push({ pack, source, ...(id ? { previousIds: [id] } : {}) });
      } else if (region === 'CN' && !pack.priceOriginitePrime && pack.priceCny !== 0 && pack.priceUsdCents !== 0) {
        const forecastId = forecastKey(pack);
        if (!forecastId) continue;
        forecasts.set(forecastId, { pack, source, forecastId });
      }
    }
  }
  if (!forecasts.size) return confirmed;
  const cn = [...forecasts.values()];
  if (confirmed.length) {
    for (const { pack, forecastId } of cn) {
      let matches = confirmed.filter(row => row.pack.name === pack.name);
      if (!matches.length && pack.contents.length) {
        const contents = signature(pack);
        if (cn.filter(row => signature(row.pack) === contents).length !== 1) continue;
        matches = confirmed.filter(row => signature(row.pack) === contents);
      }
      if (forecastId && matches.length === 1 && !matches[0].previousIds) matches[0].previousIds = [forecastId];
    }
    return confirmed;
  }
  if (!event) return [];
  return cn.flatMap(row => {
    const dates = projectedWindow(event, row.pack);
    if (!dates) return [];
    const priceUsdCents = predictedUsdCents(row.pack.priceCny ?? 0);
    return [{ ...row, pack: { ...row.pack, ...dates, priceUsdCents } }];
  });
}
