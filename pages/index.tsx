import { SITE_DESCRIPTION } from '@/lib/seo/site';
import { websiteJsonLd } from '@/lib/seo/structuredData';
import PageMeta from '@/components/layout/PageMeta';
import { regionalBanners, regionalGameEvents, regionalScheduleSlice, regionalSkinWindows, stripRegionalTimingSources } from '@/lib/time/regional';
import { getEventFarmingMaterials } from '@/lib/farming/eventFarming';
import { withContentPage } from '@/lib/content/server';
import { readShippedTable } from '@/lib/content/shippedTable';
import SponsoredSlot from '@/components/ui/SponsoredSlot';
import { parseGameWindow } from '@/lib/schedule/gameWindow';
import { getEventCalendar, loadGameEvents } from '@/lib/home/frontPageContent';
import { buildHomeSkinSchedule } from '@/lib/home/homeSkinSchedule';
import { getAllSkins } from '@/lib/skins/skins';
import { availableSkins, getSkinWindows, type EventRewardCatalogue, type EventStoreCatalogue } from '@/lib/skins/skinAvailability';
import { getAllEvents } from '@/lib/schedule/schedule';
import { getBannersSortedByDate } from '@/lib/gacha/headhuntingBannerData';
import { GetStaticProps, type GetStaticPropsContext } from 'next';
import { useEffect, useState } from 'react';
import AnnouncementTicker from '@/components/layout/AnnouncementTicker';
import { useReleaseTable } from '@/lib/content/context';
import { checkSssCycle, type SssCycle } from '@/lib/schedule/sssCycle';
import EventsPanel from '@/components/schedule/EventsPanel';
import GachaBannersPanel from '@/components/home/GachaBannersPanel';
import FarmableMaterialsPanel from '@/components/home/FarmableMaterialsPanel';
import SkinsCarousel from '@/components/skins/SkinsCarousel';
import CommunityFader from '@/components/home/CommunityFader';
import MaintenanceNotice from '@/components/home/MaintenanceNotice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from '@/components/home/strings';
import { currentRegionalMaintenance } from '@/lib/home/maintenance';
import { readMaintenanceWindows } from '@/lib/home/maintenanceServer';
import {
  GameEvent,
  getOngoingEvents,
  getUpcomingEvents,
  getHomeGachaBanners,
  getOngoingSkins,
} from '@/lib/home/frontPageContent';
import { featuredPortraits } from '@/lib/home/featuredPortraits';
import { withSkinArtwork } from '@/lib/skins/dynamicArtFallback';
import { placedCommunityVideos } from '@/lib/dashboard/readerVideoPlacements';
import { communityVideoSource } from '@/lib/music/communityVideoSource';
import { featuredChannelVideos } from '@/lib/music/youtubeDiscovery';
import { loadVideoDiscoveryContext } from '@/lib/music/youtubeContextServer';
import { EVENTS } from '@/lib/schedule/eventsConfig';
import { useHomePanels, type HomePageProps as Props } from '@/lib/home/useHomePanels';

export default function HomePage(props: Props) {
  const t = useSiteText(HOME_TEXT);
  const { maintenance } = props;
  const {
    server, schedule, now, disclosed, portraits, ongoingSkins, farmableMaterials, canFarmEventCurrency,
    ongoingEvents, upcomingEvents, ongoingBanners, videos, videoContext, earliestCommunityEvent,
  } = useHomePanels(props);
  useEffect(() => {
    document.body.classList.add('front-page-no-scroll');
    return () => document.body.classList.remove('front-page-no-scroll');
  }, []);

  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  /* The release's SSS cycle, for the ticker's countdown (lib/content/tables.mjs). */
  const sssCycle = useReleaseTable<SssCycle>('sss-cycle');
  return (
    <>
      <PageMeta fullTitle="Arkpedia — Arknights operators, planners and schedule" title="Arkpedia" description={SITE_DESCRIPTION} path="/" jsonLd={websiteJsonLd()} />
      {/* Home-page-only, not global -- see AnnouncementTicker.tsx. */}
      <AnnouncementTicker sssCycle={sssCycle} maintenance={maintenance} />
      <main className="front-page-layout">
        {/* The page's visual identity is the nav's wordmark, so the document
            outline gets its h1 invisibly -- without it the outline started at
            the panels' h2s with nothing above them. */}
        <h1 className="visually-hidden">{t('title')}</h1>
        <MaintenanceNotice maintenance={maintenance} now={now} />
        {/* Two columns that stack independently; current farming stays outside the carousel. */}
        <div className="front-page-left">
          <EventsPanel ongoing={ongoingEvents} upcoming={upcomingEvents} now={now} server={server} regionalEvents={schedule?.events} showHeaderLink={disclosed('/schedule')} />
          {/* The LootBar widget stays under Events between campaigns. */}
          <SponsoredSlot placement="home" className="front-panel front-home-panel front-sponsored-panel" />
          <FarmableMaterialsPanel materials={farmableMaterials} now={now} canFarmEventCurrency={canFarmEventCurrency} showHeaderLink={disclosed('/farming')} />
          <SkinsCarousel skins={ongoingSkins} showHeaderLink={disclosed('/skins')} />
          {/* A "Packs -- Coming soon" panel stood here. Placeholders stay hidden until
              they have content (decision of 2026-09-25). */}
        </div>
        <div className="front-page-right">
          <GachaBannersPanel banners={ongoingBanners} activeIndex={activeBannerIndex} onSelect={setActiveBannerIndex} portraits={portraits} now={now} showHeaderLink={disclosed('/gacha-simulator')} />
          <CommunityFader videos={videos} context={videoContext} now={now} event={earliestCommunityEvent} showHeaderLink={disclosed('/world')} />
        </div>
      </main>
    </>
  );
}

