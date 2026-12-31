import { serverDay, type GameServer } from './servers.mjs';
import { REGIONAL_MATERIAL } from '@/lib/i18n/regionalMaterial';
import type { GameWindowTimes } from '@/lib/schedule/gameWindow';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { UpcomingBanner, PullEventReward } from '@/lib/pulls/pulls';
import type { StageModeCard } from '@/lib/stages/stageTypes';
import type { SkinWindow } from '@/lib/skins/skinAvailability';
import type { SkinCollection } from '@/lib/pulls/skinCollections';
import type { PlannedSkin } from '@/lib/pulls/skins';
import { SERVER_TIME, serverWeekday } from './servers.mjs';
import { eventReleaseTiming, isReleaseEstimate, preferRegionalWindow as preferImportedWindow, sourcedTiming, type TimingEvidence } from './releaseTiming';

// Preserve a reviewed Global correction when another regional record is
// merely confirmed. Only a new explicit announcement outranks it.
export function preferRegionalWindow(global: TimingEvidence, regional: TimingEvidence, server: string): boolean {
  if (server === 'en' && global.startAt && (global.status || global.timingSource) && sourcedTiming(global) === 'confirmed') {
    return global.status !== 'announced' && regional.status === 'announced';
  }
  return preferImportedWindow(global, regional, server);
}

export interface RegionalWindow extends GameWindowTimes {
  startAt: string; endAt: string; timingSource: string;
  activityId?: string; poolId?: string; releaseDate?: string; modeId?: string; localName?: string; status?: string;
  /** The server's own key art for the event or banner, from its in-game board (or KR's official site
   *  headline): the address on the official host and the hash the poller recorded
   *  (scripts/sync/regional-board.mjs). JP and KR only. */
  art?: { url: string; sha1: string; path?: string };
}
/** Independent facts about one client pool. Older snapshots have dates only. */
export interface RegionalBannerWindow extends RegionalWindow {
  lineup?: {
    six_stars: string[]; five_stars: string[]; four_stars: string[]; rate_up_six_stars: string[];
    lineupSource: 'client' | 'announcement' | 'archive'; source?: string;
  } | null;
  approximate?: boolean;
  ruleType?: string;
  freeDaily?: number;
  freeTicket?: number;
  freeTicketSchedule?: UpcomingBanner['freeTicketSchedule'];
}
export interface RegionalSchedule {
  sources: Record<string, string>;
  farming?: import('@/lib/farming/eventFarming').EventFarmingDrop[];
  rewardWindows?: Record<string, RegionalWindow>;
  activities?: Record<string, RegionalWindow>;
  events?: Record<string, RegionalWindow>;
  /** Event articles can also cover permanent modes without a timed window. */
  newsSource?: Record<string, string>;
  banners?: Record<string, RegionalBannerWindow>;
  standardAdditions?: Record<string, string>;
  contents?: Record<string, number[]>;
  weekly?: Record<string, number[]>;
  forceOpen?: (RegionalWindow & { contentIds: string[] })[];
  annihilation?: { stageId: string; slug: string; contentId: string | null; start: number; end: number }[];
  sss?: { id: string; number: number; name: string; start: number; end: number; contentIds: string[]; replicated: string[] }[];
  skinWindows?: SkinWindow[];
  skinReleases?: Record<string, { at: string; localName: string | null; timingSource: string }>;
  releases?: Record<string, number>;
}
export interface RegionalSchedules { version: 1; servers: Partial<Record<GameServer, RegionalSchedule>> }

interface RegionalSelection {
  events?: readonly string[];
  banners?: readonly string[];
  rewardIds?: readonly string[];
  skinReleases?: readonly string[];
  shops?: readonly SkinCollection[]; sales?: RegionalSchedules;
}

/** Select the page's rows on every server. An omitted list keeps the whole field,
 *  while an empty one drops all its rows. The shared release table stays intact. */
