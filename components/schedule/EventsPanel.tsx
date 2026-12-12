import { carouselKeys } from '@/components/home/carouselKeys';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useEffect, useRef, useState } from 'react';
import { useReaderClock } from '@/lib/time/readerClock';
import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import SponsoredSlot from '../ui/SponsoredSlot';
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
import { SCHEDULE_TEXT } from './strings';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';

const SLIDE_INTERVAL_MS = 8000;
const PAUSE_AFTER_CLICK_MS = 30000;

type SlideItem = { key:string; event:GameEvent; isUpcoming:boolean; broadcast?:never } | { key:string; broadcast:BroadcastGroup; event?:never; isUpcoming?:never };

interface Props {
  ongoing: GameEvent[];
  upcoming: GameEvent | null;
  server?: GameServer;
  regionalEvents?: RegionalSchedule['events'];
  /** The request's clock (epoch ms), from the page's contentPageClock `now`: used by the
   *  server markup and the first client paint for event status. Required,
   *  because a panel that read the clock itself rendered the reader's answer over the
   *  server's and failed hydration once an event closed in between. */
  now: number;
  showHeaderLink?: boolean;
}

export default function EventsPanel({ ongoing, upcoming, now, server = 'en', regionalEvents, showHeaderLink = true }: Props) {
  const t = useSiteText(HOME_TEXT);
  // An event's official name and key art in the reader's language, where the game has them
  // (lib/i18n/officialMaterial.ts). The link and the slide's key stay the English name.
  const official = useOfficialMaterial();
  const shownName = (event: GameEvent) => official.event(event.name)?.name ?? event.name;
  // Keep the first paint on the request clock. After mount, retire the start-time
  // button at the scheduled second, including for a livestream.
  const clock = useReaderClock(now, { tickMs: 1000, precision: 'second', onFocus: true });
  const {broadcasts,featuredLiveIds} = useOfficialBroadcasts();
  const slides: SlideItem[] = [
    ...featuredBroadcastGroups(broadcasts,clock,featuredLiveIds).map(broadcast=>({key:broadcast.key,broadcast})),
    ...ongoing.map((event) => ({ key:event.name, event, isUpcoming: clock < event.start.getTime() })),
    ...(upcoming ? [{ key:upcoming.name, event: upcoming, isUpcoming: clock < upcoming.start.getTime() }] : []),
  ];

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const slideKeys = JSON.stringify(slides.map(slide=>slide.key));
  const activeIndex = Math.max(0,slides.findIndex(slide=>slide.key===activeKey));
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [paused, setPaused] = useState(false);
  const [startCard, setStartCard] = useState<EventStartCard | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showingStartCard = startCard !== null;

  useEffect(() => {
    if (reduced || paused || showingStartCard || slides.length <= 1) return;
    const interval = setInterval(() => {
      if (panelRef.current?.matches(':focus-within, :hover')) return;
      const keys = JSON.parse(slideKeys) as string[];
      setActiveKey(key => keys[(Math.max(0,keys.indexOf(key??''))+1)%keys.length]);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [reduced, paused, showingStartCard, slides.length, slideKeys]);

  useEffect(() => {
    return () => {
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    };
  }, []);

  function selectSlide(i: number) {
    setActiveKey(slides[i].key);
    setPaused(true);
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    resumeTimeoutRef.current = setTimeout(() => setPaused(false), PAUSE_AFTER_CLICK_MS);
  }

  const header = (
    <div className="front-panel-head">
      <h2 className="section-title">{t('events.title')}</h2>
      {showHeaderLink && <Link prefetch={false} href="/schedule" className="front-panel-link">{t('events.schedule')}</Link>}
    </div>
  );
  return (
    <section ref={panelRef} className="front-panel front-home-panel front-events-panel">
      {slides.length <= 1 && header}
      {slides.length === 0 && <p className="hint">{t('events.none')}</p>}
      {/* Overlap the slides in one grid cell so the tallest caption reserves the space
          for every selection, including broadcasts with regional links. */}
      <div className="front-events-slides">
        {slides.map((slide, index) => {
          const current = index === activeIndex;
          const shopEnd = slide.event ? eventShopEnd(slide.event) : null;
          const shopOnly = !!shopEnd && slide.event && clock >= slide.event.end.getTime();
          const own = slide.event ? official.event(slide.event.name) : null;
          const poster = own?.art ?? slide.event?.poster;
          const globalCard = slide.broadcast ? broadcastStartCard(slide.broadcast.primary)
            : gameEventStartCard(slide.event, server, regionalEvents?.[slide.event.name]);
          // The card takes the official name and keeps Global's art: its picture is drawn on a canvas
          // for "Save image", and the official hosts let no other site read their pictures.
          const card = own?.name ? { ...globalCard, title: own.name } : globalCard;
          const showStartTimes = clock < card.instant && (!slide.broadcast || slide.broadcast.primary.status === 'upcoming');
          return <div key={slide.key} className="front-events-slide" data-current={current ? '' : undefined} inert={!current}>
            {slide.broadcast ? <BroadcastSlide group={slide.broadcast} now={clock} showArtwork={current} /> : <Link prefetch={false} href={`/events/${encodeURIComponent(slide.event.name)}`} className="front-events-main">
              <div className="front-events-poster-wrap">
                {current && poster && <Image src={poster} alt={shownName(slide.event)} fill sizes="600px" style={{ objectFit: 'contain' }} priority={index === 0} />}
              </div>
              <div className="front-events-info">
                <span className="front-events-name" lang={own?.name ? official.lang : undefined}>{shownName(slide.event)}</span>
                {shopOnly
                  ? <CountdownTimer target={shopEnd!} label={t('events.shopOnly')} closed />
                  : <CountdownTimer start={slide.event.start} target={slide.event.end} />}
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
      </div>

      {slides.length > 1 && (
        <div className="front-events-index">
          {header}
          <div className="front-events-dots" onKeyDown={event => carouselKeys(event, selectSlide)}>
            {slides.map((s, i) => {
              const label = s.broadcast ? s.broadcast.primary.title : shownName(s.event);
              const status = t(s.broadcast
                ? (s.broadcast.primary.status === 'live' ? 'events.dot.live' : 'events.dot.broadcast')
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
                  /* Stage availability remains in the name; colour marks only the selected slide. */
                  title={s.broadcast ? s.broadcast.primary.title : t(s.isUpcoming ? 'events.tip.upcoming' : clock >= s.event.end.getTime() ? 'events.tip.closed' : 'events.tip.open', { event: shownName(s.event) })}
                  aria-label={s.broadcast ? s.broadcast.primary.title : t(s.isUpcoming ? 'events.name.upcoming' : clock >= s.event.end.getTime() ? 'events.name.closed' : 'events.name.open', { event: shownName(s.event) })}
                  aria-current={i === activeIndex}
                >
                  <span className="front-events-dot-body">
                    <span className="front-events-dot-title">{label}</span>
                    <span className="front-events-dot-meta">{s.broadcast ? status : `${status} · ${s.event.dateRange}`}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <SponsoredSlot placement="home" className="front-panel front-home-panel front-sponsored-panel" />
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