// Recompute time-sensitive homepage selections during server revalidation, at the
// request's clock -- the same `now` the page renders its first paint from.
async function finalizeHome(props: Props, context: GetStaticPropsContext): Promise<Props> {
  const { __calendar, ...rest } = props;
  if (!Number.isFinite(props.now)) throw new Error('/ needs the request clock: it is in CLOCK_UNITS (lib/content/pageClock.ts), and finalize never runs for an export');
  const now = new Date(props.now);
  const regional = (props as Props & { __contentTables?: { 'regional-schedules'?: import('@/lib/time/regional').RegionalSchedules } }).__contentTables?.['regional-schedules'];
  // Older releases serialized an assumed reset hour. Reparse date-only records
  // with the shared rules; new releases also carry the exact startAt/endAt.
  const events = __calendar && regionalGameEvents(__calendar.events, regional?.servers.en, 'en').flatMap(event => {
    const window = parseGameWindow(event.dateRange, event);
    return window ? [{ ...event, ...window }] : [];
  });
  const serialize = (event: GameEvent) => ({ ...event, start: event.start.toISOString(), end: event.end.toISOString() });
  const [videoContext, communityVideos] = await Promise.all([
    loadVideoDiscoveryContext(props.now), communityVideoSource(context).then(placedCommunityVideos),
  ]);
  const videos = featuredChannelVideos(communityVideos, props.now, videoContext);
  const communityEvent = [...EVENTS].filter(event => {
    const end = event.endTime ? new Date(event.endTime) : new Date(new Date(event.startTime).getTime() + 86400000);
    return end.getTime() >= now.getTime();
  }).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] || null;
  // JP and KR read these same panels with their own dates (HomePage), so no other calendar ships.
  const ongoingEvents = getOngoingEvents(now, events).map(serialize);
  const upcomingEvents = getUpcomingEvents(now, events).map(serialize);
  const bannerCalendar = events?.map(event => ({
    name: event.name,
    start: event.start,
    cn: __calendar?.eventCnDates?.[event.name] ? { dateRange: __calendar.eventCnDates[event.name] } : undefined,
  }));
  const ongoingBanners = getHomeGachaBanners(now, __calendar?.banners, bannerCalendar).map(banner => ({ ...banner, start: banner.start.toISOString(), end: banner.end.toISOString() }));
  // Pick each server's live and next pools before pruning the release. A banner
  // can be running in Japan while absent or already closed on Global.
  const localBanners = Object.fromEntries((['jp', 'kr'] as const).map(server => {
    const banners = regionalBanners(__calendar?.banners ?? props.ongoingBanners, regional?.servers[server], server);
    return [server, getHomeGachaBanners(now, banners, []).map(banner => banner.name)];
  }));
  const shown = new Set([...localBanners.jp, ...localBanners.kr]);
  // Ship identities only. The reader fills dates, art and operators from
  // the selected regional table, including on an older release.
  const regionalCandidates = (__calendar?.banners ?? props.ongoingBanners).filter(b => shown.has(b.name))
    .map(({ name, category, year, pull_type, linked_event }) => ({ name, category, year, pull_type, linked_event,
      cn_date: null, global_date: null, six_stars: [], five_stars: [] }));
  const portraits = await featuredPortraits([...ongoingBanners, ...(['jp', 'kr'] as const)
    .flatMap(server => regionalBanners(regionalCandidates, regional?.servers[server], server))]);
  /* The regional table arrives with every server's every event and banner window ever run,
     720 kB in the HTML of every home visit (2026-10-27). The panels read only the windows of
     the rows they show, by name, on each server (regionalGameEvents, regionalBanners); the
     weekly and SSS calendars stay whole. */
  const tables = (rest as Props & { __contentTables?: Record<string, unknown> }).__contentTables;
  const sliced = regional && stripRegionalTimingSources(regionalScheduleSlice(regional, {
    events: [...ongoingEvents, ...upcomingEvents].map(event => event.name),
    banners: [...shown, ...ongoingBanners.map(banner => banner.name)],
  }));
  /* The farming rows the same way: the Events panel lists a stage only while its window runs
     (activeEventFarming), so a window that has closed is never shown. Those still to open
     stay, for a page left open until one does. The carousel below already resolves skin
     releases and sales for every server. Its browser never reads the full shop history. */
  const lightTables = sliced && tables ? { ...tables, 'regional-schedules': { ...sliced, servers: Object.fromEntries(Object.entries(sliced.servers).map(([server, schedule]) => {
    if (!schedule) return [server, schedule];
    const { skinReleases: _skinReleases, skinWindows: _skinWindows, ...restSchedule } = schedule;
    return [server, restSchedule.farming ? { ...restSchedule, farming: restSchedule.farming.filter(drop => Date.parse(drop.endAt) > props.now) } : restSchedule];
  })) } } : tables;
  const rawSkinSchedule = __calendar?.skinWindows
    ? buildHomeSkinSchedule(__calendar.skins, __calendar.skinWindows, regional, props.now)
    : undefined;
  const skinSchedule = rawSkinSchedule
    ? { ...rawSkinSchedule, extraSkins: await withSkinArtwork(rawSkinSchedule.extraSkins) }
    : undefined;
  return { ...rest, ...(lightTables ? { __contentTables: lightTables } : {}),
    ongoingEvents, upcomingEvents, ongoingBanners, localBanners, regionalCandidates, portraits,
    farmableMaterials: rest.farmableMaterials.map(material => ({ ...material, stages: material.stages.filter(stage => !stage.endAt || Date.parse(stage.endAt) > props.now) })).filter(material => material.stages.length),
    // What is on sale now, as /skins' Available now tab has it. A release from before the
    // windows were stored falls back to the old match against running events.
    ongoingSkins: await withSkinArtwork(__calendar?.skinWindows
      ? availableSkins(__calendar.skins, regionalSkinWindows(__calendar.skinWindows, regional?.servers?.en, 'en'), now)
      : getOngoingSkins(now, __calendar?.skins, events)),
    ...(skinSchedule ? { skinSchedule } : {}),
    featuredVideo: videos[0] || null, featuredVideos: videos, videoContext, featuredStream: null, earliestCommunityEvent: communityEvent,
    // A release from before the regions, which held Global's list alone, counts as Global's.
    maintenance: currentRegionalMaintenance(Array.isArray(props.maintenance) ? { en: props.maintenance } : props.maintenance ?? {}, props.now),
  };
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/', async () => {
  const [eventRewards, eventStores] = await Promise.all([
    readShippedTable<EventRewardCatalogue>('event-rewards.json'),
    readShippedTable<EventStoreCatalogue>('event-stores.json'),
  ]);
  return { props: {
    ongoingEvents: [], upcomingEvents: [], ongoingBanners: [], ongoingSkins: [],
    farmableMaterials: getEventFarmingMaterials((await import('@/data/event-farming.json')).default.drops), featuredStream: null, featuredVideo: null, featuredVideos: [], earliestCommunityEvent: null,
    maintenance: readMaintenanceWindows(),
    // Stored in the data release, consumed on the server, and never sent to the browser.
    __calendar: {
      events: loadGameEvents().map(event => ({ ...event, start: event.start.toISOString(), end: event.end.toISOString() })),
      eventCnDates: Object.fromEntries(getEventCalendar().flatMap(event => event.cn?.dateRange ? [[event.name, event.cn.dateRange]] : [])),
      banners: getBannersSortedByDate(), skins: await withSkinArtwork(getAllSkins()),
      skinWindows: getSkinWindows(getAllSkins(), getAllEvents(), {
        confirmed: (await import('@/data/skin-availability-windows.json')).default,
        rotations: (await import('@/data/skin-shop-rotations.json')).default,
        eventRewards,
        eventStores,
      }),
    },
  } };
}, { finalize: finalizeHome, revalidate: 1500, tables: {
  // Only what the ticker reads: the record's own "about" stays in data/.
  'sss-cycle': async () => { const { version, cycleEnd, periodDays } = checkSssCycle((await import('@/data/sss-cycle.json')).default); return { version, cycleEnd, periodDays }; },
} });
