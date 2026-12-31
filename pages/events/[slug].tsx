import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { withRegionalSlice } from '@/lib/events/eventPageTables';
import { publishedEventShopInventory } from '@/lib/events/eventShopInventory';
import type { SkinCollection } from '@/lib/pulls/skinCollections';
import { skinKey } from '@/lib/skins/skinAvailability';
import EventMedals from '@/components/events/EventMedals';
import type { EventMedals as EventMedalData } from '@/lib/events/eventMedals';
import { eventMedals } from '@/lib/events/eventMedalsServer';
import { getCanonicalSchedule } from '@/lib/schedule/canonicalServer';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { communityOperators } from '@/lib/community/catalogues';
import EventIntroActions from '@/components/events/EventIntroActions';
import PageAudio from '@/components/music/PageAudio';
import type { MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { useContentUrl, useReleaseTable } from '@/lib/content/context';
import { eventMusic, type PageMusicTable } from '@/lib/music/pageMusic';
import PageMeta from '@/components/layout/PageMeta';
import { eventJsonLd } from '@/lib/seo/structuredData';
import { scheduleModeRelease } from '@/lib/schedule/modeReleases';
import { permanentEventListing, modeDetails, type ModeDetails } from '@/lib/events/modeDetails';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { eventReleaseTiming, isReleaseEstimate, sourcedTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { plannerBannerTiming } from '@/lib/gacha/bannerTimingLabel';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { archiveEventStartCard, type EventStartCard } from '@/lib/home/eventStartTimes';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { hasEventNews, serverBannerPresentation, serverEventArticle, serverEventPresentation } from '@/lib/events/serverPresentation';
import { bannerArt, bannerNotice, regionalSkinCollections, regionalRange, type RegionalSchedules } from '@/lib/time/regional';
import { readShippedTable } from '@/lib/content/shippedTable';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { packEventPage, restoreEventPage } from '@/lib/events/eventPageRows';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEventAnimationPreference } from '@/components/events/useEventMotion';
import { setSetting } from '@/lib/settings/siteSettings';
import { useHeldPlace } from '@/lib/ui/useHeldPlace';
import { dormSceneBase } from '@/components/events/DormPreviewBox';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { carouselKeys } from '@/lib/ui/carouselKeys';
import type { GetStaticPaths } from 'next';
import Image from '@/components/content/ContentImage';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import Link from 'next/link';
import { getEventCalendar, PREDICTED_GAP_DAYS } from '@/lib/home/frontPageContent';
import { getBannerForEvent, isJointOperation, type HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { linkedBannerEvent } from '@/lib/gacha/banner-event-links.mjs';
import { isLineupPending, lineupPendingNote } from '@/lib/gacha/bannerLineup';
import { regionalEventBannerRates } from '@/lib/gacha/regionalEventBannerRates';
import { getFeaturedOperatorRates, splitEventBannerRates, FeaturedOperatorRate } from '@/lib/gacha/eventBannerRates';
import { getAllSkins } from '@/lib/skins/skins';
import { eventSkins, isNonShopReward } from '@/lib/events/eventSkins';
import confirmed from '@/data/skin-availability-windows.json';
import rotations from '@/data/skin-shop-rotations.json';
import { Skin } from '@/lib/skins/skinTypes';
import { parsePrices } from '@/lib/skins/skinPrice';
import PriceDisplay from '@/components/ui/PriceDisplay';
import { getEventCgImages } from '@/lib/events/eventCg';
import { eventRewardBlocks } from '@/lib/events/eventRewardBlocks';
import { type EventStoresFile } from '@/lib/events/loadEventsData';
import { rewardIconPath } from '@/lib/events/rewardIcons';
import { publicFileExists } from '@/lib/assets/publicAssets';
import { publishedArt } from '@/lib/art/publishedArt';
import packArt from '@/data/event-pack-art.json';
import { resolvePackArt } from '@/lib/events/packArt.mjs';
import { regionalEventCosmeticPreview, regionalPackCosmeticPreview, standaloneBackgroundPreview, type CosmeticEventExtras, type CosmeticRewardData } from '@/lib/events/cosmeticPreviews';
import { findSkinIconPath } from '@/lib/skins/skinIconLookup';
import { materialOrderFor } from '@/lib/farming/materialSortOrder';
import { loadCanonicalMaterialNames, loadMaterialCatalogue } from '@/lib/farming/materialCatalogueServer';
import { withMaterialOrder } from '@/lib/content/materialOrderFallback';
import SkinDetailDialog from '@/components/skins/SkinDetailDialog';
import { withSkinArtwork } from '@/lib/skins/dynamicArtFallback';
import PageHeader from '@/components/ui/PageHeader';
import MetaParts from '@/components/ui/MetaParts';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import { matchesSearch } from '@/lib/search/searchNormalize';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import Rarity from '@/components/ui/Rarity';
import InfoPopover from '@/components/ui/InfoPopover';
import { publishedAnnouncement } from '@/lib/gacha/announcementServer';
import { announcedFeaturedBanner } from '@/lib/gacha/announcedBanner';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import AnnouncedOperatorPreview from '@/components/operators/AnnouncedOperatorPreview';
import { LazyOperatorPreview } from '@/components/operators/LazyOperatorPreview';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import { allFreeRewards, canonicalEventWelfare, eventRewardOperators, eventWelfareOperators, withWelfareEventLinks, type EventWelfareOperator, type FreeReward } from '@/lib/pulls/freeRewards';
import { computeRewardTotals, stockLimit, type ResolvedRewardItem, type ResolvedRewardStore, type RewardTotal } from '@/lib/events/rewardTotals';
import { eventExtras, furniturePieceSource, NO_EXTRAS, tableRewardStores, TABLE_REWARD_LABEL } from '@/lib/events/tableRewards';
import { ALL_TAB, eventLink, EXTRA_TABS, readEventLink, rewardTabsFor, shownRewardTab } from '@/lib/events/rewardTabs';
import { EVENT_SECTIONS, isScrollInterruptionKey, isSectionAfterSkins, shouldPauseSkinsLoadOnScroll, type EventSectionKey } from '@/lib/events/eventSections';
import { eventTitle, isRerun } from '@/lib/events/eventName.mjs';
import { furnitureKey } from '@/lib/events/furnitureName.mjs';
import { announcedEventRewards, resolveTicketAcquisitionFromProps } from '@/lib/events/ticketAcquisition';
import { RewardClick, RewardDetailsProvider, type ResolvedTicket } from '@/components/events/RewardDetails';
import { ticketDisplayName } from '@/lib/selectors/ticketDisplayName';
import { EventFurniture, EventLoginDays, EventNews, EventNotices, EventPacks, type LoginDetails } from '@/components/events/EventExtras';
import type { DormOperatorChibi } from '@/lib/events/dormTypes';
import type BannerLounge from '@/components/events/EventBannerChibiLounge';
import type { ChibiFacings } from '@/lib/operators/chibi';
import { readDataTable } from '@/lib/content/dataTable';
import { RewardSummaryCard } from '@/components/events/RewardSummary';
import EventAlbums from '@/components/events/EventAlbums';
import { eventAlbums, type EventAlbum } from '@/lib/events/eventAlbums';
import { EventVideos } from '@/components/events/EventVideos';
import EventModeOverview from '@/components/events/EventModeOverview';
import { placedEventVideos } from '@/lib/dashboard/readerVideoPlacements';
import { eventVideoSource } from '@/lib/events/eventVideoSource';
import type { EventVideo } from '@/lib/events/eventVideos';
import { RewardTile } from '@/components/events/RewardTile';
import { RewardName } from '@/components/content/ItemName';
import { rewardSkin } from '@/lib/events/rewardArtwork';
import { outfitRewardName } from '@/lib/events/outfitRewardName.mjs';
import { normalizeRewardSummary, rewardSummary, type RewardSummary } from '@/lib/events/rewardSummary';
import { getAllOperators } from '@/lib/operators/operators';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorHref } from '@/lib/operators/operatorHref';
import { entranceAsset } from '@/lib/events/eventEntrance';
import { useEventEntranceArt } from '@/lib/events/eventEntranceContext';
import EventStartTimesDialog from '@/components/schedule/EventStartTimesDialog';
import { managedPages } from '@/lib/page-visibility/settings';
import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { EventStageDrops, FarmingDates } from '@/components/farming/EventStages';
import { regionalFarmingEvent, type FarmingEvent } from '@/lib/schedule/countdownWindows';
import { acquisitionText } from '@/lib/skins/acquisitionText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { eventKindLabel } from '@/lib/events/eventKindLabel';
import { formatMessage } from '@/lib/i18n/siteText';
import { EVENT_TEXT } from '@/components/events/strings';
import { useRewardLabel } from '@/components/events/useRewardLabel';


interface Props {
  name: string;
  farming?: FarmingEvent | null;
  medals?: EventMedalData | null;
  mode?: ModeDetails | null;
  /** null while the image repository has not published it (see publishedArt). */
  poster: string | null;
  images: string[];
  /** The carousel box's aspect ratio, from the art it shows: a CG set is 16:9, and
   *  an event poster is the game's 1024x328 banner. A 16:9 box around the poster
   *  left 43% of it as letterbox. */
  artAspect: string;
  dateRange: string;
  isPredicted: boolean;
  sharedBannerWindows?: boolean;
  releaseTiming?: ReleaseTiming;
  sourcedStartAt?: string;
  bannerName: string | null;
  announcedOperators?: HeadhuntingBanner['announcedOperators'];
  announcementSource?: string;
  announcedEventName?: string;
  announcedBannerName?: string;
  announcedCnDate?: string | null;
  /** A linked banner has its own schedule even when it opens with the event. */
  bannerDates?: { dateRange: string; releaseTiming: ReleaseTiming } | null;
  bannerType?: HeadhuntingBanner['pull_type'];
  bannerImage: string | null;
  /** The linked banner is out before its lineup is known (lineupSource 'pending'): what it says in
   *  the lineup's place. `true` from a release compiled before it carried the note's text. */
  lineupPending: string | boolean | null;
  albums?: EventAlbum[];
  featuredOperators: FeaturedOperatorRate[];
  /** The welfare operators this event gives (the Reward Tracker's rows, lib/pulls/freeRewards.ts
   *  eventWelfareOperators). Absent from a release compiled before them. */
  welfareOperators?: EventWelfareOperator[];
  /** Operators the event's own rewards give besides those (a sign-in day, a store, missions):
   *  each with the reward list it is in. Absent from a release compiled before them. */
  rewardOperators?: EventWelfareOperator[];
  skins: Skin[];
  outfitShops?: SkinCollection[];
  rewardStores: ResolvedRewardStore[];
  /** Packs, furniture sets and announced gifts. Absent from a release compiled before them. */
  extras?: CosmeticEventExtras;
  tickets?: Record<string, ResolvedTicket>;
  loginDetails?: Record<string, LoginDetails>;
  /** The free rewards as the shareable card (All). Absent from a release compiled before it. */
  summary?: RewardSummary | null;
  /** Where the rewards come from when not this event's own Global data (a rerun's original, CN).
   *  A release compiled before the kinds carries the English sentence. */
  rewardNote?: RewardNote | string | null;
  /** The release's material catalogue order (data/material-catalogue.json), for the reward
   *  names this event lists: what the reward totals sort by. */
  materialOrder: string[];
  /** The event's official videos (data/event-videos.json). Absent from a release compiled before them. */
  videos?: EventVideo[];
  /** Base Spine chibis for the event's rate-up, welfare, and free operators (rendered in the interactive dorm preview). */
  dormChibis?: DormOperatorChibi[];
  /** Base Spine chibis for returning limited operators (used in per-row chibi showcase on semi-squashed screens). */
  returningChibis?: DormOperatorChibi[];
}

type SectionKey = EventSectionKey;

/** Why the rewards shown are not this event's own Global ones: the original run's (a rerun
 *  before its own are in the game data), CN's, or a rerun whose first clears were given before. */
type RewardNote = { kind: 'original'; event: string } | { kind: 'cn' } | { kind: 'rerun' };

/** A note from a release compiled before the kinds: the English sentence it carries, read back
 *  as its kind so the page can word it in the reader's language. Null for a sentence it does not know. */
function legacyRewardNote(note: string): RewardNote | null {
  const original = /^Missions, first clears and furniture are the original run's \((.+)\) until this rerun's own are in the game data/.exec(note);
  if (original) return { kind: 'original', event: original[1] };
  if (note.startsWith('Rewards marked CN use CN sources')) return { kind: 'cn' };
  if (note.startsWith('First-clear rewards are once per account: a stage cleared in the original run')) return { kind: 'rerun' };
  return null;
}

const INITIAL_SKIN_BATCH = 12;

/** The page's address with this hash, without a scroll or a history entry. */
function setLink(hash: string) {
  if (typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${hash}`);
}

/** The poster's shape: the game's event banner art is 1024x328. */
const POSTER_ASPECT = '1024 / 328';
const CG_ASPECT = '16 / 9';

const STAR_FOLDERS = ['one', 'two', 'three', 'four', 'five', 'six'];
function iconPathFor(name: string, rarity: number): string {
  return `/${STAR_FOLDERS[Math.min(6, Math.max(1, rarity)) - 1]}-star-icons/${name} - Base.webp`;
}

/** A tile's line, wrapping only between words: a stage code ("17-13") never splits at its hyphen. */
function Words({ text }: { text: string }) {
  return <>{text.split(' ').map((word, i) => <span key={i}>{i > 0 && ' '}<span className="event-detail-word">{word}</span></span>)}</>;
}

/** An operator on the Operators tab: its icon, name and rarity, a button that opens the site's
 *  operator quick preview (the gacha simulator's pop-up). `children`: the lines under the name. */
function OperatorTile({ name, rarity, size = 52, onPreview, children, announcedClass }: { announcedClass?: string; name: string; rarity: number; size?: number; onPreview: (item: OperatorPreviewItem) => void; children?: ReactNode }) {
  const icon = getClassIconPath(announcedClass) ?? iconPathFor(name, rarity);
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const shown = officialNames.operator(name);
  return <button type="button" className="btn-bare event-detail-featured-op" aria-haspopup="dialog" aria-label={text('lineup.preview', { operator: shown ?? name })}
    onClick={() => onPreview({ name, icon, rarity })}>
    <Image src={icon} alt={announcedClass ?? ''} width={size} height={size} className={`tier-${rarity}${announcedClass ? " event-class-icon" : ""}`} />
    <span lang={shown ? officialNames.lang : undefined}>{shown ?? name}</span>
    {children}
  </button>;
}

/** All as a row of totals: what a release compiled before the reward card (summary) shows. */
function RewardTotalsRow({ totals }: { totals: RewardTotal[] }) {
  const text = useSiteText(EVENT_TEXT);
  if (totals.length === 0) return <p className="hint">{text('rewards.nothing')}</p>;
  return (
    <div className="event-reward-totals">
      {totals.map((t) => <RewardTile key={t.name} name={t.name} iconPath={t.iconPath} count={t.total} />)}
    </div>
  );
}

/** Any reward block's own listing -- a store's, a sign-in's, the missions', the first clears',
 * the banner's gifts -- laid out as a 3-row horizontally-scrolling panel grid, each with its
 * per-purchase price, or its exchange status when individual draw prices do not exist. The quantity
 * (how many of the item one purchase or one claim grants) is shown as a small badge on the
 * icon's bottom-right corner, rather than as inline text next to the name. */
function RewardStorePanelGrid({ items }: { items: ResolvedRewardItem[] }) {
  const text = useSiteText(EVENT_TEXT);
  const { rewardName, itemName } = useOfficialRecordNames();
  if (items.length === 0) return <p className="hint">{text('rewards.nothing')}</p>;
  return (
    <div className="sidescroll event-rewards-grid">
      {items.map((item, i) => {
        const stock = stockLimit(item.stock);
        const availability = stock !== null ? text('rewards.stock', { count: stock.toLocaleString('en-US') })
          : /unlimited|∞/i.test(item.stock) ? text('rewards.unlimited') : text('rewards.stockUnknown');
        const currency = item.currency ? itemName(item.currency) : item.currency;
        const priceLabel = item.price !== null ? `${item.price} ${currency}` : item.currency ? text('rewards.exchange') : text('rewards.free');
        return <RewardClick key={`${item.name}-${i}`} name={item.name} className="panel event-reward-panel">
          <div className="event-reward-icon-wrap">
            {item.iconPath && (
              <Image src={item.iconPath} alt={rewardName(item.name)} width={40} height={40} style={{ objectFit: 'contain' }} />
            )}
            <span className="event-reward-qty-badge">×{item.quantity}</span>
          </div>
          <div className="event-reward-panel-text">
            <span className="event-reward-panel-name"><RewardName name={item.name} /></span>
            <span className="event-reward-panel-meta" title={item.currency ? `${item.price !== null ? priceLabel : currency} · ${availability}` : undefined}>
              <span>{priceLabel}</span>
              {item.currency && <span className="event-reward-panel-stock">{availability}</span>}
            </span>
          </div>
        </RewardClick>;
      })}
    </div>
  );
}

function ObliterationActions({ children }: { children: ReactNode }) {
  const listed = usePageVisibility().includes('ccb');
  const text = useSiteText(EVENT_TEXT);
  return <div className="event-detail-actions">
    {listed && <Link className="ghost btn-sm" href={managedPages.ccb.href} prefetch={false}>{text('page.ccb')}</Link>}
    {children}
  </div>;
}

export default function EventDetailPage({
  poster,
  name,
  farming,
  medals,
  mode = null,
  images,
  artAspect,
  dateRange: globalDateRange,
  isPredicted: globalPredicted,
  releaseTiming: globalTiming,
  sourcedStartAt,
  bannerName, bannerType, bannerDates, announcedOperators = [], announcementSource, announcedEventName, announcedBannerName, announcedCnDate,
  bannerImage,
  lineupPending,
  albums = [],
  featuredOperators: globalFeatured,
  welfareOperators = [],
  rewardOperators = [],
  skins,
  outfitShops = [],
  rewardStores,
  materialOrder,
  extras = NO_EXTRAS,
  tickets = {}, loginDetails = {},
  summary = null,
  rewardNote = null,
  videos = [],
  dormChibis = [],
  returningChibis = [],
}: Props) {
  const contentUrl = useContentUrl();
  const pageMusic = useReleaseTable<PageMusicTable>('page-music');
  const { server, schedule, globalSchedule } = useRegionalTime();
  const regionalWindow = schedule?.events?.[name];
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const timingLabel = useTimingLabel();
  const rewardLabel = useRewardLabel();
  const official = useOfficialMaterial();
  /* The server's own window where it has one, else Global's date or prediction marked
     predicted, as every list has it (lib/time/regional.ts). */
  const ownWindow = server === 'en' && globalTiming ? undefined : regionalWindow;
  const ownEvent = serverEventPresentation(regionalWindow, server);
  const bannerWindow = bannerName ? schedule?.banners?.[bannerName] : undefined;
  const localBanner = bannerName && server !== 'en';
  const shownBannerDates = server === 'en' && bannerDates !== undefined ? bannerDates : bannerWindow
    ? { dateRange: regionalRange(bannerWindow, server), releaseTiming: sourcedTiming(bannerWindow) } : null;
  const lineup = bannerWindow?.lineup;
  const notice = localBanner ? bannerNotice(bannerWindow) : announcementSource;
  const featuredOperators = localBanner ? regionalEventBannerRates(bannerName, bannerWindow, bannerType) : globalFeatured;
  const ownBanner = bannerName ? serverBannerPresentation(bannerWindow, globalSchedule?.banners?.[bannerName], server, bannerName) : undefined;
  const localizedEvent = official.event(name);
  const localizedBanner = bannerName ? official.banner(bannerName) : null;
  const eventName = ownEvent.name ?? localizedEvent?.name;
  const bannerTitleName = ownBanner?.name ?? localizedBanner?.name;
  const eventLang = ownEvent.name ? ownEvent.lang : official.lang;
  const dateRange = ownWindow ? ownWindow.releaseDate ?? regionalRange(ownWindow, server) : globalDateRange;
  const releaseTiming = ownWindow ? sourcedTiming(ownWindow) : globalPredicted ? globalTiming ?? 'estimated'
    : server !== 'en' && globalDateRange ? 'global-fallback' : globalTiming ?? 'confirmed';
  const launchWindow = ownWindow ?? (server !== 'en' && !globalTiming && !sourcedStartAt ? globalSchedule?.events?.[name] : undefined);
  const globalLaunchCard = archiveEventStartCard({
    name, poster, dateRange: globalDateRange,
    startAt: sourcedStartAt, releaseTiming: globalTiming ?? (globalPredicted ? 'estimated' : 'confirmed'),
  }, ownWindow ? server : 'en', launchWindow);
  // The card takes the official name and keeps Global's poster: its picture is drawn on a canvas
  // for "Save image", and the official hosts let no other site read their pictures, so the saved
  // image would have had no art at all.
  const launchCard = globalLaunchCard && eventName ? { ...globalLaunchCard, title: eventName } : globalLaunchCard;
  const [openLaunchCard, setOpenLaunchCard] = useState<EventStartCard | null>(null);
  const isObliteration = name === 'Contingency Contract Obliteration';
  const launchAction = launchCard && <button type="button" className="btn-sm event-launch-time" aria-haspopup="dialog"
    onClick={() => setOpenLaunchCard(launchCard)}>{text('page.launchTime')}</button>;
  // The regional key art replaces only a poster. Event entrance scenes and CG sets stay intact.
  const launchDate = server === 'en' && mode?.globalLaunch?.startsWith(dateRange) ? mode.globalLaunch : dateRange;
  const modeImages = mode?.poster ? [mode.poster] : images;
  const entrance = useEventEntranceArt(name, server);
  const lobby = eventMusic(name, pageMusic);
  const [pickedMusic, setPickedMusic] = useState<{ event: string; cid: string } | null>(null);
  const chosenCid = pickedMusic?.event === name && lobby?.choices?.some(choice => choice.cid === pickedMusic.cid) ? pickedMusic.cid : null;
  const [pickedTrack, setPickedTrack] = useState<{ event: string; song: MusicCatalogueSong } | null>(null);
  const eventTrack = pickedTrack?.event === name ? pickedTrack.song : null;
  const eventMusicEnabled = useSiteSetting('eventMusic');
  useEffect(() => {
    setPickedTrack(previous => previous?.event === name && eventMusicEnabled ? previous : null);
  }, [name, eventMusicEnabled]);
  const musicId = entrance?.musicCid ?? chosenCid ?? lobby?.videoId ?? lobby?.cid ?? null;
  const [failedMenu, setFailedMenu] = useState<string | null>(null);
  const menuUrl = entrance ? entranceAsset(entrance, 'menu.webp') : null;
  const menuArt = menuUrl !== failedMenu ? menuUrl : null;
  const eventArt = ownEvent.art ?? (server === 'en' && modeImages.length ? undefined : localizedEvent?.art);
  const regionalImages = artAspect === POSTER_ASPECT && eventArt ? [eventArt] : modeImages;
  const shownImages = menuArt ? [menuArt, ...(artAspect === CG_ASPECT ? regionalImages : [])] : regionalImages;
  const shownBannerImage = localBanner ? bannerArt(bannerWindow) : ownBanner?.art ?? (server === 'en' && bannerImage ? undefined : localizedBanner?.art) ?? bannerImage;
  // The reward image is drawn on a canvas, which can only take pictures their host lets other
  // sites read. The official hosts do not, so the image keeps Global's art in every language.
  const rewardImageArt = (menuArt ?? modeImages[0]) ?? poster ?? (localBanner ? null : bannerImage);
  const cosmeticPreview = extras.cosmeticPreview ?? standaloneBackgroundPreview(name);
  const hasPacks = extras.packs.length > 0 || !!cosmeticPreview;
  // A page compiled by a release from before the News tab has no `news` at all.
  const news = extras.news ?? [];
  const board = extras.board ?? [];
  const regionalSchedules = useReleaseTable<RegionalSchedules>('regional-schedules');
  const articles = {
    en: serverEventArticle(globalSchedule?.events?.[name], 'en'),
    jp: serverEventArticle(regionalSchedules.servers.jp?.events?.[name], 'jp', regionalSchedules.servers.jp?.newsSource?.[name]),
    kr: serverEventArticle(regionalSchedules.servers.kr?.events?.[name], 'kr', regionalSchedules.servers.kr?.newsSource?.[name]),
  };
  // Server rendering cannot know the saved region. Include regional-only
  // news in the prepaint markup, then use the selected server for navigation.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const regionalNews = hasEventNews('en', articles, news, board) ? undefined
    : (['jp', 'kr'] as const).filter(region => hasEventNews(region, articles, news, board)).join(' ');
  const stageWindow = farming && regionalFarmingEvent(farming, schedule, server);
  const availableSections: Record<SectionKey, boolean> = {
    overview: !!mode,
    banner: !!bannerName || welfareOperators.length + rewardOperators.length > 0,
    stages: !!stageWindow?.stages.length,
    rewards: rewardStores.length > 0 || extras.notices.length > 0,
    medals: !!medals,
    skins: skins.length > 0,
    furniture: extras.furniture.length > 0,
    music: albums.length > 0,
    packs: hasPacks,
    news: regionalNews === undefined || (hydrated ? hasEventNews(server, articles, news, board) : !!regionalNews),
    pvs: videos.length > 0,
  };
  const sections = EVENT_SECTIONS.filter(({ key }) => availableSections[key]);
  const [activeSection, setActiveSection] = useState<SectionKey | null>(sections[0]?.key ?? null);
  const [jumpTarget, setJumpTarget] = useState<SectionKey | null>(null);
  const [navStuck, setNavStuck] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const navSentinelRef = useRef<HTMLDivElement>(null);
  const stickyNavRef = useRef<HTMLDivElement>(null);
  const jumpTargetRef = useRef<SectionKey | null>(null);
  const jumpCleanupRef = useRef<(() => void) | null>(null);
  // A deep link can select a section beyond the visible part of the phone strip.
  // Only pan the strip itself, never the page or the reader's keyboard focus.
  useEffect(() => {
    const tab = document.getElementById(`event-section-tab-${activeSection}`);
    const strip = tab?.parentElement;
    if (!strip || !tab) return;
    const reveal = () => {
      const { left, right } = strip.getBoundingClientRect();
      const bounds = tab.getBoundingClientRect();
      if (bounds.left < left || bounds.right > right) {
        strip.scrollLeft += (bounds.left + bounds.right - left - right) / 2;
      }
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [activeSection]);
  const skinsLoadPaused = shouldPauseSkinsLoadOnScroll(activeSection, jumpTarget);
  const skinsLoadPausedRef = useRef(skinsLoadPaused);
  skinsLoadPausedRef.current = skinsLoadPaused;
  const hold = useSwitchHold(name);

  const clearJumpLock = useCallback(() => {
    jumpCleanupRef.current?.();
    jumpCleanupRef.current = null;
    jumpTargetRef.current = null;
    setJumpTarget(null);
  }, []);

  useEffect(() => clearJumpLock, [clearJumpLock, name]);

  /* Where a finished jump landed: targeting brackets close in on the section's corners and
     fade (styles/core/motion.css, U3). Only for a jump the reader made and saw through: one
     they broke off, the page's own jump to the link it opened with, or one under the entrance
     player marks nothing. a and b take turns so a second jump to the same section starts
     over, and the mark comes off on a timer, which a section hidden at this width still keeps. */
  const sectionLockRef = useRef<{ el: HTMLElement; timer: number } | null>(null);
  const markSectionLanded = useCallback((next: SectionKey) => {
    if (reducedMotion() || document.querySelector('.event-entrance[open]')) return;
    const section = document.getElementById(`event-section-panel-${next}`);
    const target = section?.querySelector<HTMLElement>(':scope > .event-section-card') ?? section;
    if (!target) return;
    const last = sectionLockRef.current;
    if (last) {
      window.clearTimeout(last.timer);
      if (last.el !== target) delete last.el.dataset.sectionLock;
    }
    target.dataset.sectionLock = target.dataset.sectionLock === 'a' ? 'b' : 'a';
    sectionLockRef.current = { el: target, timer: window.setTimeout(() => {
      delete target.dataset.sectionLock;
      sectionLockRef.current = null;
    }, 700) };
  }, []);
  useEffect(() => () => {
    const last = sectionLockRef.current;
    if (last) {
      window.clearTimeout(last.timer);
      delete last.el.dataset.sectionLock;
    }
    sectionLockRef.current = null;
  }, [name]);

  useEffect(() => {
    const sentinel = navSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const siteNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setNavStuck(!entry.isIntersecting && entry.boundingClientRect.top <= siteNavHeight + 2);
      },
      { rootMargin: `-${siteNavHeight}px 0px 0px 0px`, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [name, sections.length]);

  const startSectionJump = useCallback((next: SectionKey, behavior: ScrollBehavior = 'smooth') => {
    jumpCleanupRef.current?.();
    jumpCleanupRef.current = null;
    jumpTargetRef.current = next;
    const afterSkins = isSectionAfterSkins(next);
    if (afterSkins) skinsLoadPausedRef.current = true;
    setJumpTarget(next);
    setActiveSection(next);

    const target = document.getElementById(`event-section-panel-${next}`);
    if (!target) {
      clearJumpLock();
      return;
    }
    const targetTop = () => {
      const siteNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
      const stickyHeight = stickyNavRef.current?.getBoundingClientRect().height || 44;
      return Math.max(0, target.getBoundingClientRect().top + window.scrollY - siteNavHeight - stickyHeight - 12);
    };
    const top = targetTop();
    const maxTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (Math.abs(window.scrollY - Math.min(top, maxTop)) <= 1) {
      clearJumpLock();
      if (behavior === 'smooth') markSectionLanded(next);
      return;
    }

    // An interruption ends the jump where the reader took over; only the scroll's own end (or
    // the timer standing in for it) is a landing.
    const onDone = () => clearJumpLock();
    const completed = () => {
      clearJumpLock();
      // The banner or furniture can finish loading during the long jump past Skins.
      // Correct that shift only on a completed jump, never after the reader interrupts it.
      if (afterSkins && behavior === 'smooth') {
        const landed = targetTop();
        if (Math.abs(landed - top) > 1) window.scrollTo({ top: landed, behavior: 'instant' });
      }
      if (behavior === 'smooth') markSectionLanded(next);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isScrollInterruptionKey(event.key)) clearJumpLock();
    };
    // The animation preference, banner and localized names can change the height above
    // Furniture, Materials and the sections below Skins. Keep headings clear of the sticky bar.
    const settle = (next === 'stages' || next === 'furniture' || afterSkins) && behavior === 'auto'
      ? new ResizeObserver(() => window.scrollTo({ top: targetTop(), behavior: 'instant' }))
      : null;
    if (settle && contentRef.current) {
      settle.observe(contentRef.current);
      const header = document.querySelector('.page-header');
      if (header) settle.observe(header);
    }
    const timer = window.setTimeout(completed, settle || behavior === 'smooth' ? 1500 : 200);
    if (!settle) window.addEventListener('scrollend', completed, { once: true });
    window.addEventListener('pointerdown', onDone, { passive: true });
    window.addEventListener('wheel', onDone, { passive: true });
    window.addEventListener('touchstart', onDone, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    jumpCleanupRef.current = () => {
      settle?.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onDone);
      window.removeEventListener('scrollend', completed);
      window.removeEventListener('wheel', onDone);
      window.removeEventListener('touchstart', onDone);
      window.removeEventListener('keydown', onKeyDown);
    };

    window.scrollTo({ top, behavior });
  }, [clearJumpLock, markSectionLanded]);

  const activeImage = shownImages[0];
  const displayTitle = eventName ?? announcedEventName ?? eventTitle(name).replace(/\s+Rerun$/i, '');
  const { pack } = useContext(SiteTextContext);
  const eventKind = eventKindLabel(name, pack);

  const rewardTypes = Array.from(new Set(rewardStores.map((s) => s.type)));
  // One list for the Tabs and for reading a link: All only when there are blocks to total.
  const rewardTabs = rewardTabsFor(rewardTypes, extras, rewardStores.some(store => store.items.length > 0 && !store.mail?.includedInLogin));
  // The tabs keep their English values (links read them) and show their names in the reader's language.
  const shownRewardTabs = rewardTabs.map(tab => ({ ...tab, label: rewardLabel(tab.value) }));
  const [chosenRewardTab, setRewardTab] = useState<string>(ALL_TAB);
  /* The reward tab on screen, derived like the section: an event whose rewards are only
     an announcement has no All and opens on its first tab. */
  const activeRewardTab = shownRewardTab(chosenRewardTab, rewardTabs) ?? ALL_TAB;
  function jumpToSection(next: SectionKey) {
    setLink(eventLink(next, activeRewardTab, rewardTabs));
    startSectionJump(next, 'smooth');
  }
  function changeRewardTab(next: string) {
    hold.capture();
    setRewardTab(next);
    setLink(eventLink('rewards', next, rewardTabs));
  }

  /* Deep links (#banner, #furniture, #stages, #rewards, #rewards/packs, #skins, #music, #packs, #news, #pvs)
     select any reward sub-tab and jump smoothly to the target section. */
  useEffect(() => {
    const sectionKeys = sections.map((s) => s.key);
    let pendingFrame = 0;
    const follow = (instant = false) => {
      const link = readEventLink(window.location.hash, sectionKeys, rewardTabs);
      if (!link) return;
      jumpTargetRef.current = link.section;
      if (isSectionAfterSkins(link.section)) skinsLoadPausedRef.current = true;
      setJumpTarget(link.section);
      setActiveSection(link.section);
      if (link.rewardTab !== undefined) setRewardTab(link.rewardTab);
      cancelAnimationFrame(pendingFrame);
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        startSectionJump(link.section, instant ? 'auto' : 'smooth');
      });
    };
    if (window.location.hash) follow(true);
    else setActiveSection(sections[0]?.key ?? null);
    const onHash = () => follow(false);
    window.addEventListener('hashchange', onHash);
    return () => {
      cancelAnimationFrame(pendingFrame);
      window.removeEventListener('hashchange', onHash);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  /* Scroll-spy via requestAnimationFrame: highlights the current section in the sticky navbar
     without mutating history or stealing focus while scrolling. */
  useEffect(() => {
    const root = contentRef.current;
    if (!root || sections.length <= 1) return;
    let frame = 0;
    const updateSection = () => {
      if (jumpTargetRef.current !== null || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (jumpTargetRef.current !== null) return;
        const siteNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
        const stickyHeight = stickyNavRef.current?.getBoundingClientRect().height || 44;
        const edge = siteNavHeight + stickyHeight + 28;
        const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-event-section]'));
        if (nodes.length === 0) return;
        const scrollRoot = document.documentElement;
        const atEnd = scrollRoot.scrollHeight > window.innerHeight
          && scrollRoot.scrollHeight - window.innerHeight - window.scrollY <= 4;
        const current = atEnd
          ? nodes[nodes.length - 1]
          : nodes.filter((node) => node.getBoundingClientRect().top <= edge).pop() ?? nodes[0];
        const key = current?.dataset.eventSection as SectionKey | undefined;
        if (key) setActiveSection(key);
      });
    };
    window.addEventListener('scroll', updateSection, { passive: true });
    window.addEventListener('resize', updateSection);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', updateSection);
      window.removeEventListener('resize', updateSection);
    };
  }, [name, sections.length]);

  const rewardTotals = computeRewardTotals(rewardStores, materialOrder);
  const pendingNote = localBanner ? lineup ? null : lineupPendingNote({}) : typeof lineupPending === 'string' ? lineupPending : lineupPending ? lineupPendingNote({}) : null;
  // Older prepared releases coupled the CN reward notice to date confirmation. The page header
  // owns date status; this note describes reward provenance.
  const noteKind = typeof rewardNote === 'string' ? legacyRewardNote(rewardNote) : rewardNote;
  const legacyNote = typeof rewardNote === 'string' ? rewardNote.replace('Global dates and rewards await confirmation', 'Global rewards await confirmation') : null;
  const rewardNoteText = noteKind
    ? noteKind.kind === 'original' ? text('rewards.note.original', { event: official.event(noteKind.event)?.name ?? eventTitle(noteKind.event) })
      : text(`rewards.note.${noteKind.kind}`)
    : legacyNote;
  // The saved rewards image is drawn in English (lib/events/rewardSummaryImage.ts), so its note is too.
  const rewardNoteEnglish = noteKind
    ? formatMessage(EVENT_TEXT.messages[`rewards.note.${noteKind.kind}`], noteKind.kind === 'original' ? { event: eventTitle(noteKind.event) } : undefined, 'en')
    : legacyNote;
  const activeStores = rewardStores.filter((s) => s.type === activeRewardTab);

  const [activeSkinKey, setActiveSkinKey] = useState<string | null>(null);
  const [shownSkinsCount, setShownSkinsCount] = useState(INITIAL_SKIN_BATCH);
  const [skinQuery, setSkinQuery] = useState('');
  useEffect(() => { setShownSkinsCount(INITIAL_SKIN_BATCH); setSkinQuery(''); }, [name]);
  /* Narrowing a long outfit list can shorten the page under the reader: the hold keeps
     what their scroll position needs, captured in the handler before the list changes. */
  const skinHold = useSwitchHold(name);
  const searchSkins = (value: string) => {
    skinHold.capture();
    setSkinQuery(value);
    setShownSkinsCount(INITIAL_SKIN_BATCH);
  };
  const skinSearchable = skins.length > INITIAL_SKIN_BATCH;
  const shownSkins = useMemo(() => {
    const query = skinQuery.trim();
    if (!query) return skins;
    return skins.filter((skin) => matchesSearch(`${skin.model || ''} ${skin.name} ${skin.series} ${(skin.searchAliases || []).join(' ')}`, query));
  }, [skins, skinQuery]);
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const announced = (operator: string) => announcedOperators.find(op => op.name === operator);
  const announcedPreview = preview && announced(preview.name);
  const [previewSceneOpen, setPreviewSceneOpen] = useState(false);
  const closePreview = useCallback(() => setPreview(null), []);
  const visibleShops = regionalSkinCollections(outfitShops, schedule, server);
  const shopKeys = new Set(visibleShops.flatMap(shop => shop.skinIds));

  // Stable visual order of skins across outfit shops + remaining skins, for prev/next cycling.
  const orderedSkins = useMemo(() => {
    const seen = new Set<string>();
    const list: Skin[] = [];
    for (const shop of visibleShops) {
      for (const skin of shownSkins) {
        const k = skinKey(skin);
        if (shop.skinIds.includes(k) && !seen.has(k)) { seen.add(k); list.push(skin); }
      }
    }
    for (const skin of shownSkins) {
      const k = skinKey(skin);
      if (!seen.has(k)) { seen.add(k); list.push(skin); }
    }
    return list;
  }, [shownSkins, visibleShops]);

  const activeSkinIndex = activeSkinKey ? orderedSkins.findIndex((s) => skinKey(s) === activeSkinKey) : -1;
  const activeSkin = activeSkinIndex >= 0 ? orderedSkins[activeSkinIndex] : null;
  const cycleSkin = useCallback((delta: number) => {
    if (orderedSkins.length <= 1 || activeSkinIndex < 0) return;
    const nextIndex = (activeSkinIndex + delta + orderedSkins.length) % orderedSkins.length;
    setActiveSkinKey(skinKey(orderedSkins[nextIndex]));
  }, [orderedSkins, activeSkinIndex]);

  const skinCards = (items: Skin[], limit?: number) => {
    const slice = limit !== undefined ? items.slice(0, limit) : items;
    if (slice.length === 0) return null;
    return (
      <div className="event-detail-skins">
        {slice.map((skin) => {
          const prices = parsePrices(skin.howToObtain);
          return (
            <button
              type="button"
              key={skinKey(skin)}
              className="btn-bare event-detail-skin-item"
              aria-haspopup="dialog"
              onClick={() => setActiveSkinKey(skinKey(skin))}
            >
              <div className="event-detail-skin-art">
                {skin.image && (
                  <ResponsiveSkinArtwork
                    src={skin.image}
                    alt={officialNames.outfitName(skin)}
                    width={480}
                    height={360}
                    sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 230px"
                  />
                )}
              </div>
              <span className="event-detail-skin-copy">
                <span className="event-detail-skin-name" lang={officialNames.outfit(skin.skinId) ?? officialNames.outfitByName(skin.model, skin.name) ? officialNames.lang : undefined}>{skin.model ? `${officialNames.operatorName(skin.model)} — ${officialNames.outfitName(skin)}` : officialNames.outfitName(skin)}</span>
                {prices.length > 0 ? (
                  <span className="hint">
                    <PriceDisplay prices={prices} />
                  </span>
                ) : skin.howToObtain ? (
                  <span className="hint">{acquisitionText(skin.howToObtain, officialNames)}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  /* The banner card's title: its name, its leading tag ("[Celebration]") apart on the right. */
  const bannerTag = bannerName ? /^\[([^\]]+)\]\s*/.exec(bannerName) : null;
  const bannerTitle = { title: bannerName ? bannerName.slice(bannerTag?.[0].length ?? 0) : '', tag: bannerTag?.[1] ?? null };
  const extraOperators = [...welfareOperators.map(op => ({ ...op, kind: 'welfare' as const })), ...rewardOperators.map(op => ({ ...op, kind: 'free' as const }))];
  const bannerRateGroups = splitEventBannerRates(featuredOperators);
  const [wideBanner, setWideBanner] = useState<boolean>(() => Boolean(shownBannerImage && (releaseTiming === 'estimated' || /[-_]cn\./i.test(shownBannerImage))));
  useEffect(() => {
    setWideBanner(Boolean(shownBannerImage && (releaseTiming === 'estimated' || /[-_]cn\./i.test(shownBannerImage))));
  }, [shownBannerImage, releaseTiming]);
  const usePanoramicLayout = wideBanner && Boolean(shownBannerImage);
  // A rate-up or returning portrait: up to 128px beside the banner's art, 88 elsewhere
  // (events.css sizes it). The welfare and free operators keep 88.
  const lineupTile = bannerName && !usePanoramicLayout ? 128 : 88;
  const [isSemiSquashed, setIsSemiSquashed] = useState(false);
  const [inlineChibiHint, setInlineChibiHint] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 740px) and (max-width: 959px)');
    setIsSemiSquashed(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsSemiSquashed(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const chibiByName = useMemo(() => {
    const map = new Map<string, DormOperatorChibi>();
    for (const c of [...dormChibis, ...returningChibis]) {
      const k = c.name.toLowerCase();
      if (!map.has(k)) map.set(k, c);
    }
    return map;
  }, [dormChibis, returningChibis]);

  const chibisForNames = useCallback((names: readonly string[]) => {
    const out: DormOperatorChibi[] = [];
    for (const opName of names) {
      const found = chibiByName.get(opName.toLowerCase());
      if (found && !out.some((c) => c.name === found.name)) out.push(found);
    }
    return out;
  }, [chibiByName]);

  const allBannerChibis = useMemo(() => {
    const ordered = chibisForNames([
      ...bannerRateGroups.featured.map((op) => op.name),
      ...bannerRateGroups.returning.map((op) => op.name),
      ...welfareOperators.map((op) => op.name),
      ...rewardOperators.map((op) => op.name),
    ]);
    if (localBanner) return ordered;
    for (const c of [...dormChibis, ...returningChibis]) {
      if (!ordered.some((existing) => existing.name === c.name)) ordered.push(c);
    }
    return ordered;
  }, [chibisForNames, bannerRateGroups, welfareOperators, rewardOperators, dormChibis, returningChibis, localBanner]);

  const { enabled: animationsEnabled, reduced: reducedAnimations } = useEventAnimationPreference();
  const holdAnimationToggle = useHeldPlace();
  const animationControl = useRef<HTMLInputElement | null>(null);
  const animationToggle = (
    <label className="check">
      <input type="checkbox" checked={animationsEnabled} disabled={reducedAnimations} onChange={event => {
        animationControl.current = event.currentTarget;
        holdAnimationToggle(event.currentTarget);
        setInlineChibiHint(null);
        setSetting('eventAnimations', event.currentTarget.checked);
      }} />
      <span>{text('page.animations')}{reducedAnimations && <small className="event-animation-note">{text('page.animationsReduced')}</small>}</span>
    </label>
  );
  // Both modes need the lounge. Animation controls playback, never the artwork.
  const [Lounge, setLounge] = useState<typeof BannerLounge | null>(null);
  const loadLounge = hydrated && availableSections.banner && allBannerChibis.length > 0;
  useEffect(() => {
    if (!loadLounge || Lounge) return;
    let active = true;
    void import('@/components/events/EventBannerChibiLounge').then(module => {
      if (!active) return;
      // The first load can add several rows above Furniture after the chunk arrives.
      holdAnimationToggle(animationControl.current);
      setLounge(() => module.default);
    }).catch(() => { /* Keep the operator tiles when the optional chunk is unavailable. */ });
    return () => { active = false; };
  }, [loadLounge, Lounge, holdAnimationToggle]);
  const EventBannerChibiLounge = loadLounge ? Lounge : null;
  const showLounge = EventBannerChibiLounge && !isSemiSquashed;
  const hasDormAnimation = dormChibis.length > 0 || extras.furniture.some(set => dormSceneBase(set.themeId));

  const renderLineupBody = (tiles: ReactNode, names: readonly string[]) => {
    if (!EventBannerChibiLounge || !isSemiSquashed) return tiles;
    const groupChibis = chibisForNames(names);
    if (groupChibis.length === 0) return tiles;
    return (
      <div className="event-lineup-with-chibis">
        {tiles}
        <EventBannerChibiLounge chibis={groupChibis} layout="compact" onStatusChange={setInlineChibiHint} />
      </div>
    );
  };

  const showSemiSquashedHint = EventBannerChibiLounge && isSemiSquashed;
  const hasRateUpHeader = !pendingNote && bannerRateGroups.featured.length > 0;
  const semiSquashedHintEl = showSemiSquashedHint ? (
    <span className="event-banner-chibis-hint event-lineup-chibi-hint" aria-live="polite">
      {animationsEnabled ? inlineChibiHint ?? text('lineup.tapChibis') : text('chibis.still')}
    </span>
  ) : null;

  const pairRewardChibis = !bannerName && isRerun(name);
  const renderRewardOperators = (operators: EventWelfareOperator[]) => {
    const tiles = (
      <div className="event-detail-featured-ops">
        {operators.map(op => {
          const tile = (
            <OperatorTile key={op.name} name={op.name} rarity={op.rarity} announcedClass={announced(op.name)?.class} size={88} onPreview={setPreview}>
              {op.rarity >= 1 && op.rarity <= 6 && (
                <span className="event-detail-featured-meta"><Rarity n={op.rarity as 1 | 2 | 3 | 4 | 5 | 6} /></span>
              )}
              <span className="event-detail-extra-how"><Words text={op.task ?? (op.source === name ? text('lineup.missions') : op.source)} /></span>
            </OperatorTile>
          );
          const chibi = pairRewardChibis && chibiByName.get(op.name.toLowerCase());
          return chibi && EventBannerChibiLounge ? (
            <div key={op.name} className="event-reward-pair">
              {tile}
              <EventBannerChibiLounge chibis={[chibi]} layout="paired" />
            </div>
          ) : tile;
        })}
      </div>
    );
    return pairRewardChibis ? tiles : renderLineupBody(tiles, operators.map(op => op.name));
  };

  const welfareAndFreeLineups = (
    <>
      {welfareOperators.length > 0 && (
        <div className="event-detail-lineup is-given">
          <h4>
            {text('lineup.welfare', { count: welfareOperators.length })}
            {!pairRewardChibis && !hasRateUpHeader && semiSquashedHintEl}
          </h4>
          {renderRewardOperators(welfareOperators)}
        </div>
      )}
      {rewardOperators.length > 0 && (
        <div className="event-detail-lineup is-given">
          <h4>{text('lineup.free', { count: rewardOperators.length })}</h4>
          {renderRewardOperators(rewardOperators)}
        </div>
      )}
    </>
  );
  const ticketEntries = Object.entries(tickets);
  const selectorCallout = ticketEntries.length > 0 ? (
    <div className="panel event-selector-callout">
      <div className="event-selector-callout-head">
        <div>
          <h4 className="event-selector-callout-title">{text('selector.title')}</h4>
          <p className="hint">{text('selector.hint')}</p>
        </div>
        <Link className="ghost btn-sm" prefetch={false} href="/selector-tickets">
          {text('selector.guide')}
        </Link>
      </div>
      <div className="event-selector-callout-list">
        {ticketEntries.map(([ticketName, detail]) => (
          <RewardClick key={ticketName} name={ticketName} className="panel event-selector-callout-item">
            {detail.iconPath && (
              <Image className="event-selector-callout-icon" src={detail.iconPath} alt="" width={40} height={40} />
            )}
            <span className="event-selector-callout-copy">
              <span className="event-selector-callout-name">{ticketDisplayName(ticketName)}</span>
              <span className="event-selector-callout-meta">
                {detail.acquisition && (
                  <span className={`event-selector-acquisition event-selector-acquisition-${detail.acquisition}`}>
                    {detail.acquisition === 'paid' ? text('selector.shop') : text('selector.free')}
                  </span>
                )}
                <span className="hint">{text('selector.count', { count: detail.operators.length })}</span>
              </span>
            </span>
          </RewardClick>
        ))}
      </div>
    </div>
  ) : null;


  const metaPath = `/events/${encodeURIComponent(name)}`;
  const metaDescription = `${name}, an Arknights event${dateRange ? ` (${dateRange})` : ''}: its banner, rewards, outfits and news.`;
  // An event with no banner card opens on its rewards: its own poster leads them, whole, where the
  // page's backdrop only shows it cropped and dimmed.
  const rewardPoster = sections[0]?.key === 'rewards' ? eventArt ?? poster : null;
  const metaImage = menuArt ?? images[0] ?? poster ?? bannerImage ?? null;
  const metaPicture = metaImage ? (/^https?:\/\//.test(metaImage) ? metaImage : contentUrl(metaImage)) : null;

  return (
    <RewardDetailsProvider tickets={tickets} onPreviewOpenChange={setPreviewSceneOpen}>
      <PageAudio selection={eventTrack} musicId={musicId} pageKey={`event:${name}`} preference="eventMusic" entranceFolder={entrance?.folder} suspended={previewSceneOpen} />
      <PageMeta title={announcedEventName ?? name} description={metaDescription} path={metaPath} image={metaImage}
        jsonLd={eventJsonLd({ name, description: metaDescription, path: metaPath, image: metaPicture })} />
      <div className={activeImage ? 'event-page artwork-page' : 'event-page'}>
      {activeImage && <div className="event-page-art" data-event-entrance-art={menuArt ? entrance?.id : undefined}
        data-event-entrance-folder={menuArt ? entrance?.folder : undefined} aria-hidden="true">
        <Image key={activeImage} src={activeImage} alt="" fill sizes="100vw" style={{ objectFit: 'cover' }}
          onError={() => { if (activeImage === menuArt) setFailedMenu(menuArt); }} />
      </div>}
      <PageHeader slim={!!activeImage} inlineTrail={!!activeImage} className={activeImage ? 'artwork-heading' : undefined}
        back={{ href: '/schedule', label: text('page.events') }}
        eyebrow={<><Link prefetch={false} href="/schedule">{text('page.events')}</Link>{activeImage && eventKind ? ` // ${eventKind}` : ''}</>}
        title={eventName ? <span lang={eventLang}>{eventName}</span> : activeImage || announcedEventName ? displayTitle : name}
        sub={<MetaParts parts={[text(mode ? 'page.launch' : 'page.release', { date: launchDate }), launchDate && timingLabel(releaseTiming), announcedCnDate ? text('page.cnDate', { date: announcedCnDate }) : null, mode ? text('page.permanentMode') : null]} />}
      />

      <main className="event-detail-layout">
        {/* Scrollable page with a sticky jump-point navbar; all available sections render sequentially. */}
        <div className="event-detail-right" ref={contentRef}>
          {((sections.length > 1 && activeSection) || launchCard || entrance || lobby?.choices || isObliteration) && (
            <>
              <div ref={navSentinelRef} className="event-nav-sentinel" aria-hidden="true" />
              <div ref={stickyNavRef} className="event-detail-sticky-nav" data-stuck={navStuck ? 'true' : undefined}>
                <div className="event-detail-nav">
                  {sections.length > 1 && activeSection && (
                    <nav className="event-jump-nav" aria-label={text('page.sections')} onKeyDown={event => carouselKeys(event)}>
                      {sections.map((section) => (
                        <button
                          key={section.key}
                          type="button"
                          id={`event-section-tab-${section.key}`}
                          data-news-regions={section.key === 'news' ? regionalNews : undefined}
                          className="btn-bare event-jump-link"
                          aria-current={activeSection === section.key ? 'true' : undefined}
                          onClick={() => jumpToSection(section.key)}
                        >
                          {text(`section.${section.key}`)}
                        </button>
                      ))}
                    </nav>
                  )}
                  {isObliteration ? <ObliterationActions>{launchAction}</ObliterationActions> : <div className="event-media-actions">
                    <EventIntroActions name={name} server={server} entrance={entrance} choices={lobby?.choices}
                      musicId={eventTrack?.cid ?? musicId} onReplay={() => setPickedTrack(null)}
                      onMusic={cid => { setPickedTrack(null); setPickedMusic({ event: name, cid }); }} />
                    {launchAction}
                  </div>}
                </div>
              </div>
            </>
          )}
          {sections.length === 0 && <p className={activeImage ? 'notice' : 'hint'}>{text('page.empty')}</p>}

          {availableSections.overview && mode && (
            <section id="event-section-panel-overview" data-event-section="overview" className="op-section">
              <EventModeOverview key={name} mode={mode} />
            </section>
          )}

          {availableSections.banner && (bannerName || extraOperators.length > 0) && (
            <section id="event-section-panel-banner" data-event-section="banner" className="op-section event-detail-operators">
              {/* One card: banner name and tag, banner art beside rate-up, returning limited,
                  and welfare/free operator lineups. Every operator opens the operator preview. */}
              <div className="panel event-section-card artwork-glass event-banner-card">
                {bannerName ? <>
                  <div className="event-section-head">
                    <h3 className="entity-title entity-title-name" lang={bannerTitleName ? ownBanner?.name ? ownBanner.lang : official.lang : undefined}>{bannerTitleName ?? announcedBannerName ?? bannerTitle.title}</h3>
                    {shownBannerDates && <span className="hint event-banner-dates"><MetaParts parts={[
                      text('page.bannerDates', { dates: shownBannerDates.dateRange }), timingLabel(shownBannerDates.releaseTiming),
                    ]} /></span>}
                    <div className="event-banner-actions">
                      {allBannerChibis.length > 0 && animationToggle}
                      {announcementSource && !localBanner && (
                        <a className="ghost btn-sm" href={`/pull-planner?banner=${encodeURIComponent(bannerName)}`} target="_blank" rel="noopener noreferrer">
                          {text('lineup.plan')}
                        </a>
                      )}
                      {notice && <a className="ghost btn-sm" href={notice} target="_blank" rel="noreferrer">{text('details.sourceLink')}</a>}
                      <a
                        className="ghost btn-sm"
                        href={`/gacha-simulator?banner=${encodeURIComponent(bannerName)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {text('lineup.gacha')}
                      </a>
                      {bannerTitle.tag && <span className="event-banner-tag">[{bannerTitle.tag}]</span>}
                    </div>
                  </div>
                  <div className={`event-banner-body${usePanoramicLayout ? ' is-panoramic' : ' is-balanced-two'}`}>
                    <div className="event-banner-media">
                      {/* Natural proportions when art is published (no grey letterbox on wide CN banners);
                          holds a 1024/559 placeholder frame only when art is not published yet. */}
                      <div className={`event-detail-banner-art-wrap${shownBannerImage ? '' : ' is-empty'}`}>
                        {shownBannerImage && (
                          <Image
                            src={shownBannerImage}
                            alt={bannerTitleName ?? bannerName}
                            // The box the art will fill before it arrives: the usual 1024x559 banner,
                            // or the wide CN one this page already expects. A fixed 1560x500 grew the
                            // page by 75-150px when a standard banner loaded, under the reader.
                            width={wideBanner ? 1560 : 1024}
                            height={wideBanner ? 500 : 559}
                            sizes={usePanoramicLayout ? '(max-width: 1200px) 100vw, 1152px' : '(max-width: 960px) 100vw, 680px'}
                            className="event-detail-banner-art-img"
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                                setWideBanner(img.naturalWidth / img.naturalHeight >= 2.2);
                              }
                            }}
                          />
                        )}
                      </div>
                    </div>
                    <div className={usePanoramicLayout ? 'event-banner-panoramic-row' : 'event-banner-lineups'}>
                      {pendingNote ? <p className="hint">{pendingNote}</p>
                        : Object.entries(bannerRateGroups).map(([group, operators]) => operators.length > 0 && (
                          <div key={group} className="event-detail-lineup">
                            <h4>
                              {group === 'returning' ? <>{text('lineup.returning')} <InfoPopover label={text('lineup.returningAbout')}><p>{text('lineup.returningNote')}</p></InfoPopover></> : text('lineup.rateUp')}
                              {group === 'featured' && semiSquashedHintEl}
                            </h4>
                            {renderLineupBody(
                              <div className="event-detail-featured-ops">
                                {operators.map(op => <OperatorTile key={`${op.rarity}-${op.name}`} name={op.name} rarity={op.rarity} announcedClass={announced(op.name)?.class} size={lineupTile} onPreview={setPreview}>
                                  <span className="event-detail-featured-meta">
                                    <Rarity n={op.rarity} />
                                    {op.percent !== null && <><span aria-hidden="true">·</span><span className="event-detail-featured-pct">{+op.percent.toFixed(1)}%</span></>}
                                  </span>
                                </OperatorTile>)}
                              </div>,
                              operators.map((op) => op.name),
                            )}
                          </div>
                        ))}
                      {welfareAndFreeLineups}
                      {showLounge && usePanoramicLayout && !bannerRateGroups.returning.length && (
                        <EventBannerChibiLounge chibis={allBannerChibis} />
                      )}
                    </div>
                  </div>
                  {showLounge && (!usePanoramicLayout || bannerRateGroups.returning.length > 0) && (
                    <EventBannerChibiLounge chibis={allBannerChibis} className="event-banner-chibis-footer" />
                  )}
                </> : (
                  <>
                    <div className="event-section-head">
                      <h3 className="entity-title entity-title-name">{text('lineup.operators')}</h3>
                      {allBannerChibis.length > 0 && animationToggle}
                    </div>
                    <div className="event-banner-lineups">
                      {welfareAndFreeLineups}
                    </div>
                    {showLounge && !pairRewardChibis && (
                      <EventBannerChibiLounge chibis={allBannerChibis} className="event-banner-chibis-footer" />
                    )}
                  </>
                )}
              </div>
              {announcedPreview ? <AnnouncedOperatorPreview operator={announcedPreview} onClose={closePreview} /> : preview && <LazyOperatorPreview key={preview.name} item={preview} onClose={closePreview} nativeModal />}
            </section>
          )}

          {availableSections.furniture && (
            <section id="event-section-panel-furniture" data-event-section="furniture" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head">
                  <h3 className="entity-title entity-title-name">{text('section.furniture')}</h3>
                  {hasDormAnimation && animationToggle}
                </div>
                <EventFurniture sets={extras.furniture} chibis={dormChibis} />
              </div>
            </section>
          )}

          {availableSections.stages && stageWindow && (
            <section id="event-section-panel-stages" data-event-section="stages" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head">
                  <h3 className="entity-title entity-title-name">{text('section.stages')}</h3>
                  <FarmingDates row={stageWindow} />
                </div>
                <EventStageDrops stages={stageWindow.stages} />
              </div>
            </section>
          )}

          {availableSections.rewards && (
            <section id="event-section-panel-rewards" data-event-section="rewards" className="op-section">
              <div className="panel event-section-card artwork-glass" ref={hold.ref} style={hold.style}>
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.rewards')}</h3></div>
                {rewardPoster && <Image className="event-rewards-poster" src={rewardPoster} alt="" width={1024} height={328} sizes="(max-width: 1280px) 100vw, 1224px" />}
                {rewardNoteText && <p className="hint event-reward-note">{rewardNoteText}</p>}
                <Tabs
                  label={text('rewards.tabs')}
                  id="event-store"
                  className="event-rewards-tabs"
                  value={activeRewardTab}
                  onChange={changeRewardTab}
                  options={shownRewardTabs}
                />
                <div {...tabPanelProps('event-store', activeRewardTab)}>
                  {activeRewardTab === ALL_TAB ? (
                    summary && summary.rows.length ? <RewardSummaryCard welfare={welfareOperators} skins={skins} eventName={name} summary={summary} artwork={rewardImageArt} rewardNote={rewardNoteEnglish} /> : <RewardTotalsRow totals={rewardTotals} />
                  ) : activeRewardTab === EXTRA_TABS.notices ? (
                    <EventNotices notices={extras.notices} />
                  ) : activeRewardTab === TABLE_REWARD_LABEL.mail ? (
                    activeStores.map(store => <div key={store.name} className="event-reward-block">
                      <h3 className="event-reward-block-title">{store.name}</h3>
                      {store.mail && <p className="hint">
                        {store.mail.region === 'CN' ? text('rewards.mailCn') : text('rewards.mailGlobal')} · <a href={store.mail.source} target="_blank" rel="noreferrer">{text('rewards.officialNotice')}</a>
                      </p>}
                      {store.mail?.includedInLogin && <p className="hint">{text('rewards.inLogin')}</p>}
                      {store.mail?.lines.map(line => <p className="hint" key={line}>{line}</p>)}
                      {store.items.length > 0 && <RewardStorePanelGrid items={store.items} />}
                    </div>)
                  ) : (
                    activeStores.length > 1
                      ? activeStores.map((store) => (
                        <div key={store.name} className="event-reward-block">
                          <h3 className="event-reward-block-title">{store.name}</h3>
                          {store.note && <p className="hint">{store.note}</p>}
                          {loginDetails[store.name]?.days.length
                            ? <EventLoginDays details={loginDetails[store.name]} />
                            : <>{loginDetails[store.name]?.description && <p className="hint">{loginDetails[store.name].description}</p>}<RewardStorePanelGrid items={store.items} /></>}
                        </div>
                      ))
                      : <>
                        {activeStores[0]?.note && <p className="hint">{activeStores[0].note}</p>}
                        {activeStores[0] && loginDetails[activeStores[0].name]?.days.length
                          ? <EventLoginDays details={loginDetails[activeStores[0].name]} />
                          : <RewardStorePanelGrid items={activeStores[0]?.items ?? []} />}
                      </>
                  )}
                </div>
                {selectorCallout}
              </div>
            </section>
          )}

          {medals && <EventMedals key={name} data={medals} />}

          {availableSections.skins && (
            <section id="event-section-panel-skins" data-event-section="skins" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.skins')}</h3></div>
                {globalPredicted && <p className="hint">{text('skins.cnNote')}</p>}
                {skinSearchable && <SearchInput className="event-skin-search" label={text('skins.search')} name="event-skin-search" placeholder={text('skins.placeholder')} value={skinQuery} onChange={searchSkins} />}
                <div ref={skinHold.ref} style={skinHold.style}>
                {(() => {
                  if (shownSkins.length === 0) return <p className="hint" role="status">{text('skins.noMatch', { query: skinQuery.trim() })}</p>;
                  let remaining = shownSkinsCount;
                  const shopBlocks = visibleShops.map((shop) => {
                    const matched = shownSkins.filter((skin) => shop.skinIds.includes(skinKey(skin)));
                    if (matched.length === 0 || remaining <= 0) return null;
                    const take = Math.min(remaining, matched.length);
                    remaining -= take;
                    return (
                      <section key={shop.id} className="event-skin-shop-group">
                        <h3>{acquisitionText(shop.name.slice(name.length + 3), officialNames)}</h3>
                        <p className="hint">
                          {shop.start} – {shop.end}{shop.estimated && ` · ${shop.sourceRegion === 'cn' ? text('skins.cnEstimate') : text('skins.estimated')}`}
                          {shop.source && <> · <a href={shop.source} target="_blank" rel="noreferrer">{text('skins.shopNotice')}</a></>}
                        </p>
                        {skinCards(matched, take)}
                      </section>
                    );
                  });
                  const otherSkins = shownSkins.filter((skin) => !shopKeys.has(skinKey(skin)));
                  const otherTake = Math.max(0, Math.min(remaining, otherSkins.length));
                  const hasShopBlocks = shopBlocks.some(Boolean);
                  const otherHeading = otherSkins.every((skin) => isNonShopReward(skin))
                    ? text('skins.eventReward', { count: otherSkins.length })
                    : text('skins.other');
                  return (
                    <>
                      {shopBlocks}
                      {otherTake > 0 && (hasShopBlocks ? (
                        <section className="event-skin-shop-group">
                          <h3>{otherHeading}</h3>
                          {skinCards(otherSkins, otherTake)}
                        </section>
                      ) : skinCards(otherSkins, otherTake))}
                      <LoadOnScroll
                        shown={Math.min(shownSkinsCount, orderedSkins.length)}
                        total={orderedSkins.length}
                        paused={skinsLoadPaused}
                        onMore={() => {
                          if (!skinsLoadPausedRef.current) {
                            setShownSkinsCount((count) => count + INITIAL_SKIN_BATCH);
                          }
                        }}
                      />
                    </>
                  );
                })()}
                </div>
              </div>
            </section>
          )}

          {availableSections.music && (
            <section id="event-section-panel-music" data-event-section="music" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.music')}</h3></div>
                <EventAlbums key={name} albums={albums} onSelect={song => setPickedTrack({ event: name, song })} />
              </div>
            </section>
          )}

          {availableSections.packs && (
            <section id="event-section-panel-packs" data-event-section="packs" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.packs')}</h3></div>
                <EventPacks groups={extras.packs} preview={cosmeticPreview} onPreviewOpenChange={setPreviewSceneOpen} />
                {!availableSections.rewards && selectorCallout}
              </div>
            </section>
          )}

          {availableSections.news && (
            <section id="event-section-panel-news" data-event-section="news" data-news-regions={regionalNews} className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.news')}</h3></div>
                <EventNews news={news} board={board} articles={articles} />
              </div>
            </section>
          )}

          {availableSections.pvs && (
            <section id="event-section-panel-pvs" data-event-section="pvs" className="op-section">
              <div className="panel event-section-card artwork-glass">
                <div className="event-section-head"><h3 className="entity-title entity-title-name">{text('section.pvs')}</h3></div>
                <EventVideos videos={videos} run={isRerun(name) ? 'rerun' : 'launch'} />
              </div>
            </section>
          )}

        </div>
      </main>
      </div>

      {activeSkin && <SkinDetailDialog
        skin={activeSkin}
        onClose={() => setActiveSkinKey(null)}
        onPrev={orderedSkins.length > 1 ? () => cycleSkin(-1) : undefined}
        onNext={orderedSkins.length > 1 ? () => cycleSkin(1) : undefined}
        positionLabel={orderedSkins.length > 1 ? `${activeSkinIndex + 1} / ${orderedSkins.length}` : undefined}
        footer={<Link prefetch={false} href={`/skins?skin=${encodeURIComponent(activeSkin.name)}`}>{text('page.gallery')}</Link>}
      />}
      {openLaunchCard && <EventStartTimesDialog card={openLaunchCard} onClose={() => setOpenLaunchCard(null)} />}

    </RewardDetailsProvider>
  );
}

/* Every event on the calendar has a page, past ones included. The set used to be the
   events ongoing or upcoming when the content was exported, so a release published
   after an event ended dropped its page and every link to it hit a 404 while the
   record was still there. Only a record that is gone now leaves no page. */
export const getStaticPaths: GetStaticPaths = async () => {
  const records = getCanonicalSchedule().events;
  const listings = [...getEventCalendar(), ...records.flatMap(event => { const listing = permanentEventListing(scheduleModeRelease(event, PREDICTED_GAP_DAYS)); return listing ? [listing] : []; })];
  return {
    // Publish historical bookmarks in the immutable release as well as local ISR.
    paths: [...new Set([...listings.map(e => e.name), ...records.flatMap(e => e.aliases ?? [])])].map(slug => ({ params: { slug } })),
    fallback: 'blocking',
  };
};

async function resolveChibisByNames(candidateNames: readonly string[], limit = 5): Promise<DormOperatorChibi[]> {
  const uniqueNames: string[] = [];
  const seen = new Set<string>();
  for (const opName of candidateNames) {
    const key = opName.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueNames.push(opName);
    }
  }
  if (uniqueNames.length === 0) return [];
  let chibiIndex: Record<string, ChibiFacings>;
  try {
    chibiIndex = process.env.ARKPEDIA_WORKER === '1'
      ? readDataTable<Record<string, ChibiFacings>>('chibi-art.json')
      : (await import('@/data/chibi-art.json')).default as unknown as Record<string, ChibiFacings>;
  } catch {
    return [];
  }
  const roster = getAllOperators();
  const result: DormOperatorChibi[] = [];
  for (const opName of uniqueNames) {
    if (result.length >= limit) break;
    const op = roster.find((o) => o.name.toLowerCase() === opName.toLowerCase());
    if (!op?.internalName) continue;
    const facings = chibiIndex[`${op.internalName}#1`] ?? chibiIndex[`${op.internalName}#2`];
    const model = facings?.walk ?? facings?.front;
    if (!model) continue;
    result.push({
      name: op.name,
      rarity: op.rarity ?? 6,
      iconPath: getOperatorIconPath(op),
      model,
    });
  }
  return result;
}

/** Resolve Spine chibis (preferring base/dorm `walk` facing) for an event's rate-up + welfare + free operators. */
async function resolveDormChibis(
  featuredOperators: readonly FeaturedOperatorRate[],
  welfareOperators: readonly EventWelfareOperator[],
  rewardOperators: readonly EventWelfareOperator[],
): Promise<DormOperatorChibi[]> {
  const rateUp = splitEventBannerRates([...featuredOperators]).featured;
  return resolveChibisByNames([
    ...rateUp.map((op) => op.name),
    ...welfareOperators.map((op) => op.name),
    ...rewardOperators.map((op) => op.name),
  ], 5);
}

/** Resolve Spine chibis for returning limited operators on a limited banner. */
async function resolveReturningChibis(featuredOperators: readonly FeaturedOperatorRate[]): Promise<DormOperatorChibi[]> {
  const returning = splitEventBannerRates([...featuredOperators]).returning;
  return resolveChibisByNames(returning.map((op) => op.name), 5);
}

/** A page from a release compiled before the Operators tab has no welfare or reward operators:
 *  the welfare ones are the Reward Tracker's published rows linked to this page (the same rows
 *  the page's own compile reads), the reward ones its own reward lists'. Resolve legacy display
 *  names through the tracker IDs before removing duplicate reward operators. */
async function withEventOperators(props: Props): Promise<Props> {
  const needsTracker = !props.welfareOperators || props.welfareOperators.some(op => !op.characterId);
  const tracker = needsTracker ? await readPublishedContentPageProps<{ freeRewards?: FreeReward[] }>('/free-op').catch(() => null) : null;
  const rewards = tracker?.freeRewards ?? [];
  let welfareOperators = props.welfareOperators;
  if (!welfareOperators) {
    // Rows from before welfare rows carried their page are linked by their event's title, as the
    // Reward Tracker links them (withWelfareEventLinks), against this page's event.
    welfareOperators = eventWelfareOperators(withWelfareEventLinks(rewards, [{ name: props.name }]), `/events/${encodeURIComponent(props.name)}`);
  }
  welfareOperators = canonicalEventWelfare(welfareOperators, rewards, welfareOperators.length ? await communityOperators() : []);
  // Recompute after resolving identity, including already-published duplicate lists.
  return { ...props, welfareOperators, rewardOperators: eventRewardOperators(props.rewardStores, welfareOperators) };
}

function withNewsArt(props: Props): Props {
  if (!props.extras) return props;
  // A release from before the servers were told apart: its items are Global's, each with its art.
  return { ...props, extras: { ...props.extras, board: (props.extras.board ?? []).map((item) => ({ ...item, server: item.server ?? 'en', name: item.name ?? null, image: item.image ?? null })),
    news: (props.extras.news ?? []).map((section) => ({ ...section, art: section.art ?? [], postArt: section.postArt ?? null })) } };
}

function bannerDateProps(banner: HeadhuntingBanner | null | undefined): Props['bannerDates'] {
  return banner?.global_date && !banner.globalForecastWithdrawn
    ? { dateRange: banner.global_date, releaseTiming: plannerBannerTiming(banner) } : null;
}

/** Older exports stored the headline and operator tab separately. Read both
 * from the schedule attached to that revision, never from a newer deployment. */
async function withReleasedDates({ sharedBannerWindows, ...props }: Props): Promise<Props> {
  if (sharedBannerWindows) return props;
  const released = await readReleasedSchedule(props);
  if (!released) return props;
  const event = released.events.find(row => row.name === props.name);
  const listing = released.eventRows.find(row => row.name === props.name);
  if (event) {
    const { global, cn } = event;
    const dateRange = global.releaseDate ?? global.dateRange ?? listing?.dateRange;
    const releaseTiming = listing?.releaseTiming ?? eventReleaseTiming(global, !!(cn?.dateRange || cn?.releaseDate), listing?.isPredicted ?? props.isPredicted);
    if (dateRange) {
      props = { ...props, dateRange, releaseTiming, isPredicted: isReleaseEstimate(releaseTiming) };
      if (global.startAt && !props.isPredicted) props.sourcedStartAt = global.startAt;
      else delete props.sourcedStartAt;
    }
  }
  const banner = getBannerForEvent(props.name, props.isPredicted ? null : props.dateRange,
    released.banners.map(row => ({ ...row, linked_event: linkedBannerEvent(row) })));
  if (banner && banner.name !== props.bannerName) {
    props = { ...props, bannerName: banner.name, bannerType: banner.pull_type, bannerImage: banner.banner_image ?? null,
      featuredOperators: getFeaturedOperatorRates(banner), lineupPending: isLineupPending(banner) ? lineupPendingNote(banner) : null };
    delete props.dormChibis;
    delete props.returningChibis;
  }
  const pool = banner ?? released.banners.find(row => row.name === props.bannerName);
  return { ...props, bannerDates: bannerDateProps(pool) };
}

EventDetailPage.restorePageProps = restoreEventPage;

function eventAnnouncement(name: string, banner: HeadhuntingBanner | null | undefined, welfareOperators: EventWelfareOperator[], cnDate: string | null) {
  const announcedOperators = banner?.announcedOperators?.filter(op => !op.existing && !getAllOperators().some(record => record.name === op.name));
  for (const op of banner?.announcedOperators ?? []) {
    if (op.acquisition === 'event' && !welfareOperators.some(row => row.name === op.name)) {
      welfareOperators.push({ name: op.name, rarity: op.rarity, task: null, source: name });
    }
  }

  return {
    welfareOperators,
    ...(banner?.announcedBannerName && { announcedBannerName: banner.announcedBannerName }),
    ...(banner?.announcedEventName && { announcedEventName: banner.announcedEventName }),
    ...(announcedOperators?.length && { announcedOperators }),
    ...(banner?.announcedRates && banner.cn_window?.timingSource && {
      announcementSource: banner.cn_window.timingSource,
      announcedCnDate: cnDate,
    }),
  };
}

const eventContent = withContentPage<Props>("/events/[slug]", async ({ params }) => {
  const slug = params?.slug as string;
  const { events: records, banners } = getCanonicalSchedule();
  const listings = [...getEventCalendar(), ...records.flatMap(event => { const listing = permanentEventListing(scheduleModeRelease(event, PREDICTED_GAP_DAYS)); return listing ? [listing] : []; })];
  const alias = records.find(record => record.aliases?.includes(slug));
  const event = listings.find(e => e.name === slug) ?? listings.find(e => e.name === alias?.name);
  if (!event) return { notFound: true };

  const name = event.name;
  const linked = getBannerForEvent(event.name, event.isPredicted ? null : event.dateRange, banners.map(banner => ({ ...banner, linked_event: linkedBannerEvent(banner) })));
  const banner = linked && announcedFeaturedBanner(linked);
  const featuredOperators = banner ? getFeaturedOperatorRates(banner) : [];
  const freeRewards = allFreeRewards(await (await import('@/lib/pulls/freeRewardCatalogue')).readFreeRewardCatalogue());
  const welfareOperators = canonicalEventWelfare(eventWelfareOperators(withWelfareEventLinks(freeRewards, listings), `/events/${encodeURIComponent(event.name)}`), freeRewards, await communityOperators());

  const announcement = eventAnnouncement(name, banner, welfareOperators, records.find(record => record.name === name)?.cn.dateRange ?? null);

  const allSkins = getAllSkins();
  const skins = eventSkins(event.name, allSkins, listings.map((e) => e.name), { confirmed, rotations });

  const cgImages = getEventCgImages(event.name);
  const images = cgImages.length > 0 ? cgImages : event.poster ? [event.poster] : [];
  const artAspect = cgImages.length > 0 ? CG_ASPECT : POSTER_ASPECT;

  const skinImageByName = new Map(allSkins.filter((s) => s.image).map((s) => [s.name, s.image as string]));
  const skinById = new Map(allSkins.filter((s) => s.skinId && s.name).map((s) => [s.skinId as string, s]));
  const outfitIcon = (name: string, id?: string) => {
    const canonicalName = (id && skinById.get(id)?.name) || outfitRewardName(name);
    return findSkinIconPath(canonicalName) ?? skinImageByName.get(canonicalName) ?? null;
  };
  const eventRewards = await readShippedTable<CosmeticRewardData>('event-rewards.json');
  const videos = await eventVideoSource(event.name);
  // The store's Chinese item names in English, where the Global tables have them.
  const storeNames = eventRewards.storeNames ?? {};
  const originalEntry = eventRewards.events[event.name];
  const announced = announcedEventRewards(event.name, originalEntry?.groups ?? []);
  const rewardEntry = originalEntry ? { ...originalEntry, groups: announced.groups } : { groups: announced.groups };

  // A rerun's store is its own (tokens for the operator, other stock), so it is never filled in
  // from the original run's: only the missions, first clears and furniture a rerun repeats are.
  // The store as the wiki lists it now (data/event-stores.json, refreshed by the event-stores
  // stage; a rerun's from its /Rerun page), else the event record's one-off wiki import.
  const catalogue = await loadMaterialCatalogue();
  const canonicalMaterials = await loadCanonicalMaterialNames(catalogue);
  const storeEntry = (await readShippedTable<EventStoresFile>('event-stores.json')).events[event.name];
  const sourceStores = eventRewardBlocks(event.name, storeEntry, storeNames);
  const rawStores = sourceStores.map(store => ({ ...store, items: store.items.map(item => {
    const skin = item.type === 'skin' && item.id ? skinById.get(item.id) : null;
    if (skin?.model && skin.name === item.name) return { ...item, name: `${skin.model} / ${skin.name}` };
    const canonical = item.type !== 'skin' ? canonicalMaterials[item.name] : undefined;
    return canonical ? { ...item, name: canonical } : item;
  }) }));
  const fromOriginal = !!rewardEntry?.inheritsFrom && (rewardEntry.groups ?? []).some((g) => g.inherited);
  const fromCn = storeEntry?.region === 'CN' || rewardEntry?.region === 'CN' || (rewardEntry?.groups ?? []).some((g) => g.region === 'CN');
  // A kind, worded on the page in the reader's language (EVENT_TEXT rewards.note.*).
  const rewardNote: RewardNote | null = fromOriginal
    ? { kind: 'original', event: rewardEntry!.inheritsFrom! }
    : fromCn
      ? { kind: 'cn' }
      : isRerun(event.name) && (rewardEntry?.groups ?? []).some((g) => g.kind === 'first-clear')
        ? { kind: 'rerun' }
        : null;
  // The furniture this event names, by name: its rewards' and its set's pieces, each with its
  // game id. A store row (the wiki's, a name only) finds its piece's icon through it; two
  // events' "Duel Trophy" are different pieces, so the name is looked up in this event alone.
  const furnitureIds = new Map<string, string>();
  for (const group of rewardEntry?.groups ?? []) {
    for (const item of group.items) if (item.kind === 'furniture' && /^furni_/.test(item.id)) furnitureIds.set(furnitureKey(item.name), item.id);
    for (const piece of group.pieces ?? []) furnitureIds.set(furnitureKey(piece.name), piece.id);
  }
  const rewardStores: ResolvedRewardStore[] = rawStores.map((store) => ({
    type: store.type,
    name: store.name,
    items: store.items.map((item) => ({
      name: item.name,
      // Not every reward item has all three of these -- a Login Event
      // or Free Gifts entry may have no price at all, and getStaticProps
      // fails outright (JSON can't serialize `undefined`) if any of
      // these come through as-is from source data that's missing the
      // field, rather than genuinely being null. Coercing here once,
      // rather than trusting the raw shape, is what actually fixes
      // that -- not just narrowing the type.
      quantity: item.reward_quantity ?? 1,
      price: item.price ?? item.price_cork_stoppers ?? null,
      currency: store.currency || '',
      stock: item.stock ?? '1',
      // Null while the image repository has not published the icon: the row keeps its
      // box without a broken image, and the release quarantines it (rewardIconPath).
      iconPath: rewardIconPath({ ...item, id: item.id ?? (item.type === 'furniture' ? furnitureIds.get(furnitureKey(item.name)) ?? null : null) }, name => outfitIcon(name, item.id), publicFileExists),
    })),
  }));
  // The rewards the game tables list beyond the store: sign-in events, gifts, missions and
  // first clears (data/event-rewards.json), as blocks beside it.
  const tableRewards = rewardEntry?.groups ?? [];
  // The roster, read once for an event with any reward: the table rewards' operator icons, and
  // the reward card telling an operator from an item by name.
  const roster = tableRewards.length || rawStores.some((store) => store.items.length) ? getAllOperators() : [];
  const tableIcon = (item: import('@/lib/events/tableRewards').TableRewardItem) => {
    if (item.kind === 'operator') {
      const op = roster.find((o) => o.internalName === item.id) ?? roster.find((o) => o.name.toLowerCase() === item.name.toLowerCase());
      return op ? getOperatorIconPath(op) : null;
    }
    // A daily free roll is a headhunting roll: the permit's picture.
    if (item.kind === 'free-roll') return rewardIconPath({ name: 'Headhunting Permit', type: 'material', id: null }, () => null, publicFileExists);
    const icon = rewardIconPath(
      { name: item.name, iconName: item.iconName, type: item.kind === 'outfit' ? 'skin' : 'material', id: item.id ?? null },
      name => outfitIcon(name, item.id),
      publicFileExists,
    );
    if (!icon && item.kind === 'permit' && /^LINKAGE_TKT_GACHA_\d+$/.test(item.id)) {
      return rewardIconPath({ name: 'Headhunting Permit', type: 'material', id: null }, () => null, publicFileExists);
    }
    return icon;
  };
  rewardStores.push(...tableRewardStores(tableRewards, tableIcon));

  const rewardOperators = eventRewardOperators(rewardStores, welfareOperators);

  const materialOrder = materialOrderFor(catalogue, rewardStores.flatMap((store) => store.items.map((item) => item.name)));
  const builtExtras = eventExtras(tableRewards, (itemName) => rewardIconPath({ name: itemName, type: 'material', id: null }, () => null, publicFileExists), (packName, source) => {
    const art = resolvePackArt(packArt as Record<string, string>, source, packName);
    const path = art && publishedArt(art.path);
    return path ? { path, layout: art!.layout } : null;
  }, publicFileExists);
  /* The furniture set as a checklist: each piece with where this event gives it (its missions,
     its sign-in, its store and the price there), else how the game says it is obtained (the
     furniture store). Its pieces are in the other tabs too; this says which of the set they are. */
  const activity = records.find(record => record.name === event.name)?.activityId ?? originalEntry?.activity ?? undefined;
  const cosmetics = eventRewards.globalHomeCosmetics;
  const packs = builtExtras.packs.map(group => ({
    ...group,
    packs: group.packs.map(pack => {
      const preview = regionalPackCosmeticPreview(activity, pack, group.source, cosmetics);
      return preview ? { ...pack, cosmeticPreview: preview } : pack;
    }),
  }));
  const standalonePreview = packs.some(group => group.packs.some(pack => 'cosmeticPreview' in pack))
    ? undefined : regionalEventCosmeticPreview(activity, cosmetics);
  const extras = {
    ...builtExtras,
    packs,
    ...(standalonePreview && { cosmeticPreview: standalonePreview }),
    furniture: builtExtras.furniture.map((set) => ({
      ...set,
      pieces: set.pieces.map((piece) => ({
        ...piece,
        obtain: furniturePieceSource(piece.name, rewardStores) ?? piece.obtain,
        iconPath: rewardIconPath({ name: piece.name, type: 'furniture', id: piece.id }, () => null, publicFileExists),
      })),
    })),
  };
  return {
    props: {
      name: event.name,
      mode: modeDetails(event.name),
      medals: await eventMedals(event.name, eventRewards),
      poster: event.poster,
      images,
      artAspect,
      dateRange: event.dateRange,
      isPredicted: event.isPredicted,
      ...(event.releaseTiming ? { releaseTiming: event.releaseTiming } : {}),
      ...(event.startAt && !event.isPredicted ? { sourcedStartAt: event.startAt } : {}),
      bannerName: banner?.name || null,
      ...announcement,
      sharedBannerWindows: true,
      bannerDates: bannerDateProps(banner),
      ...(banner && { bannerType: banner.pull_type }),
      bannerImage: banner?.banner_image || null,
      lineupPending: banner && isLineupPending(banner) ? lineupPendingNote(banner) : null,
      albums: await eventAlbums(name),
      featuredOperators,
      rewardOperators,
      skins: await withSkinArtwork(skins),
      rewardStores,
      extras,
      loginDetails: Object.fromEntries(tableRewards.filter(g => g.kind === 'login' && (g.daily?.length || g.description)).map(g => [g.title, { description: g.description ?? null, days: (g.daily ?? []).map(day => day.map(item => ({ name: item.name, count: item.count, iconPath: tableIcon(item) }))) }])),
      tickets: Object.fromEntries(Object.entries(announced.tickets).map(([ticketName, ticket]) => [ticketName, {
        ...ticket,
        iconPath: rewardIconPath({ name: ticketName, type: 'material', id: null }, () => null, publicFileExists)
          ?? rewardIconPath({ name: ticketDisplayName(ticketName), type: 'material', id: null }, () => null, publicFileExists)
          ?? rewardIconPath({ name: 'Top Operator Transfer Permit - Starter', type: 'material', id: null }, () => null, publicFileExists),
        operators: ticket.operators.map(operatorName => {
          const nameKey = (name: string) => name.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
          const op = roster.find(o => [o.name, ...(o.aliases ?? [])].some(name => nameKey(name) === nameKey(operatorName)));
          if (!op) throw new Error(`Unknown selector operator: ${operatorName}`);
          return { name: op.name, iconPath: getOperatorIconPath(op), href: operatorHref(op.name, null) };
        }),
      }])),
      rewardNote,
      summary: rewardSummary(rewardStores, {
        groups: catalogue.groups,
        operators: new Set(roster.map((op) => op.name)),
        artwork: new Map([
          ...roster.map(op => [op.name, getOperatorIconPath(op).replace('-star-icons/', '-star-skins/')] as [string, string]),
          ...tableRewards.flatMap(group => group.items.filter(item => item.kind === 'outfit').flatMap(item => {
            const skin = allSkins.find(s => s.skinId === item.id) ?? rewardSkin(item.name, allSkins);
            return skin?.image ? [[item.name, skin.image] as [string, string]] : [];
          })),
          ...rawStores.flatMap(store => store.items.filter(item => item.type === 'skin').flatMap(item => {
            const skin = allSkins.find(s => s.skinId === item.id) ?? rewardSkin(item.name, allSkins);
            return skin?.image ? [[item.name, skin.image] as [string, string]] : [];
          })),
        ]),
        outfits: new Set([...rawStores.flatMap((s) => s.items.filter((i) => i.type === 'skin').map((i) => i.name)), ...tableRewards.flatMap((g) => g.items.filter((i) => i.kind === 'outfit').map((i) => i.name))]),
        furniture: new Set([...extras.furniture.flatMap((set) => set.pieces.map((p) => p.name)), ...(eventRewards.storeFurniture ?? []).map((n) => storeNames[n] ?? n), ...rawStores.flatMap((s) => s.items.filter((i) => i.type === 'furniture').map((i) => i.name)), ...tableRewards.flatMap((g) => g.items.filter((i) => i.kind === 'furniture').map((i) => i.name))]),
        kinds: tableRewards.reduce((map, group) => {
          for (const item of group.items) {
            if (!map.has(item.name) || (map.get(item.name) === 'other' && item.kind !== 'other')) {
              map.set(item.name, item.kind);
            }
          }
          return map;
        }, new Map<string, string>()),
      }, materialOrder),
      materialOrder,
      videos,
      ...((featuredOperators.length > 0 || welfareOperators.length > 0 || rewardOperators.length > 0)
        ? { dormChibis: await resolveDormChibis(featuredOperators, welfareOperators, rewardOperators) }
        : {}),
      ...(splitEventBannerRates(featuredOperators).returning.length > 0
        ? { returningChibis: await resolveReturningChibis(featuredOperators) }
        : {}),
    },
  };
}, {
  tables: { 'page-music': async () => (await import('@/lib/music/pageMusicServer')).pageMusicTable() },
  // A release exported before reward totals carried their order: this deployment's catalogue fills it in.
  // One exported before the News tab's official art has none: no board items, no pictures.
  // Each page keeps only its own lobby recordings, shops and regional windows.
  finalize: async (props) => {
    if (props.isPredicted && props.bannerType === 'featured' && props.bannerName && props.lineupPending
        && !props.featuredOperators.length && !props.announcedOperators && !props.announcementSource) {
      const banner = await publishedAnnouncement(props.bannerName, props.name);
      if (banner) {
        const announcement = eventAnnouncement(props.name, banner, [...(props.welfareOperators ?? [])], banner.cn_date);
        props = { ...props, ...announcement, featuredOperators: getFeaturedOperatorRates(banner), lineupPending: null };
      }
    }
    // A previously compiled release may include the Joint Operation lineup.
    // Keep its shared news. Rebuild any lounge from the actual event rewards.
    if (isJointOperation(props.bannerName)) {
      props = { ...props, bannerName: null, bannerImage: null, featuredOperators: [], lineupPending: null };
      delete props.dormChibis;
      delete props.returningChibis;
    }
    props = await withReleasedDates(props);
    const skins = getAllSkins();
    const catalogue = await loadMaterialCatalogue();
    const canonicalMaterials = await loadCanonicalMaterialNames(catalogue);
    const hasAliases = Object.keys(canonicalMaterials).length > 0;
    const canonicalIcon = (name: string) => rewardIconPath({ name, type: 'material', id: null }, () => null, publicFileExists);
    let renamedStoreMaterial = false;
    const canonicalStores = hasAliases
      ? props.rewardStores.map(store => ({
        ...store,
        items: store.items.map(item => {
          const canonical = canonicalMaterials[item.name];
          if (!canonical) return item;
          renamedStoreMaterial = true;
          return { ...item, name: canonical, iconPath: canonicalIcon(canonical) ?? item.iconPath };
        }),
      }))
      : props.rewardStores;
    const outfitIcons = new Map<string, string>();
    const normalizedSummary = props.summary
      ? normalizeRewardSummary(props.summary, catalogue.groups, canonicalMaterials, catalogue.order, canonicalIcon)
      : null;
    const summary = normalizedSummary ? { ...normalizedSummary, rows: normalizedSummary.rows.map(row => row.label !== 'Outfits' ? row : { ...row, items: row.items.map(item => {
      const skin = rewardSkin(item.name, skins, item.iconPath);
      const iconPath = item.iconPath ?? rewardIconPath({ name: item.name, type: 'skin', id: skin?.skinId ?? null },
        name => findSkinIconPath(skin?.name ?? outfitRewardName(name)) ?? skin?.image ?? null, publicFileExists);
      if (iconPath) outfitIcons.set(item.name, iconPath);
      return { ...item, iconPath, ...(skin?.image ? { artwork: skin.image } : {}) };
    }) }) } : null;
    const rewardStores = outfitIcons.size ? canonicalStores.map(store => ({ ...store, items: store.items.map(item => {
      const iconPath = outfitIcons.get(item.name);
      return !item.iconPath && iconPath ? { ...item, iconPath } : item;
    }) })) : canonicalStores;
    props = {
      ...props,
      summary,
      rewardStores,
      ...(renamedStoreMaterial ? { materialOrder: materialOrderFor(catalogue, canonicalStores.flatMap(store => store.items.map(item => item.name))) } : {}),
    };
    if (process.env.ARKPEDIA_PREVIEW === '1') {
      const { withPreviewEventMail } = await import('@/lib/events/previewMail');
      props = withPreviewEventMail(props);
    }
    const ordered = await withMaterialOrder(props, (page) => page.rewardStores.flatMap((store) => store.items.map((item) => item.name)));
    const { skins: eventOutfits, shops, sales } = await publishedEventShopInventory(props.name, skins, props.skins);
    const withOps = await withEventOperators({ ...ordered, outfitShops: shops, skins: await withSkinArtwork(eventOutfits), mode: modeDetails(props.name, props.mode) });
    const withIcons = {
      ...withOps,
      ...(withOps.extras?.furniture?.length ? {
        extras: {
          ...withOps.extras,
          furniture: withOps.extras.furniture.map((set) => {
            const themeId = set.themeId ?? /\b(furni_set_[A-Za-z0-9_]+)/.exec(set.source)?.[1];
            return {
              ...set,
              ...(themeId ? { themeId } : {}),
              pieces: set.pieces.map((piece) => ({
                ...piece,
                iconPath: piece.iconPath ?? rewardIconPath({ name: piece.name, type: 'furniture', id: piece.id }, () => null, publicFileExists),
              })),
            };
          }),
        },
      } : {}),
      ...(withOps.tickets && Object.keys(withOps.tickets).length > 0 ? {
        tickets: Object.fromEntries(Object.entries(withOps.tickets).map(([ticketName, detail]) => {
          const resolved = resolveTicketAcquisitionFromProps(ticketName, detail, withOps.extras, withOps.rewardStores);
          return [ticketName, {
            ...detail,
            ...(resolved ? { acquisition: resolved.acquisition, ...(resolved.packName ? { packName: resolved.packName } : {}) } : {}),
            iconPath: detail.iconPath
              ?? rewardIconPath({ name: ticketName, type: 'material', id: null }, () => null, publicFileExists)
              ?? rewardIconPath({ name: ticketDisplayName(ticketName), type: 'material', id: null }, () => null, publicFileExists)
              ?? rewardIconPath({ name: 'Top Operator Transfer Permit - Starter', type: 'material', id: null }, () => null, publicFileExists),
          }];
        })),
      } : {}),
    };
    const hasEventOps = withIcons.featuredOperators.length > 0 || (withIcons.welfareOperators?.length ?? 0) > 0 || (withIcons.rewardOperators?.length ?? 0) > 0;
    const dormChibis = withIcons.dormChibis ?? (hasEventOps
      ? await resolveDormChibis(withIcons.featuredOperators, withIcons.welfareOperators ?? [], withIcons.rewardOperators ?? [])
      : undefined);
    const hasReturningOps = splitEventBannerRates(withIcons.featuredOperators).returning.length > 0;
    const returningChibis = withIcons.returningChibis ?? (hasReturningOps
      ? await resolveReturningChibis(withIcons.featuredOperators)
      : undefined);
    return withRegionalSlice(withNewsArt({
      ...withIcons,
      albums: withIcons.albums?.every(album => album.trackIds)
        ? withIcons.albums : await eventAlbums(withIcons.name),
      medals: withIcons.medals === undefined ? await eventMedals(withIcons.name) : withIcons.medals,
      farming: await (await import('@/lib/farming/eventStageDrops')).eventFarmingWindow(
        props.name, (props as { __contentRelease?: { release: string } }).__contentRelease?.release,
      ),
      videos: await placedEventVideos(await eventVideoSource(withIcons.name, withIcons.videos), withIcons.name),
      ...(dormChibis ? { dormChibis } : {}),
      ...(returningChibis ? { returningChibis } : {}),
    }), sales);
  },
});

// An older compiler published the original event only. Resolve its reviewed
// alias to that same published page, never a deployment snapshot or a rerun.
export const getStaticProps = withPageTransport<Props, ReturnType<typeof packEventPage>>(async context => {
  const result = await eventContent(context);
  const slug = context.params?.slug;
  if (!('notFound' in result) || typeof slug !== 'string') return result;
  const event = getCanonicalSchedule().events.find(row => row.aliases?.includes(slug));
  return event ? eventContent({ ...context, params: { slug: event.name } }) : result;
}, packEventPage);