export function regionalScheduleSlice(table: RegionalSchedules, keep: RegionalSelection): RegionalSchedules {
  const pick = <T,>(rows: Record<string, T> | undefined, names: readonly string[]) =>
    rows ? Object.fromEntries(names.filter(name => Object.hasOwn(rows, name)).map(name => [name, rows[name]])) : rows;
  const shopSales = (server: string, schedule: RegionalSchedule) => {
    if (!keep.shops) return {};
    const inventory = keep.sales?.servers[server as GameServer] ?? schedule;
    const matches = keep.shops.map(shop => collectionSale(shop, inventory)).filter((sale): sale is SkinWindow => !!sale);
    return { skinWindows: [...new Set(matches)] };
  };
  return { ...table, servers: Object.fromEntries(Object.entries(table.servers ?? {}).map(([server, schedule]) => [server, schedule && {
    ...schedule,
    ...shopSales(server, schedule),
    ...(schedule.newsSource && keep.events ? { newsSource: pick(schedule.newsSource, keep.events) } : {}),
    ...(schedule.events && keep.events ? { events: pick(schedule.events, keep.events) } : {}),
    ...(schedule.banners && keep.banners ? { banners: pick(schedule.banners, keep.banners) } : {}),
    ...(schedule.rewardWindows && keep.rewardIds ? { rewardWindows: pick(schedule.rewardWindows, keep.rewardIds) } : {}),
    ...(schedule.skinReleases && keep.skinReleases ? { skinReleases: pick(schedule.skinReleases, keep.skinReleases) } : {}),
  }])) as RegionalSchedules['servers'] };
}
/** The table without the importer's source index and each window's `timingSource`: the provenance link to the game's own table,
 *  kept for the content run and the schedule's CN rows. Official banner notice links stay in this
 *  table. On the home page it was 1,450 raw.githubusercontent.com links, 250 kB of the 720 kB
 *  table (2026-10-27). Clock-free, so it can run per request on a release's table. Every
 *  server's rows stay: JP and KR read their own windows from the same shape. */
export function stripRegionalTimingSources(table: RegionalSchedules): RegionalSchedules {
  const windows = <T extends { timingSource?: string; status?: string }>(rows: Record<string, T> | undefined) =>
    rows && Object.fromEntries(Object.entries(rows).map(([key, { timingSource, ...rest }]) => [key,
      !rest.status && sourcedTiming({ timingSource }) === 'datamined' ? { ...rest, status: 'datamined' } : rest]));
  return { ...table, servers: Object.fromEntries(Object.entries(table.servers ?? {}).map(([server, schedule]) => [server, schedule && {
    ...schedule,
    sources: {},
    ...(schedule.events ? { events: windows(schedule.events) } : {}),
    ...(schedule.banners ? { banners: Object.fromEntries(Object.entries(schedule.banners).map(([name, row]) => {
      const { timingSource, lineup, ...rest } = row;
      const notice = bannerNotice(row);
      const { source: _source, ...operators } = lineup ?? {};
      return [name, { ...rest, ...(!rest.status && sourcedTiming({ timingSource }) === 'datamined' && { status: 'datamined' }),
        ...(notice && { timingSource: notice }), ...(lineup === undefined ? {} : { lineup: lineup ? operators : null }) }];
    })) } : {}),
    ...(schedule.activities ? { activities: windows(schedule.activities) } : {}),
    ...(schedule.rewardWindows ? { rewardWindows: windows(schedule.rewardWindows) } : {}),
    ...(schedule.skinReleases ? { skinReleases: windows(schedule.skinReleases) } : {}),
    ...(schedule.forceOpen ? { forceOpen: schedule.forceOpen.map(({ timingSource: _source, ...rest }) => rest) } : {}),
  }])) as RegionalSchedules['servers'] } as RegionalSchedules;
}
/** A page's props with its regional table stripped (stripRegionalTimingSources), for a
 *  withContentPage finalize; props without the table pass through. */
