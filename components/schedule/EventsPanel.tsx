import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useEffect, useRef, useState } from 'react';
import { useReaderClock } from '@/lib/time/readerClock';
import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import CountdownTimer from '../ui/CountdownTimer';
import { eventShopEnd } from '@/lib/schedule/gameWindow';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import LocalTime from '@/components/ui/LocalTime';
import { useOfficialBroadcasts } from '@/lib/home/useOfficialBroadcasts';
import { featuredBroadcastGroups, BROADCAST_REGIONS, type BroadcastGroup } from '@/lib/home/officialBroadcasts';
import type { GameEvent } from '@/lib/home/frontPageContent';
import { broadcastStartCard, gameEventStartCard, type EventStartCard } from '@/lib/home/eventStartTimes';
import type { RegionalSchedule } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import EventStartTimesDialog from './EventStartTimesDialog';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from '@/components/home/strings';
import CarouselTimer from '@/components/home/CarouselTimer';
import { carouselKeys } from '@/lib/ui/carouselKeys';
import { SCHEDULE_TEXT } from './strings';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';

const SLIDE_INTERVAL_MS = 8000;
const PAUSE_AFTER_CLICK_MS = 30000;

type SlideItem = { key:string; event:GameEvent; isUpcoming:boolean; broadcast?:never } | { key:string; broadcast:BroadcastGroup; event?:never; isUpcoming?:never };

interface Props {
  ongoing: GameEvent[];
  upcoming: GameEvent[];
  server?: GameServer;
  regionalEvents?: RegionalSchedule['events'];
  /** The request's clock (epoch ms), from the page's contentPageClock `now`: used by the
   *  server markup and the first client paint for event status. Required,
   *  because a panel that read the clock itself rendered the reader's answer over the
   *  server's and failed hydration once an event closed in between. */
  now: number;
  /** The small link to /schedule beside the heading; the home page passes whether the page is
   *  disclosed (pageIsDisclosed). */
  showHeaderLink?: boolean;
  /** The first poster is a hero on the homepage. Embedded panels load it in view. */
  priorityPoster?: boolean;
}

