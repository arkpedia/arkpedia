import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useEffect, useRef, useState } from 'react';
import { formatShortDate } from '@/lib/i18n/dateFormat';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import CarouselTimer from './CarouselTimer';
import { carouselKeys } from '@/lib/ui/carouselKeys';
import Image from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import Link from 'next/link';
import { TwitchStream } from '@/lib/community/twitch';
import { YouTubeVideo } from '@/lib/music/youtube';
import { CommunityEvent } from '@/lib/schedule/eventTypes';
import { useLiveTwitchStreams } from '@/lib/community/useLiveTwitchStreams';
import { formatChapterTime } from '@/lib/ui/formatSeconds';
import { featuredChannelVideos, videoDate } from '@/lib/music/youtubeDiscovery';
import { currentVideoRelevance, officialRelevanceName, type VideoDiscoveryContext, type VideoRelevance } from '@/lib/music/youtubeRelevance';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

type Slide =
  | { kind: 'stream'; data: TwitchStream }
  | { kind: 'video'; data: YouTubeVideo }
  | { kind: 'event'; data: CommunityEvent };

const FADE_INTERVAL_MS = 6000;

/** "19 Aug 2026 – 2 Sept 2026", the same shape the community page's event list
 *  prints. A start date on its own says an event happened, not whether it is
 *  still happening, which is the question the front page is being asked. */
function formatEventWindow(locale: string, startTime: string, endTime?: string, timeZone?: string): string {
  const fmt = (d: Date) => formatShortDate(d, locale, { timeZone });
  const a = new Date(startTime);
  if (Number.isNaN(a.getTime())) return '';
  // Same default the schedule uses when an event carries no end: one day.
  const b = endTime ? new Date(endTime) : new Date(a.getTime() + 24 * 60 * 60 * 1000);
  const from = fmt(a);
  const to = Number.isNaN(b.getTime()) ? from : fmt(b);
  return from === to ? from : `${from} \u2013 ${to}`;
}

/** The quieter second path, the panel head's small link: the card opens the stream or the
 *  video itself (what a reader who presses a LIVE thumbnail wants), and this opens the World
 *  section that collects the rest. It follows the slide, so the label and destination always
 *  name what is on screen. `label` is a HOME_TEXT key. */
function worldDestination(kind: Slide['kind'] | null): { href: string; label: 'community.moreTwitch' | 'community.moreVideos' | 'community.world' } {
  if (kind === 'stream') return { href: '/world?section=twitch', label: 'community.moreTwitch' };
  if (kind === 'video') return { href: '/world?section=youtube', label: 'community.moreVideos' };
  if (kind === 'event') return { href: '/world?section=offline', label: 'community.world' };
  return { href: '/world', label: 'community.world' };
}

interface Props {
  videos: YouTubeVideo[];
  now: number;
  context?: VideoDiscoveryContext;
  event: CommunityEvent | null;
  /** The head's small link to World (pageIsDisclosed on the home page). */
  showHeaderLink?: boolean;
}