export function withLightRegionalTable<P extends object>(props: P, keep?: RegionalSelection): P {
  const tables = (props as P & { __contentTables?: Record<string, unknown> }).__contentTables;
  const table = tables?.['regional-schedules'] as RegionalSchedules | undefined;
  if (!table) return props;
  const selected = keep ? regionalScheduleSlice(table, keep) : table;
  return { ...props, __contentTables: { ...tables, 'regional-schedules': stripRegionalTimingSources(selected) } };
}
export const regionalDate = (instant: string, server: GameServer) => serverDay(Date.parse(instant) / 1000, SERVER_TIME[server].offset).replaceAll('/', '-');
export const regionalRange = (window: RegionalWindow, server: GameServer) => `${regionalDate(window.startAt, server).replaceAll('-', '/')}–${regionalDate(window.endAt, server).replaceAll('-', '/')}`;

/** The art a page shows for an event or a banner on the site's server: that server's own, from its
 *  in-game board, else Global's (`global`, the image repository's). Every picture the regional
 *  helpers below hand out is this one, so a list and the event's own page cannot disagree. */
export function regionalArt(window: RegionalWindow | undefined, global: string | null, server: GameServer): string | null {
  // Global's art on every server until the site has JP/KR languages (lib/i18n/regionalMaterial.ts).
  if (server === 'en' || !REGIONAL_MATERIAL) return global;
  return window?.art?.url ?? global;
}

// Events retain marked forecasts. Banner dates and operators each require local evidence.
const notAnnounced = (server: GameServer) => `Estimated from Global's dates; ${server.toUpperCase()} schedule not announced`;
const isEstimateNote = (note: string | null | undefined) => /estimated|predicted|unannounced|withdrawn/i.test(note ?? '');

export function regionalEvents<T extends ScheduleEvent>(events: readonly T[], schedule: RegionalSchedule | undefined, server: GameServer): T[] {
  return events.filter(event => !event.bannerName || server === 'en' || schedule?.banners?.[event.bannerName]).map(event => {
    const regional = event.bannerName ? schedule?.banners?.[event.bannerName] : schedule?.events?.[event.name];
    const timing = eventReleaseTiming(event.global, !!(event.cn.dateRange || event.cn.releaseDate));
    const time = regional && preferRegionalWindow(event.global, regional, server) ? regional : undefined;
    if (!time && server === 'en') return event;
    const { art: _art, ...localWindow } = time ?? {};
    const dated = !!(event.global.dateRange || event.global.releaseDate);
    const global = time ? { ...localWindow, dateRange: time.modeId && time.releaseDate ? `${time.releaseDate}–${time.releaseDate}` : regionalRange(time, server),
      note: server === 'en' && !isEstimateNote(event.global.note) ? event.global.note : null, releaseTiming: sourcedTiming(time) }
      : dated && !isReleaseEstimate(timing) && !isEstimateNote(event.global.note)
        ? { ...event.global, note: notAnnounced(server), releaseTiming: 'global-fallback' as const } : event.global;
    const poster = event.bannerName && server !== 'en' ? bannerArt(time) : regionalArt(time, event.poster, server);
    return { ...event, global, poster };
  });
}

/** Keep a direct official notice on reader pages, without sending the client
 * table or archive URL for every historical pool. */
export function bannerNotice(window?: RegionalBannerWindow) {
  return [window?.timingSource, window?.lineup?.source].find(url => url &&
    /^https:\/\/(?:www\.arknights\.jp\/news\/|cafe\.naver\.com\/(?:f-e\/cafes\/29703924\/articles|arknightskor)\/|ark-(?:jp-static-online|kr-static-online-1300509597)\.yo-star\.com\/announce\/)/.test(url));
}
export function bannerArt(window?: RegionalWindow): string | null {
  return window?.art?.path ? `/${window.art.path}` : window?.art?.url ?? null;
}

/** Preserve canonical names for historical links and saved goals. A clock without
 * operators stays dated and pending. A missing clock must never reach parseBannerWindow
 * as a CN-only run, or it would reappear in Upcoming and the home carousel. */