export default function EventsPanel({ ongoing, upcoming, now, server = 'en', regionalEvents, showHeaderLink = true, priorityPoster = true }: Props) {
  const t = useSiteText(HOME_TEXT);
  const timingLabel = useTimingLabel();
  // An event's official name and key art in the reader's language, where the game has them
  // (lib/i18n/officialMaterial.ts). The link and the slide's key stay the English name.
  const official = useOfficialMaterial();
  const shownName = (event: GameEvent) => official.event(event.name)?.name
    ?? event.name.replace(/^\[Rerun\]\s+(?=.+\sRerun$)/i, '');
  // Keep the first paint on the request clock. After mount, retire the start-time
  // button at the scheduled second, including for a livestream.
  const clock = useReaderClock(now, { tickMs: 1000, precision: 'second', onFocus: true });
  const {broadcasts,featuredLiveIds} = useOfficialBroadcasts();
  const slides: SlideItem[] = [
    ...featuredBroadcastGroups(broadcasts,clock,featuredLiveIds).map(broadcast=>({key:broadcast.key,broadcast})),
    ...[...ongoing, ...upcoming].map((event) => ({ key:event.name, event, isUpcoming: clock < event.start.getTime() })),
  ];

  const [activeKey, setActiveKey] = useState<string | null>(null);
  // Set on the first real turn: the first slide is the page's hero and must not fade in.
  const [turned, setTurned] = useState(false);
  const slideKeys = JSON.stringify(slides.map(slide=>slide.key));
  const activeIndex = Math.max(0,slides.findIndex(slide=>slide.key===activeKey));
  const [paused, setPaused] = useState(false);
  // Held while the pointer or keyboard focus is in the panel (as Community does: a turn would
  // make the focused slide inert and drop keyboard focus), and while it is off screen, where
  // nobody is watching it turn.
  // Two holds, not one: the pointer leaving must not release a panel that still holds focus.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [startCard, setStartCard] = useState<EventStartCard | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showingStartCard = startCard !== null;
  const canTurn = slides.length > 1;
  const reduced = useReducedMotion();
  const held = reduced || paused || hovered || focused || offscreen || showingStartCard;
  // Counts each start of the turn's timer, so the timer bar starts over with it.
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    watch.observe(panel);
    return () => watch.disconnect();
  }, []);

  // One timeout per slide, started again on every turn and every release, so the timer bar
  // (which restarts from empty with it) always says how long is left.
  useEffect(() => {
    if (held || !canTurn) return;
    setCycle(c => c + 1);
    const timer = setTimeout(() => {
      const keys = JSON.parse(slideKeys) as string[];
      setTurned(true);
      setActiveKey(key => keys[(Math.max(0,keys.indexOf(key??''))+1)%keys.length]);
    }, SLIDE_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [held, canTurn, activeKey, slideKeys]);

  useEffect(() => {
    return () => {
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    };
  }, []);

  function selectSlide(i: number) {
    if (i !== activeIndex) setTurned(true);
    setActiveKey(slides[i].key);
    setPaused(true);
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    resumeTimeoutRef.current = setTimeout(() => setPaused(false), PAUSE_AFTER_CLICK_MS);
  }

  return (
    <section ref={panelRef} className="front-panel front-home-panel front-events-panel"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}>
      <div className="front-panel-head">
        <h2 className="section-title">{t('events.title')}</h2>
        {showHeaderLink && <Link prefetch={false} href="/schedule" className="front-panel-link">{t('events.schedule')}</Link>}
      </div>
      {slides.length === 0 && <p className="hint">{t('events.none')}</p>}
      {/* Overlap the slides in one grid cell so the tallest caption reserves the space
          for every selection, including broadcasts with regional links. */}
      <div className="front-events-slides" data-turned={turned ? '' : undefined}>
        {slides.map((slide, index) => {
          const current = index === activeIndex;
          const shopEnd = slide.event ? eventShopEnd(slide.event) : null;
          const shopOnly = !!shopEnd && slide.event && clock >= slide.event.end.getTime();
          const own = slide.event ? official.event(slide.event.name) : null;
          const poster = own?.art ?? slide.event?.poster;
          const globalCard = slide.broadcast ? broadcastStartCard(slide.broadcast.primary)
            : gameEventStartCard(slide.event, server, server === 'en' ? undefined : regionalEvents?.[slide.event.name]);
          // The card takes the official name and keeps Global's art: its picture is drawn on a canvas
          // for "Save image", and the official hosts let no other site read their pictures.
          const card = slide.event ? { ...globalCard, title: shownName(slide.event) } : globalCard;
          const showStartTimes = clock < card.instant && (!slide.broadcast || slide.broadcast.primary.status === 'upcoming');
          return <div key={slide.key} className="front-events-slide" data-current={current ? '' : undefined} inert={!current}>
            {slide.broadcast ? <BroadcastSlide group={slide.broadcast} now={clock} showArtwork={current} /> : <Link prefetch={false} href={`/events/${encodeURIComponent(slide.event.name)}`} className="front-events-main">
              <div className="front-events-poster-wrap">
                {current && poster && <Image src={poster} alt={shownName(slide.event)} fill sizes="600px" style={{ objectFit: 'contain' }} priority={priorityPoster && index === 0} />}
              </div>
              <div className="front-events-info">
                <span className="front-events-name" lang={own?.name ? official.lang : undefined}>{shownName(slide.event)}</span>
                <span className="front-window">
                  {!shopOnly && <span className="front-window-label">{timingLabel(server !== 'en' && !regionalEvents?.[slide.event.name]
                    ? 'global-fallback' : slide.event.releaseTiming ?? globalCard.timing)}</span>}
                  {shopOnly
                    ? <CountdownTimer target={shopEnd!} label={t('events.shopOnly')} closed />
                    : <CountdownTimer start={slide.event.start} target={slide.event.end} />}
                </span>
              </div>
            </Link>}
            {showStartTimes && <div className="front-event-actions">
              <button type="button" className="btn-sm front-event-start-trigger" aria-haspopup="dialog" aria-label={t('events.timezonesFor', { event: card.title })} onClick={() => {
                setActiveKey(slide.key);
                setStartCard(card);
              }}>
                {t('events.timezones')}
              </button>
            </div>}
          </div>;
        })}
        {/* From the first start of the timer, so the line never runs ahead of it before hydration. */}
        {!reduced && canTurn && cycle > 0 && <CarouselTimer key={cycle} ms={SLIDE_INTERVAL_MS} held={held} />}
      </div>

      {/* The slides' index: a text tile per slide, its name over its status and dates, under
          the poster at every width. The tiles choose a slide; the poster is the link. */}
      {slides.length > 1 && (
        <div className="front-events-dots" onKeyDown={event => carouselKeys(event, selectSlide)}>
          {slides.map((s, i) => {
            const own = s.event ? official.event(s.event.name) : null;
            const status = t(s.broadcast
              ? (s.broadcast.primary.status === 'live' ? 'events.dot.onAir' : 'events.dot.broadcast')
              : s.isUpcoming
                ? 'events.dot.upcoming'
                : clock >= s.event.end.getTime()
                  ? 'events.dot.shopOnly'
                  : 'events.dot.live');
            return (
              <button
                type="button"
                key={s.key}
                className={`btn-bare front-events-dot${i === activeIndex ? ' active' : ''}`}
                onClick={() => selectSlide(i)}
                /* Availability is in the name and the status word, never the colour: teal marks only the selected slide. */
                title={s.broadcast ? s.broadcast.primary.title : t(s.isUpcoming ? 'events.tip.upcoming' : clock >= s.event.end.getTime() ? 'events.tip.closed' : 'events.tip.open', { event: shownName(s.event) })}
                aria-label={s.broadcast ? s.broadcast.primary.title : t(s.isUpcoming ? 'events.name.upcoming' : clock >= s.event.end.getTime() ? 'events.name.closed' : 'events.name.open', { event: shownName(s.event) })}
                aria-current={i === activeIndex}
              >
                <span className="front-events-dot-body">
                  <span className="front-events-dot-title" lang={own?.name ? official.lang : undefined}>{s.broadcast ? s.broadcast.primary.title : shownName(s.event)}</span>
                  <span className="front-events-dot-meta">{s.broadcast ? status : `${status} · ${s.event.dateRange}`}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {startCard && <EventStartTimesDialog card={startCard} onClose={() => setStartCard(null)} />}
    </section>
  );
}

function BroadcastSlide({group,now,showArtwork}:{group:BroadcastGroup;now:number;showArtwork:boolean}) {
  const broadcast=group.primary;
  const t=useSiteText(HOME_TEXT);
  const say=useSiteText(SCHEDULE_TEXT);
  return <>
    <a href={broadcast.url} target="_blank" rel="noopener noreferrer" className="front-events-main">
      <div className="front-events-poster-wrap">
        {showArtwork && broadcast.thumbnail && <Image src={broadcast.thumbnail} alt={broadcast.title} fill sizes="600px" style={{objectFit:'contain'}} />}
      </div>
      <div className="front-events-info">
        <span className={broadcast.status==='live'?'badge-live':'badge-upcoming'}>{t(broadcast.status==='live'?'broadcast.live':Date.parse(broadcast.startsAt)<=now?'broadcast.soon':'broadcast.upcoming')}</span>
        <span className="front-events-name">{say(broadcast.game==='endfield'?'game.endfield':'game.arknights')} · {BROADCAST_REGIONS[broadcast.region]} — {broadcast.title} <ExternalLinkIcon /></span>
        <LocalTime iso={broadcast.startsAt} precision="minute" />
        {broadcast.status==='upcoming'&&Date.parse(broadcast.startsAt)>now&&<CountdownTimer target={new Date(broadcast.startsAt)} label={t('broadcast.startsIn')} />}
      </div>
    </a>
    {group.others.length>0&&<ul className="front-broadcast-regions" aria-label={t('broadcast.others')}>
      {group.others.map(other=><li key={other.id}>
        <a className="btn ghost btn-sm" href={other.url} target="_blank" rel="noopener noreferrer">{other.status==='ended'?t('broadcast.replay',{region:BROADCAST_REGIONS[other.region]}):other.status==='live'?t('broadcast.regionLive',{region:BROADCAST_REGIONS[other.region]}):BROADCAST_REGIONS[other.region]} <ExternalLinkIcon /></a>
        {' · '}<LocalTime iso={other.startsAt} precision="minute" />
      </li>)}
    </ul>}
  </>;
}