export default function CommunityFader({ videos, now, context, event, showHeaderLink = true }: Props) {
  const { streams } = useLiveTwitchStreams();
  const stream = streams[0] ?? null;
  const featuredVideos = featuredChannelVideos(videos, now, context);
  const slides: Slide[] = [
    ...(stream ? [{ kind: 'stream', data: stream } as Slide] : []),
    ...(featuredVideos[0] ? [{ kind: 'video', data: featuredVideos[0] } as Slide] : []),
    ...(event ? [{ kind: 'event', data: event } as Slide] : []),
  ];

  // One YouTube slot; each completed carousel round chooses the next creator.
  const t = useSiteText(HOME_TEXT);
  const locale = useSiteLocale();
  // Why a video is current names an event, an operator or an outfit: in the game's own name for
  // the reader's language, looked up by the record (never by the shortened English label).
  const material = useOfficialMaterial();
  const names = useOfficialRecordNames();
  const officialRelevantName = (say: NonNullable<VideoRelevance['say']>) => officialRelevanceName(say, {
    event: key => material.event(key)?.name, operator: names.operator, outfit: names.outfit,
  });
  const [position, setPosition] = useState(0);
  const index = slides.length ? ((position % slides.length) + slides.length) % slides.length : 0;
  const videoIndex = featuredVideos.length ? ((Math.floor(position / slides.length) % featuredVideos.length) + featuredVideos.length) % featuredVideos.length : 0;
  // Bumped on every swipe or dot press so the rotation timer restarts and
  // counts from the interaction instead of yanking the chosen slide away.
  const [interactionKey, setInteractionKey] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Held while the pointer or keyboard focus is on the panel: a slide the reader is about to
  // open never swaps out from under them. Two holds, so the pointer leaving never releases a
  // panel that still holds focus.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  // The event's days in UTC on the server and the first render, so hydration has nothing to
  // correct, then in the reader's own zone (as components/ui/LocalTime.tsx does).
  const [zone, setZone] = useState<string | undefined>('UTC');
  useEffect(() => { setZone(undefined); }, []);

  // Held off screen too, where nobody is watching it turn.
  const panelRef = useRef<HTMLElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  const hasSlides = slides.length > 0;
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    watch.observe(panel);
    return () => { watch.disconnect(); setOffscreen(false); };
  }, [hasSlides]);
  // With one slide it still turns while there are other videos for the slot.
  const canTurn = slides.length > 1 || featuredVideos.length > 1;
  const reduced = useReducedMotion();
  const held = reduced || paused || offscreen;
  // Counts each start of the turn's timer, so the timer bar starts over with it.
  const [cycle, setCycle] = useState(0);

  // One timeout per slide, started again on every turn, press and release, so the timer bar
  // (which restarts from empty with it) always says how long is left.
  useEffect(() => {
    if (!canTurn || held) return;
    setCycle((c) => c + 1);
    const timer = setTimeout(() => {
      setPosition((i) => i + 1);
    }, FADE_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [canTurn, held, position, interactionKey]);

  const goTo = (next: number) => {
    setPosition((current) => Math.floor(current / slides.length) * slides.length + next);
    setInteractionKey((k) => k + 1);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || slides.length <= 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // Mostly-vertical or tiny movement is a scroll or a tap, not a swipe.
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    goTo(dx < 0 ? index + 1 : index - 1);
  };

  const current = slides.length ? index % slides.length : 0;
  const headerLink = worldDestination(slides[current]?.kind ?? null);
  const head = <div className="front-panel-head">
    <h2 className="section-title">{t('community.title')}</h2>
    {showHeaderLink && <Link prefetch={false} href={headerLink.href} className="front-panel-link">{t(headerLink.label)}</Link>}
  </div>;

  if (slides.length === 0) {
    return (
      <section className="front-panel front-home-panel front-community-panel">
        {head}
        <p className="hint">{t('community.none')}</p>
      </section>
    );
  }

  const slide = (active: Slide) => {
    const published = active.kind === 'video' ? videoDate(active.data.publishedAt, locale) : '';
    const relevant = active.kind === 'video' && context ? currentVideoRelevance(active.data, context, now).say : undefined;
    const relevantName = relevant ? officialRelevantName(relevant) : '';
    if (active.kind === 'stream') return (
      <a className="front-community-item" href={active.data.url} target="_blank" rel="noopener noreferrer">
        <div className="front-community-thumb-wrap">
          <Image src={active.data.thumbnailUrl} alt={active.data.title} fill sizes="384px" style={{ objectFit: 'cover' }} />
          <span className="badge-live front-live-badge">{t('community.live')}</span>
        </div>
        <p className="front-community-title">{active.data.title}</p>
        <p className="hint">{t('community.onTwitch', { channel: active.data.displayName })} <ExternalLinkIcon /></p>
      </a>
    );
    if (active.kind === 'video') return (
      <a className="front-community-item" href={active.data.url} target="_blank" rel="noopener noreferrer">
        <div className="front-community-thumb-wrap">
          <Image src={active.data.thumbnail} alt={active.data.title} fill sizes="384px" style={{ objectFit: 'cover' }} />
        </div>
        <p className="front-community-title">{active.data.title}</p>
        <p className="hint">{t('community.onYouTube', { channel: active.data.channelLabel })}{published ? <> · <time dateTime={active.data.publishedAt}>{published}</time></> : active.data.archived ? ` · ${t('community.archive')}` : ''}{active.data.startSeconds ? ` · ${t('community.startsAt', { time: formatChapterTime(active.data.startSeconds) })}` : ''} <ExternalLinkIcon /></p>
        {relevant && <p className="hint">{t(`community.relevant.${relevant.kind}`, { name: relevantName })}</p>}
      </a>
    );
    return (
      <Link prefetch={false} className="front-community-item" href="/world?section=offline">
        {/* Offline events carry no art: the picture's own frame says where and what the event is,
            and keeps the pips where they are under every slide. */}
        <div className="front-community-thumb-wrap front-community-event-thumb">
          <svg className="front-community-event-pin" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
            <circle cx="12" cy="10" r="2.4" />
          </svg>
          <span className="front-community-event-country">{active.data.country}</span>
          <span className="front-community-event-kind">{t(`community.eventKind.${active.data.kind ?? 'official'}`)}</span>
        </div>
        <p className="front-community-title">{active.data.name}</p>
        <p className="hint">{formatEventWindow(locale, active.data.startTime, active.data.endTime, zone)}</p>
      </Link>
    );
  };

  return (
    <section ref={panelRef} className="front-panel front-home-panel front-community-panel"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}>
      {head}
      {/* Every slide is in the markup, stacked in one grid cell, and only the current one shows:
          the panel is as tall as its tallest slide, so turning one never moves the page
          (a long event name took a line more than a video's title). pan-y keeps vertical
          drags as native scroll; horizontal swipes flip slides. */}
      <div
        className="front-community-fade-wrap"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{ touchAction: 'pan-y' }}
      >
        {slides.map((item, i) => (
          // visibility: hidden (front.css) takes the others out of the tab order and the accessibility tree.
          <div key={item.kind} className="front-community-slide" data-current={i === current ? '' : undefined}>
            {item.kind === 'video' ? (
              // Stack the alternatives inside this single slot to reserve the tallest
              // caption. Inherit visibility so an inactive outer slide stays hidden.
              <div className="front-community-video-options">
                {featuredVideos.map((data, candidate) => (
                  <div key={data.videoId} className="front-community-video-option" data-current={candidate === videoIndex ? '' : undefined}>
                    {slide({ kind: 'video', data })}
                  </div>
                ))}
              </div>
            ) : slide(item)}
          </div>
        ))}
        {/* From the first start of the timer, so the line never runs ahead of it before hydration. */}
        {!reduced && canTurn && cycle > 0 && <CarouselTimer key={cycle} ms={FADE_INTERVAL_MS} held={held} />}
      </div>

      {slides.length > 1 && (
        <div className="front-community-dots" onKeyDown={event => carouselKeys(event, goTo)}>
          {slides.map((item, i) => {
            // A slide's kind is its name: there is never more than one of each.
            const label = t(`community.dot.${item.kind}`);
            return (
              <button
                key={item.kind}
                type="button"
                className={`front-community-dot${i === current ? ' active' : ''}`}
                title={label}
                aria-label={label}
                aria-current={i === current}
                onClick={() => goTo(i)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