export function regionalBanners<T extends HeadhuntingBanner>(banners: readonly T[], schedule: RegionalSchedule | undefined, server: GameServer): T[] {
  if (server === 'en') return [...banners];
  return banners.map(banner => {
    const time = schedule?.banners?.[banner.name];
    const lineup = time?.lineup;
    return {
      ...banner, timingServer: server, globalPoolId: time?.poolId,
      global_date: time ? regionalRange(time, server) : null, global_window: time,
      globalScheduleStatus: time ? time.status === 'announced' ? 'announced' : 'datamined' : undefined,
      global_date_estimated: !!time?.approximate, globalForecastWithdrawn: false, globalLineupPending: false,
      cn_date: null, cn_window: undefined, cnPoolId: undefined, announcedLineup: undefined, announcedOperators: undefined, announcedRates: undefined, announcedBannerName: undefined,
      lineupSource: lineup?.lineupSource === 'archive' ? 'wiki' : lineup?.lineupSource ?? 'pending', banner_image: bannerArt(time),
      six_stars: lineup?.six_stars ?? [], five_stars: lineup?.five_stars ?? [],
      four_stars: lineup?.four_stars ?? [], rate_up_six_stars: lineup?.rate_up_six_stars ?? [],
    };
  });
}
export function regionalPullBanners(banners: readonly UpcomingBanner[], schedule: RegionalSchedule | undefined, server: GameServer): UpcomingBanner[] {
  return banners.flatMap((banner): UpcomingBanner[] => {
    const time = schedule?.banners?.[banner.name];
    if (server === 'en') return [time && !banner.releaseTiming && Date.parse(time.startAt) === Date.parse(banner.startAt ?? '')
      ? { ...banner, releaseTiming: sourcedTiming(time) } : banner];
    if (!time) return [];
    const start = regionalDate(time.startAt, server), end = regionalDate(time.endAt, server);
    const freeDaily = time.freeDaily ?? 0, freeTicket = time.freeTicket ?? 0;
    return [{ ...banner, image: bannerArt(time), startAt: time.startAt, endAt: time.endAt, server, start, end,
      days: (Date.parse(end) - Date.parse(start)) / 86400000, datesEstimated: time.status !== 'announced', releaseTiming: sourcedTiming(time),
      poolId: time.poolId ?? null, ruleType: time.ruleType ?? null, globalLineupPending: !time.lineup,
      sixStars: time.lineup?.six_stars ?? [], alsoRatedUp: time.lineup?.rate_up_six_stars ?? [],
      freeDaily, freeTicket, freePulls: freeDaily + freeTicket, freeTicketSchedule: time.freeTicketSchedule,
    }];
  });
}
export function regionalPullEvents(events: readonly PullEventReward[], schedule: RegionalSchedule | undefined, server: GameServer): PullEventReward[] {
  if (server === 'en') return [...events];
  return events.map(event => {
    const time = (event.event ? schedule?.events?.[event.event] : undefined);
    return time ? { ...event, ...time, releaseTiming: sourcedTiming(time), shopEndAt: time.shopEndAt ?? time.endAt,
      start: regionalDate(time.startAt, server), end: regionalDate(time.endAt, server) }
      : { ...event, releaseTiming: event.releaseTiming && isReleaseEstimate(event.releaseTiming) ? event.releaseTiming : 'global-fallback' };
  });
}
export function regionalCards<T extends Pick<StageModeCard, 'id' | 'start' | 'end'>>(cards: readonly T[], schedule: RegionalSchedule | undefined, server: GameServer): T[] {
  if (server === 'en') return [...cards];
  return cards.map(card => {
    const window = schedule?.contents?.[card.id];
    return window ? { ...card, start: window[0] ?? null, end: window[1] ?? null } : { ...card };
  });
}
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Exact force-open campaigns override the ordinary reset-day rotation, separately per region. */
export function supplyDays(id: string, schedule: RegionalSchedule | undefined, fallback: readonly string[]): string[] {
  return schedule?.weekly?.[id]?.map(day => WEEKDAY_NAMES[day - 1]).filter(Boolean) ?? [...fallback];
}
export function supplyOpen(id: string, now: number, schedule: RegionalSchedule | undefined, server: GameServer, pickedDay?: string): boolean {
  const today = serverWeekday(new Date(now), server);
  if ((!pickedDay || pickedDay === today) && schedule?.forceOpen?.some(window => window.contentIds.includes(id) && Date.parse(window.startAt) <= now && now < Date.parse(window.endAt))) return true;
  return supplyDays(id, schedule, []).includes(pickedDay ?? today);
}

