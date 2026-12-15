import dynamic from 'next/dynamic';
import { externalGameScheduleEvents } from '@/lib/schedule/externalGameCollabs';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { serverBannerPresentation, serverEventPresentation } from '@/lib/events/serverPresentation';
import PageMeta from '@/components/layout/PageMeta';
import { regionalEvents, regionalBanners, withLightRegionalTable } from '@/lib/time/regional';
import { eventReleaseTiming, isReleaseEstimate } from '@/lib/time/releaseTiming';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { useSiteLocale, useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { SCHEDULE_TEXT } from '@/components/schedule/strings';
import { useReaderClock } from '@/lib/time/readerClock';
import { useReleaseTable } from '@/lib/content/context';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { withContentPage } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import { getPullSchedule } from '@/lib/pulls/schedule';
import { useRouter } from 'next/router';
import Image from '@/components/content/ContentImage';
import { useListImage } from '@/components/content/ListThumbnail';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, CSSProperties, type ReactNode } from 'react';
import { generateMonths, computeWeekBars, WeekEventSource } from '@/lib/schedule/timelineUtils';
import { getAllEvents, fillMissingModeLaunches } from '@/lib/schedule/schedule';
import { modeReleaseRow } from '@/lib/schedule/modeReleases';
import { getOperatorBirthdays, scheduleBarSources, type OperatorBirthday } from '@/lib/schedule/scheduleDates';
import { getAllOperators } from '@/lib/operators/operators';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { releaseMarker } from '@/lib/operators/operatorAvailability';
import { getAllSkins } from '@/lib/skins/skins';
import { getSkinsForEvent } from '@/lib/schedule/scheduleSkinMatch';
import { getEventMaterials } from '@/lib/schedule/eventMaterials';
import { confirmedGlobalRange, getBannerForEvent } from '@/lib/gacha/headhuntingBanners';
import { waitsForGlobal, globalBannerPreview } from '@/lib/gacha/bannerSchedule';
import { parseGameWindow } from '@/lib/schedule/gameWindow';
import { bannerScheduleEvents } from '@/lib/schedule/bannerEvents';
import { resolveGachaSimulatorBanners } from '@/lib/gacha/gachaBannerWindows';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import { getEventCalendar } from '@/lib/home/frontPageContent';
import { currentEventRows, currentPullBannerLinks, pastScheduleEvents, pruneScheduleProps, timelineOperatorsAt, type EventRow, type EventRowView, type ExportedTimelineOperator, type PullBannerWindows } from '@/lib/schedule/eventRows';
import { toServerTime } from '@/lib/time/servers.mjs';
import { getBannerLineup, isLineupPending, lineupPendingNote } from '@/lib/gacha/bannerLineup';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { publishedArt } from '@/lib/art/publishedArt';
import { getEventCgImages } from '@/lib/events/eventCg';
import { eventTitle } from '@/lib/events/eventName.mjs';
import CalendarEventArt from '@/components/schedule/CalendarEventArt';
import SkinShelf from '@/components/skins/SkinShelf';
import SkinDetailDialog from '@/components/skins/SkinDetailDialog';
import { withSkinArtwork } from '@/lib/skins/dynamicArtFallback';
import PageHeader from '@/components/ui/PageHeader';
import MetaParts from '@/components/ui/MetaParts';
import ModalDialog from '@/components/ui/ModalDialog';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StickyControls from '@/components/ui/StickyControls';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import StyledSelect from '@/components/ui/StyledSelect';
import { monthNames, monthValueRenderer, steadyValue } from '@/components/schedule/CalendarMonthValue';
import CalendarSubscription from '@/components/schedule/CalendarSubscription';
import { getEventColor } from '@/lib/schedule/eventColors';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { parsePrices, formatPrices } from '@/lib/skins/skinPrice';
import { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { Skin } from '@/lib/skins/skinTypes';
import XButton from '@/components/ui/XButton';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { operatorHref } from '@/lib/operators/operatorHref';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

const CollabArtViewer = dynamic(() => import('@/components/skins/SkinZoomOverlay'), { ssr: false });

/** The notes and date placeholders this page and lib/schedule write in English (other code matches
 *  on them, so they stay English as values), worded for the reader where they are shown. */
const CODE_NOTES = new Map<string, keyof typeof SCHEDULE_TEXT.messages>([
  ['Global date unannounced', 'note.unannounced'],
  ['Global date unannounced; the previous estimate has passed.', 'note.estimatePassed'],
  ['Global date unannounced; the previous estimate was withdrawn.', 'note.estimateWithdrawn'],
  ['Estimated Global dates; awaiting Global confirmation.', 'note.estimated'],
]);
const codeNote = (text: SiteText<typeof SCHEDULE_TEXT.messages>, value: string | null | undefined) => (value && CODE_NOTES.has(value) ? text(CODE_NOTES.get(value)!) : value);

const EXTERNAL_REGION_LABELS = new Map<string, keyof typeof SCHEDULE_TEXT.messages>([
  ['International release', 'panel.collabInternational'],
  ['Garena service', 'panel.collabGarena'],
]);

function scheduleTimingLabel(event: ScheduleEvent | undefined, qualifier: ReturnType<typeof useTimingQualifier>): string | null {
  if (!event || event.externalGame) return null;
  return qualifier(eventReleaseTiming(event.global, !!(event.cn.dateRange || event.cn.releaseDate)));
}

interface Props {
  events: ScheduleEvent[];
  operators: ExportedTimelineOperator[];
  skins: Skin[];
  eventScenes?: Record<string, string[]>;
  /** The Events list's rows: every calendar event with its window. Named apart from
   *  `events`, which is the calendar's schedule data and a different shape entirely.
   *  Which rows are ongoing or upcoming is decided at render, from `now`. */
  eventRows: (EventRow | EventRowView)[];
  pullBanners?: PullBannerWindows;
  /** Releases exported before pullBanners: the banners still in the planner then. */
  pullBannerLinks?: Record<string, string>;
  /** The request's clock (contentPageClock), shared by the server render and hydration. */
  now: number;
}

/** The two views. In the URL as ?view=, so a link can point at either. */
type ViewKey = 'calendar' | 'events';

// Keep already revealed archive rows across client-side detail/Back navigation.
// Rebuilding one lazy batch at a time can outlast scroll restoration on a busy
// device. Only the client effect below writes this; server renders start at 24.
let rememberedPastVisible = 24;

function iconPathFor(name: string, rarity: 6 | 5): string {
  const folder = rarity === 6 ? 'six-star-icons' : 'five-star-icons';
  return `/${folder}/${name} - Base.webp`;
}

/** Parses a single "YYYY/MM/DD" date string, distinct from parseDateRange
 * which expects a "start–end" range. Used for fashionReviewDate, which is
 * always a single point in time (when a skin was first added to Fashion
 * Review), not a range. */
function parseSingleDate(s: string): Date | null {
  const match = s.trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}

/** Sunday to Saturday, the grid's columns, in `locale` ("Sun", "日"). 1 Nov 2026 is a Sunday. */
const weekdayNames = (locale: string) => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2026, 10, 1 + i)));

