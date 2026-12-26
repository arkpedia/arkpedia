import { useMemo } from 'react';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { regionalBanners, regionalGameEvents } from '@/lib/time/regional';
import { useReaderClock } from '@/lib/time/readerClock';
import { parseBannerWindow } from '@/lib/gacha/realGachaBanners';
import { getEventFarmingMaterials } from '@/lib/farming/eventFarming';
import { eventShopEnd } from '@/lib/schedule/gameWindow';
import { eventHasStore } from '@/lib/schedule/countdownWindows';
import { selectHomeCarouselSkins, type HomeSkinSchedule } from './homeSkinSchedule';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import type { GameEvent, GachaBannerWithWindow } from './frontPageContent';
import type { FeaturedPortrait } from './featuredPortraits';
import type { RegionalMaintenance } from './maintenance';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { SkinWindow } from '@/lib/skins/skinAvailability';
import type { Skin } from '@/lib/skins/skinTypes';
import type { FarmingMaterial } from '@/lib/farming/farmingTypes';
import type { YouTubeVideo } from '@/lib/music/youtube';
import type { VideoDiscoveryContext } from '@/lib/music/youtubeRelevance';
import type { TwitchStream } from '@/lib/community/twitch';
import type { CommunityEvent } from '@/lib/schedule/eventTypes';

// Serialized variants -- getStaticProps can only return JSON-safe data,
// so start/end travel as ISO strings and get converted back to real
// Date objects client-side before being handed to the panels below.
type SerializedGameEvent = Omit<GameEvent, 'start' | 'end'> & { start: string; end: string };
type SerializedGachaBanner = Omit<GachaBannerWithWindow, 'start' | 'end'> & { start: string; end: string };

export interface HomePageProps {
  ongoingEvents: SerializedGameEvent[];
  upcomingEvents: SerializedGameEvent[];
  ongoingBanners: SerializedGachaBanner[];
  /** The featured operators' portraits by name, which finalizeHome adds for the banners shown. */
  portraits?: Record<string, FeaturedPortrait>;
  ongoingSkins: Skin[];
  /** Per-server direct skin windows (open now or unlocking within 48h) so the carousel
   *  tracks regional clocks and mid-event unlock boundaries without waiting for ISR. */
  skinSchedule?: HomeSkinSchedule;
  farmableMaterials: FarmingMaterial[];
  featuredStream: TwitchStream | null;
  featuredVideo: YouTubeVideo | null;
  featuredVideos?: YouTubeVideo[];
  videoContext?: VideoDiscoveryContext;
  earliestCommunityEvent: CommunityEvent | null;
  /** Each server's maintenance announced in game and not over (lib/home/maintenance.ts): the
   *  notice above the panels and the ticker. Absent from releases before it, so finalize fills it. */
  maintenance: RegionalMaintenance;
  /** The request's clock (epoch ms, to the minute), which contentPageClock adds
   *  (lib/content/pageClock.ts). finalizeHome picks the panels' rows by it, and the
   *  Events panel's first paint uses it too, so the server markup and hydration agree. */
  now: number;
  __calendar?: {
    events: (Omit<GameEvent, 'start' | 'end'> & { start: string; end: string })[];
    banners: HeadhuntingBanner[];
    skins: Skin[];
    /** CN date ranges by event name so finalizeHome preserves CN start-day offsets for unconfirmed linked banners. */
    eventCnDates?: Record<string, string>;
    /** Every outfit's acquisition windows, from the release's tables, as /skins has them
     *  (getSkinWindows). Absent in releases from before the carousel read them. */
    skinWindows?: SkinWindow[];
  };
}

export function useHomePanels({
  ongoingEvents: globalOngoing,
  upcomingEvents: globalUpcoming,
  ongoingBanners: globalBanners,
  portraits,
  ongoingSkins: globalSkins,
  skinSchedule,
  farmableMaterials: globalMaterials,
  featuredVideo,
  featuredVideos,
  videoContext,
  earliestCommunityEvent,
  now: requestNow,
}: HomePageProps) {
  const { server, schedule } = useRegionalTime();
  const now = useReaderClock(requestNow, { tickMs: 1000, onFocus: true });
  /* JP and KR show Global's panels one to one, in Global's order, on the server's own dates
     where it has them (lib/time/regional.ts). Only a server window that has already closed takes
     an item off, as Global's own close would. This path once picked and sorted its own items
     from the whole calendar: CN-predicted events and banners vanished, and the banners lost
     the panel's category order. */
  const selected = useMemo(() => {
    const ongoingSkins = selectHomeCarouselSkins(globalSkins, skinSchedule, server, now);
    if (server === 'en')
      return {
        ongoingEvents: globalOngoing,
        upcomingEvents: globalUpcoming,
        ongoingBanners: globalBanners,
        ongoingSkins,
      };
    const ongoingEvents = regionalGameEvents(globalOngoing, schedule, server).filter(
      (event) => now < Date.parse(event.shopEndAt ?? event.end),
    );
    const upcomingEvents = regionalGameEvents(globalUpcoming, schedule, server).filter(
      (event) => now < Date.parse(event.shopEndAt ?? event.end),
    );
    const ongoingBanners = regionalBanners(globalBanners, schedule, server)
      .map((banner) => {
        const window = parseBannerWindow(banner);
        return window ? { ...banner, start: window.start.toISOString(), end: window.end.toISOString() } : banner;
      })
      .filter((banner) => now < Date.parse(banner.end));
    return { ongoingEvents, upcomingEvents, ongoingBanners, ongoingSkins };
  }, [server, schedule, now, globalOngoing, globalUpcoming, globalBanners, globalSkins, skinSchedule]);
  const { ongoingEvents, upcomingEvents, ongoingBanners, ongoingSkins } = selected;
  const farmableMaterials = useMemo(
    () => (server === 'en' ? globalMaterials : getEventFarmingMaterials(schedule?.farming ?? [])),
    [globalMaterials, server, schedule],
  );
  const withDates = (e: SerializedGameEvent): GameEvent => ({ ...e, start: new Date(e.start), end: new Date(e.end) });
  const deserializedEvents = ongoingEvents.map(withDates);
  const deserializedUpcoming = upcomingEvents.map(withDates);
  const canFarmEventCurrency = [...deserializedEvents, ...deserializedUpcoming].some(
    (event) =>
      event.start.getTime() <= now &&
      now < event.end.getTime() &&
      eventHasStore(event.name, eventShopEnd(event) !== null),
  );
  const deserializedBanners: GachaBannerWithWindow[] = ongoingBanners.map((b) => ({
    ...b,
    start: new Date(b.start),
    end: new Date(b.end),
  }));

  /* Each panel's small head link names a page; a page the reader's navigation hides is not offered. */
  const discovery = usePageDiscovery();
  const disclosed = (href: string) => pageIsDisclosed(href, discovery);

  return {
    server,
    schedule,
    now,
    disclosed,
    portraits,
    ongoingSkins,
    farmableMaterials,
    canFarmEventCurrency,
    ongoingEvents: deserializedEvents,
    upcomingEvents: deserializedUpcoming,
    ongoingBanners: deserializedBanners,
    videos: featuredVideos ?? (featuredVideo ? [featuredVideo] : []),
    videoContext,
    earliestCommunityEvent,
  };
}

export type HomePanels = ReturnType<typeof useHomePanels>;