function regionalRewardWindow(
  window: SkinWindow,
  schedule: RegionalSchedule | undefined,
  server: GameServer,
  allWindows?: readonly SkinWindow[],
): SkinWindow {
  if (window.kind !== 'reward') return { ...window };
  if (server === 'en' && !window.estimated) return { ...window };
  const event = schedule?.events?.[window.event];
  if (!event || event.modeId) return { ...window };
  const eventStart = Date.parse(event.startAt);
  const closeIso = window.label === 'Login reward' ? event.endAt : (event.shopEndAt ?? event.endAt);
  const closeMs = Date.parse(closeIso);
  if (!Number.isFinite(eventStart) || !Number.isFinite(closeMs) || eventStart >= closeMs) return { ...window };
  if (server === 'en' && allWindows?.some(other => !other.estimated && other.kind === 'reward'
    && window.skinIds.some(id => other.skinIds.includes(id))
    && Date.parse(other.startAt) < closeMs && Date.parse(other.endAt) > eventStart)) {
    return { ...window };
  }
  const releaseAt = window.skinIds.length === 1 ? schedule?.skinReleases?.[window.skinIds[0]]?.at : undefined;
  const releaseMs = releaseAt ? Date.parse(releaseAt) : NaN;
  const startAt = Number.isFinite(releaseMs) && releaseMs > eventStart && releaseMs < closeMs ? releaseAt! : event.startAt;
  const newRelease = server === 'en'
    ? (Number.isFinite(releaseMs) ? releaseMs >= eventStart - 86_400_000 && releaseMs < closeMs : window.newRelease)
    : window.newRelease;
  return {
    ...window,
    startAt,
    endAt: closeIso,
    estimated: false,
    ...(event.timingSource ? { source: event.timingSource } : {}),
    releaseTiming: sourcedTiming(event),
    newRelease,
  };
}

/** Shop windows need evidence for their own close. A chapter's stage close is not its shop close.
 * Global keeps its catalogue windows and adds the sales its own official posts list (sync-regional-schedules
 * englishNoticeSkinWindows): the anniversary store's new and re-edition outfits, 2026-10-14,
 * were in Global's post but in no catalogue window, so Global's home showed 3 of 28.
 * Event rewards take their server's confirmed event window and any mid-event client release instant
 * from skinReleases (such as Wulfenite / Bouncing Rhythms unlocking in Week 2).
 * JP and KR take Global's list (call them with the 'en' result) and move each window onto the
 * server's own official sale or event reward window where it has one. A window
 * without one keeps Global's dates and flags: marking a confirmed Global sale estimated would
 * take its outfits off "Available now" (computeSkinCountdowns), and the list keeps Global's items. */
export function regionalSkinWindows(windows: readonly SkinWindow[], schedule: RegionalSchedule | undefined, server: GameServer): SkinWindow[] {
  if (server === 'en') {
    const official = schedule?.skinWindows ?? [];
    // The same notice can correct a sale after an earlier release (or a hand-entered
    // confirmation). Replace that outfit's old window, never add two competing clocks.
    const retained = windows.flatMap(window => {
      const skinIds = window.skinIds.filter(id => !official.some(sale => !sale.estimated && sale.kind === window.kind && sale.skinIds.includes(id)
        && ((!!sale.source && sale.source === window.source)
          || (Date.parse(sale.startAt) < Date.parse(window.endAt) && Date.parse(window.startAt) < Date.parse(sale.endAt)))));
      if (!skinIds.length) return [];
      const kept = skinIds.length === window.skinIds.length ? window : { ...window, skinIds };
      return [kept.kind === 'reward' && kept.estimated ? regionalRewardWindow(kept, schedule, 'en', windows) : kept];
    });
    return [...retained, ...official];
  }
  return windows.map(window => {
    const sale = regionalSale(window, schedule);
    if (sale) {
      return { ...window, startAt: sale.startAt, endAt: sale.endAt, estimated: !!sale.estimated, source: sale.source,
        releaseTiming: sale.releaseTiming ?? (sale.estimated ? 'estimated' : sourcedTiming({ timingSource: sale.source })) };
    }
    return window.kind === 'reward' ? regionalRewardWindow(window, schedule, server) : { ...window };
  });
}
function collectionSale(collection: SkinCollection, schedule: RegionalSchedule | undefined) {
  // A CN-projected shop carries calendar days only. Match on inventory and opening day.
  return regionalSale({ kind: 'shop', startAt: collection.startAt ?? `${collection.start}T00:00:00.000Z`,
    endAt: collection.endAt ?? `${collection.end}T00:00:00.000Z`, skinIds: collection.skinIds }, schedule);
}