function ScheduleRowLink({ name, bannerName, onOpen, children }: { name: string; modeId?: string; bannerName?: string; onOpen: () => void; children: ReactNode }) {
  return bannerName
    ? <button type="button" className="events-row-main btn-bare" onClick={onOpen}>{children}</button>
    : <Link prefetch={false} href={`/events/${encodeURIComponent(name)}`} className="events-row-main">{children}</Link>;
}

function SchedulePoster({ children }: { children: ReactNode }) {
  const { ready, ref } = useListImage(false);
  return <div ref={ref} className="events-row-poster-wrap" data-waiting={!ready || undefined}>{children}</div>;
}

export default function SchedulePage({ events: globalEvents, operators: exportedOperators, skins, eventScenes, eventRows: calendarRows, pullBanners, pullBannerLinks: legacyPullBannerLinks, now: requestNow }: Props) {
  const officialNames = useOfficialRecordNames();
  /* The release's tables, which the page's props always carry (lib/content/tables.mjs). The
     bundled copies behind them are gone: a page rendered from a newer release read them
     whenever a table was missing, and the banner list alone was 223 KB of the chunk. */
  const { server, schedule, globalSchedule } = useRegionalTime();
  const official = useOfficialMaterial();
  const now = useReaderClock(requestNow, { tickMs: 1000, onFocus: true });
  const ownRow = (row: { name: string; bannerName?: string | null; poster?: string | null }) => {
    const banner = row.bannerName;
    const window = banner ? schedule?.banners?.[banner] : schedule?.events?.[row.name];
    const announced = !banner && window?.status === 'announced';
    const visible = window && (announced || Date.parse(window.startAt) <= now) ? window : undefined;
    const own = banner
      ? serverBannerPresentation(visible, globalSchedule?.banners?.[banner], server, banner)
      : serverEventPresentation(visible, server);
    const localized = banner ? official.banner(banner) : official.event(row.name);
    return { name: own.name ?? localized?.name, art: own.art ?? (server === 'en' && visible && row.poster ? undefined : localized?.art),
      lang: own.name ? own.lang : official.lang };
  };
  /* Global's list first, its passed estimates withdrawn, then the server's dates over it
     (lib/time/regional.ts): JP and KR list Global's items in Global's order. Withdrawing after
     would read the estimate mark a JP/KR fallback carries as a passed Global estimate. */
  const events = useMemo(() => regionalEvents(globalEvents.map(event => {
    const range = event.bannerName && isReleaseEstimate(eventReleaseTiming(event.global, !!event.cn.dateRange)) ? parseGameWindow(event.global.dateRange, event.global) : null;
    return range && +range.start <= now ? { ...event, global: { ...event.global, dateRange: null, note: 'Global date unannounced; the previous estimate has passed.' } } : event;
  }), schedule, server), [globalEvents, schedule, server, now]);
  /* Every Global row, in Global's order: the server's window where it has one, else Global's
     date marked predicted. A banner row keeps Global's own mark, since currentEventRows reads a
     predicted banner row whose start has passed as "unannounced", and a JP/KR fallback for a
     banner live on Global is not that. */
  const regionalRows = useMemo(() => {
    const byName = new Map(events.map(event => [event.name, event]));
    return calendarRows.map(row => {
      const event = byName.get(row.name);
      if (!event) return row;
      const hasCnDate = !!(event.cn.dateRange || event.cn.releaseDate);
      const releaseTiming = eventReleaseTiming({ ...event.global, releaseTiming: event.global.releaseTiming ?? row.releaseTiming }, hasCnDate, row.isPredicted);
      const { startAt, endAt, timingSource, status } = event.global;
      const timingKnown = !isReleaseEstimate(releaseTiming) && !!(event.global.releaseTiming || timingSource || status);
      if (!timingKnown || !startAt || !endAt) return { ...row, releaseTiming, isPredicted: row.bannerName ? row.isPredicted : isReleaseEstimate(releaseTiming) };
      return { ...row, poster: event.poster, dateRange: row.modeId ? event.global.releaseDate ?? row.dateRange : event.global.dateRange ?? row.dateRange,
        releaseTiming, isPredicted: false, start: Date.parse(startAt), end: Date.parse(endAt),
        pullBanner: 'pullBanner' in row && row.pullBanner ? { ...row.pullBanner, end: Date.parse(schedule?.banners?.[row.pullBanner.name]?.endAt ?? endAt) } : null };
    });
  }, [calendarRows, events, schedule]);
  const externalEvents = useMemo(() => externalGameScheduleEvents(), []);
  const colors = useReleaseTable<typeof import('@/data/event_colors.json')>('event_colors');
  const materials = useReleaseTable<typeof import('@/data/event_materials.json')>('event_materials');
  const globalBanners = useReleaseTable<HeadhuntingBanner[]>('headhunting_banners');
  const banners = useMemo(() => regionalBanners(globalBanners, schedule, server), [globalBanners, schedule, server]);
  const router = useRouter();
  /* Everything that depends on the moment comes from `now`, the request's clock, so
     the server render and hydration agree and a release never freezes it. */
  const operators = useMemo(() => timelineOperatorsAt(exportedOperators, now), [exportedOperators, now]);
  const eventRows = useMemo(() => currentEventRows(regionalRows, now), [regionalRows, now]);
  // The rows drawn as poster tiles, chosen once by the first render: the events on at the page's own
  // time, on the server that render reads. A loaded page's first render is the HTML's, on Global;
  // the reader's saved server and clock come after it, and JP and KR start hours before Global, so
  // following either would grow a row into a tile under the reader. Such a row gets its LIVE badge
  // only. A page reached by a link inside the site renders on the reader's server from the start.
  const [liveTiles] = useState(() => new Set(currentEventRows(regionalRows, requestNow).filter(row => row.isOngoing).map(row => row.name)));
  const pullBannerLinks = useMemo(() => currentPullBannerLinks(pullBanners, legacyPullBannerLinks, now), [pullBanners, legacyPullBannerLinks, now]);
  /* The game's day, not the host's: the server's rollover (lib/time/servers.mjs), read
     with UTC getters so a reader in any timezone hydrates the same month and marker. */
  const today = useMemo(() => {
    const day = toServerTime(new Date(now), server);
    return { year: day.getUTCFullYear(), month: day.getUTCMonth(), key: day.toISOString().slice(0, 10) };
  }, [now, server]);

  /**
   * Which of the two views is showing, read from the URL rather than held in state.
   *
   * ?view=events is a link someone can send, and the back button steps between the two
   * the way a reader expects after clicking a tab. Derived during render instead of
   * mirrored into state, so there is no second render and no way for the two to drift.
   */
  const view: ViewKey = router.query.view === 'calendar' ? 'calendar' : 'events';
  const showPast = view === 'events' && router.query.past === '1';
  useEffect(() => {
    if (router.isReady) document.body.removeAttribute('data-opening-view');
  }, [router.isReady]);
  const pastEvents = useMemo(() => pastScheduleEvents(events, now), [events, now]);
  // Both presentations use the exact same Upcoming and Past entries. The catalogue
  // supplies detail content, never a second independent set of calendar bars.
  const timelineRows = useMemo(() => {
    const currentNames = new Set(eventRows.map(row => row.name));
    return [...pastEvents.map(row => ({ ...row, isPredicted: false, pullBanner: null, featuredOperators: [] })),
      ...regionalRows.filter(row => currentNames.has(row.name))];
  }, [eventRows, pastEvents, regionalRows]);
  const [pastVisible, setPastVisible] = useState(() => rememberedPastVisible);
  useEffect(() => { rememberedPastVisible = pastVisible; }, [pastVisible]);
  const viewHold = useSwitchHold('schedule');
  const [year, setYear] = useState(today.year);
  const [showBirthdays, setShowBirthdays] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [showOfficialEvents, setShowOfficialEvents] = useState(true);
  const [showOtherGames, setShowOtherGames] = useState(false);
  const [month, setMonth] = useState(today.month); // 0-11
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(null);
  // Keeps the last-viewed event's data around during the close animation,
  // so the panel's content doesn't vanish mid-slide-out -- only the
  // `selectedEvent !== null` check (used for the .open class) actually
  // controls the animation; this just avoids blank content while it plays.
  const [displayEvent, setDisplayEvent] = useState<ScheduleEvent | null>(null);
  const [switched, setSwitched] = useState<'a' | 'b' | null>(null);
  const collabRegion = displayEvent?.externalGame?.region;
  const collabRegionKey = collabRegion ? EXTERNAL_REGION_LABELS.get(collabRegion) : undefined;
  const [collabArt, setCollabArt] = useState<{ image: string; name: string } | null>(null);
  const [activeSkin, setActiveSkin] = useState<Skin | null>(null);
  const [showAllSkins, setShowAllSkins] = useState(false);
  const [showAllVisibleCount, setShowAllVisibleCount] = useState(20);

  const allBirthdays = useMemo(() => getOperatorBirthdays(operators), [operators]);
  const operatorByName = useMemo(() => new Map(operators.map((o) => [o.name, o])), [operators]);

  function birthdaysOn(m: number, d: number): OperatorBirthday[] {
    return allBirthdays.filter((b) => b.month === m + 1 && b.day === d);
  }

  /* Every year the events data mentions, and always next year as well.
     The list was the data's own years plus this one, so next year only appeared once
     some event had been dated into it -- and a calendar you cannot look forward in is
     missing the thing a calendar is for. Any month can be read whether or not anything
     is scheduled in it; an empty grid is a real answer. */
  const years = useMemo(() => {
    const ys = new Set([...events, ...externalEvents].flatMap(e => [e.year, Number(e.global.dateRange?.slice(-10, -6))].filter(Number.isFinite)));
    ys.add(today.year);
    ys.add(today.year + 1);
    // Month arrows can move beyond the years with known events.
    ys.add(year);
    return Array.from(ys).sort((a, b) => a - b);
  }, [events, externalEvents, today, year]);
  const steadyYear = useMemo(() => steadyValue(years.map(String)), [years]);
  const text = useSiteText(SCHEDULE_TEXT);
  const qualifier = useTimingQualifier();
  const locale = useSiteLocale();
  const months = useMemo(() => monthNames(locale), [locale]);
  const renderMonthValue = useMemo(() => monthValueRenderer(months), [months]);
  const weekdays = useMemo(() => weekdayNames(locale), [locale]);

  const monthGrid = useMemo(() => generateMonths(new Date(year, month, 1), 1)[0], [year, month]);
  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(year, month, 1));

  const barSources: WeekEventSource[] = useMemo(() => scheduleBarSources(
    showOtherGames ? externalEvents : [],
    showOfficialEvents ? timelineRows : [],
    server, now,
  ), [externalEvents, timelineRows, server, now, showOfficialEvents, showOtherGames]);

  const eventByName = useMemo(() => new Map([...events, ...externalEvents].map(e => {
    const row = timelineRows.find(row => row.name === e.name);
    return [e.name, row ? { ...e, global: { ...e.global, dateRange: row.dateRange, releaseTiming: row.releaseTiming,
      ...('start' in row && row.start < 8.64e15 ? { startAt: new Date(row.start).toISOString(), endAt: new Date(row.end).toISOString() } : {}) } } : e];
  })), [events, externalEvents, timelineRows]);
  const skinByName = useMemo(() => new Map(skins.map((s) => [s.name, s])), [skins]);
  const [showNewestOnly, setShowNewestOnly] = useState(true);

  const baseEventSkins = displayEvent
    ? displayEvent.linkedSkinNames !== undefined
      ? displayEvent.linkedSkinNames.map((n) => skinByName.get(n)).filter((s): s is Skin => !!s)
      : getSkinsForEvent(displayEvent.name, skins, events.map((e) => e.name))
    : [];

  // Fashion Review is cumulative: once a skin is added, it stays available
  // in every later Celebration/Carnival/Festival event's Outfit Store too,
  // not just the one it debuted in. So for this event's Global start date,
  // pull in every skin whose own fashionReviewDate is on or before it --
  // in addition to (not instead of) this event's own newly-released skins.
  // Fashion Review is cumulative, but only within events that actually
  // host it -- every other event has nothing to do with it at all.
  const eventGlobalStart = displayEvent?.hasFashionReview && displayEvent?.global.dateRange
    ? parseSingleDate(displayEvent.global.dateRange.split(';')[0].split('–')[0].trim())
    : null;
  const baseEventSkinNames = new Set(baseEventSkins.map((s) => s.name));
  const fashionReviewSkins = eventGlobalStart
    ? skins
        .filter((s) => {
          if (!s.fashionReviewDate || baseEventSkinNames.has(s.name)) return false;
          const frDate = parseSingleDate(s.fashionReviewDate);
          return frDate !== null && frDate <= eventGlobalStart;
        })
        .sort((a, b) => (b.fashionReviewDate || '').localeCompare(a.fashionReviewDate || ''))
    : [];

  const panelSkins = showNewestOnly ? baseEventSkins : [...baseEventSkins, ...fashionReviewSkins];
  const panelMaterials = displayEvent
    ? displayEvent.materials && displayEvent.materials.length > 0
      ? displayEvent.materials
      : Object.keys(getEventMaterials(displayEvent.name, materials) || {})
    : [];
  // Not a Joint Operation or an Orienteering Global does not have yet (waitsForGlobal), as on every
  // page: a release compiled before its table was filtered still carries them.
  const panelBanner = displayEvent?.bannerName
    ? banners.map(globalBannerPreview).find(banner => banner.name === displayEvent.bannerName) ?? null
    : displayEvent ? getBannerForEvent(displayEvent.name, confirmedGlobalRange(displayEvent.global), banners.filter((banner) => !waitsForGlobal(banner))) : null;
  const panelFeatured = panelBanner && !isLineupPending(panelBanner) ? getBannerLineup(panelBanner).featured : [];
  const openerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedName = selectedEvent?.name;
  const eventKind = /^\[([^\]]+)\]/.exec(displayEvent?.name ?? '')?.[1];
  const ownDisplay = displayEvent ? ownRow(displayEvent) : null;
  const displayPoster = ownDisplay?.art ?? displayEvent?.poster;

  function openEvent(e: ScheduleEvent, trigger?: HTMLElement) {
    if (trigger) openerRef.current = trigger;
    else if (document.activeElement instanceof HTMLElement && !panelRef.current?.contains(document.activeElement)) {
      openerRef.current = document.activeElement;
    }
    setShowNewestOnly(true);
    // A bar pressed while the drawer is open swaps the event in it: its details rise in again
    // (motion.css, U3), a and b in turn so each swap restarts. A first open slides in alone.
    if (selectedEvent && selectedEvent.name !== e.name) setSwitched(turn => turn === 'a' ? 'b' : 'a');
    else if (!selectedEvent) setSwitched(null);
    setDisplayEvent(e);
    setSelectedEvent(e);
  }

  function closePanel() {
    setSelectedEvent(null);
    openerRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!selectedName) return;
    const panel = panelRef.current;
    if (panel) panel.scrollTop = 0;
    closeRef.current?.focus({ preventScroll: true });
  }, [selectedName]);

  useEffect(() => {
    if (!selectedName || activeSkin || collabArt || showAllSkins) return;
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest('.schedule-bar') && !panelRef.current?.contains(target)) setSelectedEvent(null);
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setSelectedEvent(null);
      openerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [selectedName, activeSkin, collabArt, showAllSkins]);

  /* The month the reader turns to draws its event runs along their weeks (styles/core/motion.css,
     U3): marked by the month controls only, once the new month is in the page and before it
     paints, so a load, a view switch or a chip never draws. a and b take turns, so paging on
     restarts it without remounting a bar, and the mark comes off on a timer once the last
     bar is drawn, so showing the calendar again does not draw it twice. */
  const weekStackRef = useRef<HTMLDivElement>(null);
  const drawPending = useRef(false);
  const drawClear = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function drawMonth() {
    if (!reducedMotion()) drawPending.current = true;
  }
  useClientLayoutEffect(() => {
    const stack = weekStackRef.current;
    if (!drawPending.current || !stack) return;
    drawPending.current = false;
    stack.dataset.drawn = stack.dataset.drawn === 'a' ? 'b' : 'a';
    clearTimeout(drawClear.current);
    drawClear.current = setTimeout(() => { delete stack.dataset.drawn; }, 400);
  }, [year, month]);
  useEffect(() => () => clearTimeout(drawClear.current), []);

  function goPrevMonth() {
    drawMonth();
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  }
  function goNextMonth() {
    drawMonth();
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  }
  function goToday() {
    if (month !== today.month || year !== today.year) drawMonth();
    setYear(today.year);
    setMonth(today.month);
  }

  return (
    <>
      <PageMeta title={view === 'calendar' ? text('page.titleCalendar') : text('page.title')} description={text('page.description')} path="/schedule" />

      {/* The view is picked from the header's Schedule menu (Events, Calendar: lib/nav/navLinks.ts),
          not from tabs here (the owner, 2026-10-29); the title says which one is showing. Both
          views sit in the one 1040px frame: the calendar used main-wide (1320px), so the page
          changed width with the view. */}
      <PageHeader
        eyebrow={text('page.eyebrow')}
        title={view === 'calendar' ? text('page.calendar') : text('page.events')}
      />
      {syncOpen && <CalendarSubscription server={server} birthdays={showBirthdays} collabs={view === 'calendar' ? showOtherGames : undefined} onClose={() => setSyncOpen(false)} />}

      <main>
      {/* Both views stay mounted, and CSS shows one.
            The calendar holds a year, a month, two filters and an open event panel, and
            unmounting it would throw all of that away every time the reader looked at
            the list and came back. React 18 here, so no <Activity> to do this properly:
            hidden keeps it out of the accessibility tree and out of tab order, which is
            the part that matters, and the layout cost of a hidden subtree is nil. */}
        {/* One container for both views, holding the reader's place through a switch
            (useSwitchHold): the calendar is shorter than the list, and Upcoming -> Past
            from the tab row clamped the page 51px up at 1440. */}
        <div ref={viewHold.ref} style={viewHold.style}>
        <div id="schedule-events" hidden={view !== 'events'}>
          <section className="op-section" aria-label={text('list.label')}>
            <StickyControls className="schedule-events-controls">
              <SegmentedControl<'upcoming' | 'past'>
                label={text('list.period')}
                options={[{ value: 'upcoming', label: text('list.upcoming') }, { value: 'past', label: text('list.past') }]}
                value={showPast ? 'past' : 'upcoming'}
                onChange={period => {
                  viewHold.capture();
                  setPastVisible(24);
                  void router.replace({ pathname: '/schedule', query: period === 'past' ? { past: '1' } : {} }, undefined, { shallow: true, scroll: false });
                }}
              />
              <button type="button" className="ghost" aria-label={text('list.syncLabel')} aria-haspopup="dialog" onClick={() => setSyncOpen(true)}>{text('list.sync')}<span className="schedule-sync-detail">{text('list.syncDetail')}</span></button>
              <p className="hint">{showPast ? text('list.countPast', { count: pastEvents.length }) : text('list.countUpcoming', { count: eventRows.length })}</p>
            </StickyControls>
          {showPast ? <>
            {pastEvents.length ? <>
              <div className="events-list">
                {pastEvents.slice(0, pastVisible).map(event => { const own = ownRow(event), poster = own?.art ?? event.poster; return <div className="events-row" key={event.name}>
                  <Link prefetch={false} className="events-row-main" href={`/events/${encodeURIComponent(event.name)}`}>
                    <SchedulePoster>{poster
                      ? <Image src={poster} alt="" fill sizes="220px" style={{ objectFit: 'cover' }} />
                      : <span className="art-placeholder" aria-hidden="true">{text('list.noArt')}</span>}</SchedulePoster>
                    <div className="events-row-info"><span className="events-row-name" lang={own.name ? own.lang : undefined}>{own.name ?? event.name}</span><time className="events-row-date" dateTime={new Date(event.start).toISOString()}>{codeNote(text, event.dateRange)}</time></div>
                  </Link>
                </div>; })}
              </div>
              <LoadOnScroll shown={Math.min(pastVisible, pastEvents.length)} total={pastEvents.length} onMore={() => setPastVisible(count => count + 24)} />
            </> : <p className="hint">{text('list.noPast')}</p>}
          </> : eventRows.length === 0 ? (
            <div className="waiting-box">
              <h2>{text('list.noUpcoming')}</h2>
            </div>
          ) : (
            /* One ruled row per event: art | name and dates (and the rate-up) | the plan
               link, inside the row. An event that is on now is a poster tile instead, its
               art the tile's width. Two columns where the frame is wide enough. */
            <div className="events-list">
              {eventRows.map((e) => { const own = ownRow(e), poster = own?.art ?? e.poster; return (
                <div key={e.name} className={`events-row${liveTiles.has(e.name) ? ' is-live' : ''}`}>
                  <ScheduleRowLink name={e.name} modeId={e.modeId} bannerName={e.bannerName} onOpen={() => { const event = eventByName.get(e.name); if (event) openEvent(event); }}>
                    <SchedulePoster>
                      {poster
                        ? <Image src={poster} alt="" fill sizes={liveTiles.has(e.name) ? '(max-width: 1099px) 100vw, 620px' : '220px'} style={{ objectFit: e.modeId ? 'contain' : 'cover' }} />
                        : <span className="art-placeholder" aria-hidden="true">{text('list.noArt')}</span>}
                      {e.isOngoing && <span className="badge-live events-row-live-badge">{e.modeId ? text('list.launch') : text('list.live')}</span>}
                    </SchedulePoster>
                    <div className="events-row-info">
                      <span className="events-row-name" lang={own.name ? own.lang : undefined}>{own.name ?? (e.bannerName ? bannerDisplayName(e.name) : e.name)}</span>
                      <span className="events-row-date">
                        <MetaParts parts={[e.modeId ? text('list.launchDate', { date: e.dateRange }) : e.dateRange, qualifier(e.releaseTiming ?? (e.isPredicted ? 'estimated' : 'confirmed')), e.modeId ? text('list.permanent') : null]} />
                      </span>
                      {e.featuredOperators.length > 0 && (
                        <div className="events-row-ops">
                          {e.featuredOperators.map((op) => (
                            <Image
                              key={op.name}
                              src={iconPathFor(op.name, op.rarity)}
                              alt={officialNames.operatorName(op.name)}
                              width={32}
                              height={32}
                              title={officialNames.operatorName(op.name)}
                              className={`tier-${op.rarity}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </ScheduleRowLink>
                  {e.pullBannerName && (
                    <Link prefetch={false} className="ghost btn-sm events-row-plan" href={{ pathname: "/pull-planner", query: { banner: e.pullBannerName } }}>
                      {text('list.planPulls')}
                    </Link>
                  )}
                </div>
              ); })}
            </div>
          )}
          </section>
        </div>

        <div id="schedule-calendar" hidden={view !== 'calendar'}>
        {/* One header rather than three rows of controls.
            Prev, the month, Next and Today sat in one row, the twelve month buttons in
            another and the two filters in a third, which is three bands of chrome above
            the thing being read and no sense of which control belongs to what. The
            modern calendar header, and the one every current calendar UI converges on,
            is a single line: where you are, the arrows either side of it, and everything
            else grouped to the right.
            The twelve month buttons are gone with it. Twelve of anything is a lot of
            buttons to say what two arrows and a jump already say, and the month is now a
            picker beside the year, which is how a reader who wants March next year gets
            there in two presses rather than by hunting a row. */}
        <div className="cal-head">
          <div className="cal-head-when">
            <button
              type="button"
              className="ghost btn-icon"
              onClick={goPrevMonth}
              aria-label={text('calendar.previous')}
            >
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M12 4 L6 10 L12 16" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {/* The month and the year read as one title, and each is the control that
                changes it. Buttons and a list of our own rather than a <select>: a
                native dropdown draws the operating system's list, in the system font on
                a white sheet, which is the one part of this page nothing can style.
                They also look pressable at rest now -- a chevron and a border -- where
                before only a hover said so. */}
            <span className="cal-head-title">
              <StyledSelect
                label={text('calendar.month')}
                size="title"
                className="cal-pick-month"
                menuMinWidth={180}
                value={String(month)}
                onChange={(value) => { if (Number(value) !== month) drawMonth(); setMonth(Number(value)); }}
                options={months.long.map((name, i) => ({ value: String(i), label: name }))}
                renderValue={renderMonthValue}
              />
              <StyledSelect
                label={text('calendar.year')}
                size="title"
                className="cal-pick-year"
                menuMinWidth={120}
                value={String(year)}
                onChange={(value) => { if (Number(value) !== year) drawMonth(); setYear(Number(value)); }}
                options={years.map((y) => ({ value: String(y), label: String(y) }))}
                renderValue={steadyYear}
              />
            </span>

            <button
              type="button"
              className="ghost btn-icon"
              onClick={goNextMonth}
              aria-label={text('calendar.next')}
            >
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M8 4 L14 10 L8 16" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {/* Only offered when it would do something: on the current month it is a
                button that cannot change anything, which is worse than its absence.
                Its slot is held either way, so the header does not reflow as the reader
                walks past today. */}
            <span className="cal-today-slot">
              {(month !== today.month || year !== today.year) && (
                <button type="button" className="ghost btn-sm cal-today" onClick={goToday}>
                  {text('calendar.today')}
                </button>
              )}
            </span>
          </div>

          {/* What the grid shows, on the other end of the same line: these say what is
              drawn, not where you are, so they belong apart from the date controls. */}
          <div className="cal-head-shows" role="group" aria-label={text('calendar.controls')}>
            <button type="button" className="ghost" aria-haspopup="dialog" onClick={() => setSyncOpen(true)}>{text('calendar.sync')}</button>
            <button
              type="button"
              className="filter-chip"
              aria-pressed={showOfficialEvents}
              onClick={() => setShowOfficialEvents((v) => !v)}
            >
              {text('calendar.events')}
            </button>
            <button
              type="button"
              className="filter-chip"
              aria-pressed={showOtherGames}
              title={text('calendar.collabsTitle')}
              onClick={() => setShowOtherGames((v) => !v)}
            >
              {text('calendar.collabs')}
            </button>
            <button
              type="button"
              className="filter-chip"
              aria-pressed={showBirthdays}
              onClick={() => setShowBirthdays((v) => !v)}
            >
              {text('calendar.birthdays')}
            </button>
          </div>
        </div>

        <div>
          <div className="schedule-calendar-col">
            <div className="timeline-month timeline-month-large">
              {/* The header above says which month this is, so the grid does not repeat
                  it. Kept for screen readers, which read the grid on its own. */}
              <h2 className="visually-hidden">{monthLabel}</h2>
              <div className="timeline-weekday-row timeline-weekday-row-large">
                {weekdays.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>

              <div ref={weekStackRef} className="timeline-week-stack" tabIndex={0} role="region" aria-label={text('calendar.weeks', { month: monthLabel })}>
                {monthGrid.weeks.map((week, wi) => {
                  const bars = computeWeekBars(week, barSources);
                  const laneCount = Math.max(1, bars.reduce((max, b) => Math.max(max, b.lane + 1), 0));
                  const todayKey = today.key;

                  return (
                    <div
                      key={wi}
                      className="timeline-week-grid"
                      style={{ gridTemplateRows: `minmax(${showBirthdays ? 46 : 30}px, max-content) repeat(${laneCount}, 26px) minmax(5px, 1fr)` }}
                    >
                      {week.map((cell, ci) => (
                        <div key={cell.dateKey} style={{ display: 'contents' }}>
                          <div
                            className={`timeline-daybox${cell.inMonth ? '' : ' out-of-month'}${
                              cell.dateKey === todayKey ? ' is-today' : ''
                            }`}
                            style={{ gridColumn: ci + 1, gridRow: 1 }}
                          >
                            <span className="timeline-daynum-large">{cell.date.getDate()}</span>
                            {showBirthdays && (
                              <div className="timeline-birthday-row">
                                {birthdaysOn(month, cell.date.getDate())
                                  .filter(() => cell.inMonth)
                                  .map((b) => {
                                    const op = operatorByName.get(b.name);
                                    return (
                                      <Link prefetch={false}
                                        key={b.name}
                                        href={operatorHref(b.name, null)}
                                        className="birthday-icon"
                                        title={text('calendar.birthday', { operator: officialNames.operatorName(b.name) })}
                                      >
                                        {op && (
                                          <Image src={getOperatorIconPath(op)} alt={officialNames.operatorName(b.name)} className="birthday-portrait" width={26} height={26} />
                                        )}
                                      </Link>
                                    );
                                  })}
                              </div>
                            )}
                          </div>
                          {laneCount > 0 && (
                            <div
                              className={`timeline-daybox-lanes${cell.inMonth ? '' : ' out-of-month'}${
                                cell.dateKey === todayKey ? ' is-today' : ''
                              }`}
                              style={{ gridColumn: ci + 1, gridRow: `2 / span ${laneCount + 1}` }}
                            />
                          )}
                        </div>
                      ))}

                      {bars.map((bar) => {
                        const barKey = `${bar.key}-${wi}`;
                        const isSelected = selectedEvent?.name === bar.key;
                        const extractedColor = getEventColor(bar.key, colors);
                        // Named as the list names it: the server's own name, or a banner without its [jo] tag.
                        const barEvent = eventByName.get(bar.key);
                        const barName = (barEvent && ownRow(barEvent)?.name) ?? (barEvent?.bannerName ? bannerDisplayName(bar.name) : bar.name);
                        return (
                          <button
                            key={barKey}
                            type="button"
                            className={`btn-bare timeline-bar ${bar.colorClass} schedule-bar${isSelected ? ' selected' : ''}`}
                            /* The poster's colour as an ACCENT, not a fill.
                               It used to be the bar's whole background at full
                               saturation, so a month with six events was six solid
                               blocks in six competing hues, every one shouting at the
                               same volume, and nothing receded far enough for the dates
                               underneath to be read. The colour now tints the bar and
                               its 1px edge, which is enough to tell two bars apart without either of them
                               taking over the grid. */
                            style={{
                              gridColumn: `${bar.colStart + 1} / ${bar.colEnd + 2}`,
                              gridRow: bar.lane + 2,
                              // Its start in the month's draw: down the weeks and across the lanes.
                              '--bar-delay': `${Math.min(wi * 20 + bar.lane * 24, 120)}ms`,
                              ...(extractedColor
                                ? ({ '--bar-accent': extractedColor.background } as CSSProperties)
                                : {}),
                            } as CSSProperties}
                            onClick={event => openEvent(eventByName.get(bar.key)!, event.currentTarget)}
                          >
                            {[barEvent?.externalGame ? text('calendar.collabTag', { name: barName }) : barName, scheduleTimingLabel(barEvent, qualifier)].filter(Boolean).join(' · ')}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>


        </div>
        </div>
        </div>
          {/* The event's details open as a drawer over the page's right edge (a full
              sheet on a phone), so opening one moves nothing: it used to slide the
              whole calendar 180px left to make room beside it. Always rendered, so the
              drawer can animate both ways; closed, it is visibility: hidden, which takes it
              out of the tab order and the accessibility tree. */}
          <div className={`schedule-panel-scrim${selectedEvent ? ' open' : ''}`} aria-hidden="true" />
          <div ref={panelRef} inert={!selectedEvent} className={`schedule-fullscreen-panel${selectedEvent ? ' open' : ''}`} role="dialog" aria-label={displayEvent ? ownDisplay?.name ?? eventTitle(displayEvent.name) : text('panel.event')}>
            {displayEvent && (
              <div>
                <div className="schedule-panel-artwork" key={displayEvent.name}>
                  <XButton ref={closeRef} className="schedule-panel-close-btn" onClick={closePanel} label={text('panel.close')} />
                  {displayEvent.externalGame && displayEvent.poster ? (
                    <button className="btn-bare schedule-panel-artwork-link" type="button" aria-label={text('panel.enlarge', { event: displayEvent.name })} onClick={() => setCollabArt({ image: displayEvent.poster!, name: displayEvent.name })}>
                      <Image src={displayEvent.poster} alt="" width={1600} height={900} className="schedule-panel-poster" />
                    </button>
                  ) : displayEvent.modeId && displayPoster ? (
                    <Image src={displayPoster} alt="" width={1600} height={900} className="schedule-panel-poster schedule-panel-mode-poster" />
                  ) : (
                    <CalendarEventArt poster={displayPoster ?? null} scenes={eventScenes?.[displayEvent.name] ?? []} active={!!selectedEvent} />
                  )}
                </div>
                <div className="schedule-panel-content" data-switched={switched ?? undefined}>
                  <div className="schedule-panel-intro">
                    {eventKind && <p className="hint">{eventKind}</p>}
                    <h2 className="entity-title schedule-panel-title" lang={ownDisplay?.name ? ownDisplay.lang : undefined}>{ownDisplay?.name ?? eventTitle(displayEvent.name)}</h2>
                    {displayEvent.externalGame ? <>
                      <p className="hint">{text('panel.collab', { region: collabRegionKey ? text(collabRegionKey) : displayEvent.externalGame.region })}</p>
                      <p>{displayEvent.externalGame.launchOnly ? text('panel.releaseDay', { dates: displayEvent.global.dateRange?.split('–')[0] ?? '' }) : text('panel.availability', { dates: displayEvent.global.dateRange ?? '' })}</p>
                      <a href={displayEvent.externalGame.source} target="_blank" rel="noopener noreferrer" className="ghost btn-sm schedule-panel-event-link">{text('panel.announcement')}</a>
                    </> : displayEvent.modeId ? <>
                      <p className="hint">{[text('panel.launch', { date: displayEvent.global.releaseDate ?? '' }), scheduleTimingLabel(displayEvent, qualifier), text('panel.permanentMode')].filter(Boolean).join(' · ')}</p>
                      {displayEvent.global.note && <p className="hint">{codeNote(text, displayEvent.global.note)}</p>}
                      <p className="hint">{text('panel.cnLaunch', { date: displayEvent.cn.releaseDate ?? '' })}</p>
                      <Link prefetch={false} href={`/events/${encodeURIComponent(displayEvent.name)}`} className="ghost btn-sm schedule-panel-event-link">{text('panel.eventPage')}</Link>
                      {displayEvent.cn.timingSource && <a href={displayEvent.cn.timingSource} target="_blank" rel="noopener noreferrer" className="ghost btn-sm schedule-panel-event-link">{text('panel.cnData')}</a>}
                    </> : (
                      <div className="schedule-panel-meta">
                        <div>
                          <p className="hint">{codeNote(text, displayEvent.global.dateRange ?? displayEvent.global.note)}</p>
                          {displayEvent.global.dateRange && scheduleTimingLabel(displayEvent, qualifier) && <p className="hint">{scheduleTimingLabel(displayEvent, qualifier)}</p>}
                        </div>
                        <Link prefetch={false} href={displayEvent.bannerName ? { pathname: "/gacha-simulator", query: { banner: displayEvent.bannerName } } : `/events/${encodeURIComponent(displayEvent.name)}`} className="ghost btn-sm schedule-panel-event-link">{displayEvent.bannerName ? text('panel.bannerPage') : text('panel.eventPage')}</Link>
                      </div>
                    )}
                  </div>
                  {!displayEvent.externalGame && <>

                    {panelBanner && (isLineupPending(panelBanner) || panelFeatured.length > 0) && (
                      <section className="schedule-panel-section">
                        <div className="schedule-panel-section-head">
                          <h2 className="section-title">{text('panel.featured')}</h2>
                          {pullBannerLinks[panelBanner.name.toLowerCase()] && !isLineupPending(panelBanner) && (
                            <p className="hint"><Link prefetch={false} href={{ pathname: "/pull-planner", query: { banner: pullBannerLinks[panelBanner.name.toLowerCase()] } }}>
                              {text('panel.addToPlanner')}
                            </Link></p>
                          )}
                        </div>
                        {isLineupPending(panelBanner) ? <p className="hint">{lineupPendingNote(panelBanner)}</p> : (
                          <div className="schedule-panel-pullable-row">
                            {panelFeatured.map(({ name, rarity }) => {
                              const op = operatorByName.get(name);
                              const shown = officialNames.operator(name);
                              return (
                                <Link prefetch={false} key={name} href={operatorHref(name, null)} className="schedule-panel-pullable-op">
                                  {op ? <Image src={getOperatorIconPath(op)} alt="" width={40} height={40} className={`tier-${rarity}`} /> : <span>{rarity}★</span>}
                                  <span lang={shown ? officialNames.lang : undefined}>{shown ?? name}</span>
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    )}

                    {!displayEvent.bannerName && <section className="schedule-panel-section">
                      <SkinShelf key={displayEvent.name} newestOnly={showNewestOnly} label={text('panel.skinsFor', { event: ownDisplay?.name ?? displayEvent.name })} skins={panelSkins}
                        active={!!selectedEvent && !activeSkin && !showAllSkins} onOpen={setActiveSkin} empty={text('panel.noSkins')}
                        actions={<>
                          {fashionReviewSkins.length > 0 && <button type="button" className="filter-chip" aria-pressed={showNewestOnly} onClick={() => setShowNewestOnly(value => !value)}>{text('panel.newestOnly')}</button>}
                          {panelSkins.length > 0 && <button type="button" className="ghost btn-sm" onClick={() => { setShowAllVisibleCount(20); setShowAllSkins(true); }}>{text('panel.showAll')}</button>}
                        </>} />
                    </section>}

                    {panelMaterials && panelMaterials.length > 0 && (
                      <>
                        <h3 className="schedule-panel-subheading">{text('panel.materials')}</h3>
                        <div className="schedule-panel-materials-row">
                          {panelMaterials.map((m) => (
                            <Image key={m} src={`/material-icons/${m}.webp`} alt={officialNames.itemName(m)} title={officialNames.itemName(m)} className="schedule-panel-material-icon" width={48} height={48} />
                          ))}
                        </div>
                      </>
                    )}

                    {!displayEvent.modeId && !displayEvent.bannerName && <>
                      <div className="schedule-panel-section schedule-panel-section-head">
                        <h3 className="schedule-panel-subheading">{text('panel.pulls')}</h3>
                        <p className="hint">{displayEvent.pullsNeeded || text('panel.pullsLater')}</p>
                      </div>
                    </>}

                  </>}
                </div>
              </div>
            )}
          </div>
      </main>

      {showAllSkins && (
        <ModalDialog
          className="schedule-show-all-modal"
          ariaLabel={text('panel.allSkins', { event: displayEvent?.name ?? text('panel.event') })}
          dismissible={!activeSkin}
          onClose={() => setShowAllSkins(false)}
        >
          <button type="button" className="back-btn" onClick={() => setShowAllSkins(false)}>
            {text('panel.back')}
          </button>
          <h2 style={{ marginBottom: 12 }}>{text('panel.allSkins', { event: ownDisplay?.name ?? displayEvent?.name ?? '' })}</h2>
          <div className="schedule-show-all-grid">
            {panelSkins.slice(0, showAllVisibleCount).map((s) => {
              const prices = parsePrices(s.howToObtain);
              return (
                <button key={s.name} type="button" className="btn-bare schedule-panel-skin" onClick={() => setActiveSkin(s)}>
                  {s.image && (
                    <Image src={s.image} alt={s.name} width={110} height={147} />
                  )}
                  {prices.length > 0 && <span className="schedule-panel-skin-price">{formatPrices(prices)}</span>}
                </button>
              );
            })}
          </div>
          <LoadOnScroll shown={showAllVisibleCount} total={panelSkins.length} onMore={() => setShowAllVisibleCount((c) => c + 20)} />
        </ModalDialog>
      )}

      {collabArt && <CollabArtViewer image={collabArt.image} name={collabArt.name} dynamic={null} onClose={() => setCollabArt(null)} />}
      {activeSkin && (() => {
        const idx = panelSkins.findIndex((s) => s.name === activeSkin.name && s.model === activeSkin.model);
        const canCycle = idx >= 0 && panelSkins.length > 1;
        return <SkinDetailDialog skin={activeSkin} onClose={() => setActiveSkin(null)}
          onPrev={canCycle ? () => setActiveSkin(panelSkins[(idx - 1 + panelSkins.length) % panelSkins.length]) : undefined}
          onNext={canCycle ? () => setActiveSkin(panelSkins[(idx + 1) % panelSkins.length]) : undefined}
          positionLabel={canCycle ? `${idx + 1} / ${panelSkins.length}` : undefined}
          footer={<Link prefetch={false} href={`/skins?skin=${encodeURIComponent(activeSkin.name)}`}>{text('panel.gallery')}</Link>} />;
      })()}

    </>
  );
}

function listFeaturedOperators(banner: HeadhuntingBanner): EventRow['featuredOperators'] {
  return getBannerLineup(banner).featured.filter((op): op is EventRow['featuredOperators'][number] => op.rarity !== 4);
}

function scheduleEventScenes(events: ScheduleEvent[]): Record<string, string[]> {
  return Object.fromEntries(events.flatMap(event => {
    const scenes = event.bannerName || event.modeId ? [] : getEventCgImages(event.name);
    return scenes.length ? [[event.name, scenes]] : [];
  }));
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/schedule", async () => {
  // Timeline only ever reads name/rarity/isFuture (for icon paths) and
  // the birthdate (for the birthday row) -- trimming out the heavy
  // skills/talents/modules/baseSkills data here cuts this page's static
  // props from several megabytes down to a small fraction of that,
  // since none of it is actually used on this page.
  const allOperators = getAllOperators();

  const trimmedOperators: ExportedTimelineOperator[] = allOperators.map((op) => ({
    name: op.name,
    rarity: op.rarity ?? null,
    // Released or not is judged at render against `now` (timelineOperatorsAt).
    release: releaseMarker(op),
    ...portraitStatus(op),
    basicInfo: op.basicInfo?.['Date of Birth'] ? { 'Date of Birth': op.basicInfo['Date of Birth'] } : null,
  }));

  /* The Events list's rows, which used to be their own page's getStaticProps. Built here
     because the list is now a view of this page, and both views are wanted before the
     first paint: switching between them is a tab, not a navigation, so neither may
     arrive late. Every calendar event goes out with its window; "ongoing or upcoming"
     is a claim about now, so the page decides it at render (currentEventRows), and a
     release can no longer keep an ended event LIVE. A pull-planner banner leaves the
     planner at the end of its last day, the same instant /pulls drops it. */
  const pullBanners: PullBannerWindows = Object.fromEntries(
    getPullSchedule().map((banner) => [banner.name.toLowerCase(), { name: banner.name, end: Date.parse(`${banner.end}T23:59:59Z`) }]),
  );
  const eventRows: EventRow[] = getEventCalendar().map((e) => {
    const banner = getBannerForEvent(e.name, e.isPredicted ? null : e.dateRange, getAllHeadhuntingBanners());
    const featuredOperators = banner ? listFeaturedOperators(banner) : [];
    return {
      name: e.name,
      poster: e.poster,
      dateRange: e.dateRange,
      isPredicted: e.isPredicted,
      ...(e.releaseTiming ? { releaseTiming: e.releaseTiming } : {}),
      start: e.start.getTime(),
      end: e.end.getTime(),
      pullBanner: banner ? pullBanners[banner.name.toLowerCase()] ?? null : null,
      featuredOperators,
    };
  });

  const events = getAllEvents().map((e) => ({ ...e, poster: publishedArt(e.poster) }));
  const scheduledBanners = resolveGachaSimulatorBanners(getAllHeadhuntingBanners());
  for (const event of bannerScheduleEvents(scheduledBanners)) {
    if (events.some(existing => existing.name === event.name)) continue;
    const poster = publishedArt(event.poster);
    events.push({ ...event, poster });
    const range = parseGameWindow(event.global.dateRange, event.global);
    const banner = scheduledBanners.find(b => b.name === event.bannerName)!;
    eventRows.push({
      name: event.name, bannerName: event.bannerName, poster, dateRange: event.global.dateRange ?? 'Global date unannounced',
      isPredicted: !!range && !!banner.global_date_estimated, start: range?.start.getTime() ?? Number.MAX_SAFE_INTEGER, end: range?.end.getTime() ?? Number.MAX_SAFE_INTEGER,
      ...(event.global.releaseTiming ? { releaseTiming: event.global.releaseTiming } : {}),
      pullBanner: pullBanners[banner.name.toLowerCase()] ?? null,
      featuredOperators: listFeaturedOperators(banner),
    });
  }
  for (const event of events) {
    const release = modeReleaseRow(event);
    if (release) eventRows.push(release);
  }
  eventRows.sort((a, b) => a.start - b.start);
  return {
    // The panel's poster, like every other: null until the image repository has it.
    props: { events, operators: trimmedOperators, skins: await withSkinArtwork(getAllSkins()), eventScenes: scheduleEventScenes(events), eventRows, pullBanners },
  };
}, {
  finalize: async (props) => withLightRegionalTable(pruneScheduleProps(fillMissingModeLaunches({ ...props, eventScenes: props.eventScenes ?? scheduleEventScenes(props.events), skins: await withSkinArtwork(props.skins) }))),

  tables: {
    event_colors: async () => (await import('@/data/event_colors.json')).default,
    event_materials: async () => (await import('@/data/event_materials.json')).default,
    // Forecast timing stays available, without a CN lineup or CN artwork.
    headhunting_banners: async () => ((await import('@/data/headhunting_banners.json')).default as HeadhuntingBanner[]).map(globalBannerPreview),
  },
});