/** Global's shop collections, each on the server's own sale of its outfits where it has one, else
 *  on Global's dates marked estimated (the planner only labels them). Global itself included: its
 *  collections come from the catalogue (CN's shops, projected), and its own official posts list
 *  the same sales (englishNoticeSkinWindows), so a matched one takes the post's dates and is no
 *  estimate. The anniversary store's returning outfits, 2026-10-14, were "CN-based estimate" in
 *  the planner while Global's post and /skins had them confirmed through 2026-11-11. */
export function regionalSkinCollections(collections: readonly SkinCollection[], schedule: RegionalSchedule | undefined, server: GameServer): SkinCollection[] {
  return collections.map(collection => {
    const sale = collectionSale(collection, schedule);
    if (!sale) return server === 'en' ? { ...collection } : { ...collection, estimated: true };
    return { ...collection, start: regionalDate(sale.startAt, server), end: regionalDate(new Date(Date.parse(sale.endAt) - 1).toISOString(), server),
      startAt: sale.startAt, endAt: sale.endAt, estimated: !!sale.estimated, source: sale.source, sourceRegion: server === 'en' ? 'global' : server };
  });
}

/** Global announcements can introduce a sale with no curated window or CN projection.
 * Share those OP shop entries across the planners before applying each server's dates. */
export function withAnnouncedSkinShops(collections: readonly SkinCollection[], catalogue: readonly PlannedSkin[], schedule: RegionalSchedule | undefined): SkinCollection[] {
  const confirmed = schedule?.skinWindows?.filter(sale => sale.kind === 'shop' && !sale.estimated
    && Date.parse(sale.startAt) < Date.parse(sale.endAt)) ?? [];
  const shops = regionalSkinCollections(collections, schedule, 'en');
  if (!confirmed.length) return shops;
  const paid = new Set(catalogue.filter(skin => skin.op > 0).map(skin => skin.id));

  for (const sale of confirmed) {
    const saleId = `announced / ${sale.event} / ${sale.startAt} / ${sale.endAt} / ${sale.label}`;
    const start = regionalDate(sale.startAt, 'en');
    const end = regionalDate(new Date(Date.parse(sale.endAt) - 1).toISOString(), 'en');
    const skinIds = [...new Set(sale.skinIds)].filter(id => paid.has(id));
    const sameWindow = shops.filter(shop => shop.startAt === sale.startAt && shop.endAt === sale.endAt);
    const missing = skinIds.filter(id => !sameWindow.some(shop => shop.skinIds.includes(id)));
    if (!missing.length) continue;

    const matching = sameWindow.filter(shop => shop.id === saleId || shop.skinIds.some(id => skinIds.includes(id)));
    if (matching.length === 1) {
      const shop = matching[0];
      shops[shops.indexOf(shop)] = {
        ...shop, skinIds: [...shop.skinIds, ...missing],
        featuredIds: sale.newRelease ? [...shop.featuredIds, ...missing] : shop.featuredIds,
      };
    } else {
      shops.push({
        id: saleId,
        name: `${sale.event} · ${sale.label}`,
        start, end, startAt: sale.startAt, endAt: sale.endAt, estimated: false,
        skinIds: missing, featuredIds: sale.newRelease ? missing : [], source: sale.source, sourceRegion: 'global',
        fashionReview: /fashion review/i.test(sale.label),
      });
    }
    // A projection that overlaps the official sale must not offer the same outfit
    // until a later estimated deadline. A separate future rotation stays eligible.
    for (const [index, shop] of shops.entries()) {
      if (!shop.estimated || shop.start > end || shop.end < start) continue;
      shops[index] = {
        ...shop, skinIds: shop.skinIds.filter(id => !missing.includes(id)),
        featuredIds: shop.featuredIds.filter(id => !missing.includes(id)),
      };
    }
  }
  return shops.filter(shop => shop.skinIds.length);
}

const SALE_MATCH_DAYS = 28;
/** The server's own sale of a Global window's outfits: the same kind, opening within four weeks
 *  of it, sharing at least half of the two inventories' outfits (by Jaccard), the best such. JP
 *  names its sales in Japanese and KR in English, so the outfits are the key, not the event's
 *  name; the overlap rule keeps a 196-outfit Fashion Review off a 23-outfit returning shop. */
function regionalSale(window: Pick<SkinWindow, 'kind' | 'startAt' | 'endAt' | 'skinIds'>, schedule: RegionalSchedule | undefined): SkinWindow | undefined {
  const start = Date.parse(window.startAt), ids = new Set(window.skinIds);
  let best: SkinWindow | undefined, bestScore = 0.5, bestDistance = Infinity;
  for (const sale of schedule?.skinWindows ?? []) {
    const distance = Math.abs(Date.parse(sale.startAt) - start);
    if (sale.kind !== window.kind || !(distance <= SALE_MATCH_DAYS * 86_400_000)) continue;
    const saleIds = new Set(sale.skinIds);
    const shared = [...saleIds].filter(id => ids.has(id)).length;
    const score = shared / (ids.size + saleIds.size - shared);
    if (score > bestScore || score === bestScore && distance < bestDistance) {
      best = sale; bestScore = score; bestDistance = distance;
    }
  }
  return best;
}

export function regionalGameEvents<T extends TimingEvidence & { name: string; poster: string | null; dateRange: string; start: string; end: string; shopEndAt?: string }>(events: readonly T[], schedule: RegionalSchedule | undefined, server: GameServer): T[] {
  return events.map(event => {
    const time = schedule?.events?.[event.name];
    if (!time || !preferRegionalWindow(event, time, server)) return { ...event };
    return { ...event, startAt: time.startAt, endAt: time.endAt, ...(time.timingSource ? { timingSource: time.timingSource } : {}),
      releaseTiming: sourcedTiming(time), poster: regionalArt(time, event.poster, server),
      shopEndAt: time.shopEndAt ?? time.endAt, dateRange: regionalRange(time, server), start: time.startAt, end: time.endAt };
  });
}


export function regionalFreeRewards<T extends { id: string; startAt?: number; endAt?: number }>(rewards: readonly T[], schedule: RegionalSchedule | undefined, server: GameServer): T[] {
  if (server === 'en') return [...rewards];
  return rewards.map(reward => {
    const time = reward.startAt || reward.endAt ? schedule?.rewardWindows?.[reward.id] : undefined;
    return time ? { ...reward, startAt: Date.parse(time.startAt), endAt: Date.parse(time.endAt) } : { ...reward };
  });
}

/** ISR does not know the selected account. Keep a timed reward until every
 * evidenced region has closed it; the browser then applies its own window. */
export function currentRegionalFreeRewards<T extends { id: string; endAt?: number }>(rewards: readonly T[], schedules: RegionalSchedules | undefined, now: number): T[] {
  return rewards.filter(reward => !reward.endAt || reward.endAt > now
    || Object.values(schedules?.servers ?? {}).some(schedule => {
      const window = schedule?.rewardWindows?.[reward.id];
      return window && Date.parse(window.endAt) > now;
    }));
}
