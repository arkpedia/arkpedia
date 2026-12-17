import { useRef, useState, type SyntheticEvent } from 'react';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import Image, { ContentArt } from '@/components/content/ContentImage';
import Link from 'next/link';
import CountdownTimer from '../ui/CountdownTimer';
import { GachaBannerWithWindow } from '@/lib/home/frontPageContent';
import { isBannerLive } from '@/lib/gacha/upcomingBanners';
import { windowCountdown } from '@/lib/schedule/gameWindow';
import { useShortCountdown } from '@/components/ui/useShortCountdown';
import { useReaderClock } from '@/lib/time/readerClock';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import FeaturedLineup from './FeaturedLineup';
import type { FeaturedPortrait } from '@/lib/home/featuredPortraits';
import { carouselKeys } from '@/lib/ui/carouselKeys';
import { ARRIVED } from '@/lib/ui/imageArrival';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';

interface Props {
  banners: GachaBannerWithWindow[];
  activeIndex: number;
  onSelect: (index: number) => void;
  /** The featured operators' portraits by name (lib/home/featuredPortraits.ts). */
  portraits?: Record<string, FeaturedPortrait>;
  /** The request's clock (epoch ms), from the page's contentPageClock `now`. Required: the
   *  LIVE and "Starts in" badges render from it on the server and in the first client paint,
   *  which must agree, and from the reader's clock once mounted (lib/time/readerClock.ts). */
  now: number;
  /** The small link to the simulator beside the heading (pageIsDisclosed on the home page). */
  showHeaderLink?: boolean;
}

type BannerState = { kind: 'live' } | { kind: 'upcoming'; startsIn: string; startsInShort: string } | null;

/** Where a banner stands at `clock`. Live is isBannerLive, the test /gacha's LIVE NOW badge
 *  uses; "Starts in" is windowCountdown's label, the one CountdownTimer shows under the
 *  poster; the time left is useShortCountdown's, the map tooltip's ("20d 5h", "5h 12m"). Over
 *  (a tab left open past a banner's end) is neither. */
function bannerState(banner: GachaBannerWithWindow, clock: number, countdown: ReturnType<typeof useShortCountdown>): BannerState {
  if (isBannerLive(banner, clock)) return { kind: 'live' };
  if (windowCountdown(banner.start, banner.end, new Date(clock)).label !== 'Starts in') return null;
  const start = banner.start.toISOString();
  return { kind: 'upcoming', startsIn: countdown(start, clock, 'full'), startsInShort: countdown(start, clock, 'largest') };
}

/** The site's one live badge (.badge-live) and its amber "Starts in" twin (.badge-upcoming),
 *  both drawn in arkpedia-theme.css; front.css only places them over the art. On a compact
 *  thumbnail the countdown is its largest unit ("in 20d"): the whole of it is the poster's. */
function StateBadge({ state, compact = false }: { state: BannerState; compact?: boolean }) {
  const t = useSiteText(HOME_TEXT);
  if (!state) return null;
  if (state.kind === 'live') return <span className="badge-live">{t('banners.live')}</span>;
  return <span className="badge-upcoming">{compact ? t('banners.in', { time: state.startsInShort }) : t('banners.startsIn', { time: state.startsIn })}</span>;
}

/** The thumbnail's accessible name: the banner, and whether it is live or when it opens. */
function thumbLabel(name: string, state: BannerState, t: SiteText<typeof HOME_TEXT.messages>): string {
  if (!state) return name;
  return state.kind === 'live' ? t('banners.name.live', { banner: name }) : t('banners.name.starts', { banner: name, time: state.startsIn });
}

export default function GachaBannersPanel({ banners, activeIndex, onSelect, portraits, now, showHeaderLink = true }: Props) {
  // The request's clock first, so the markup and the first client paint agree; the reader's
  // after mount, re-read each minute and on focus (a tab left open sees a banner open or end),
  // as /gacha reads it for its LIVE NOW.
  const clock = useReaderClock(now, { tickMs: 60_000, onFocus: true });
  const countdown = useShortCountdown();
  const t = useSiteText(HOME_TEXT);
  // A banner's official name and art in the reader's language, for a banner that is the same on
  // every server (lib/i18n/officialMaterial.ts): a Standard, Kernel or Joint Operation pool keeps
  // Global's. The link and the key stay the English name.
  const official = useOfficialMaterial();
  const shownName = (banner: GachaBannerWithWindow) => official.banner(banner.name)?.name ?? bannerDisplayName(banner.name);
  const shownArt = (banner: GachaBannerWithWindow) => official.banner(banner.name)?.art ?? banner.banner_image;
  // The artwork reveal (styles/core/motion.css) answers the reader's own pick, never the load:
  // the first banner is a phone's LCP. The old picture stays up until the new one is in
  // (lib/ui/imageArrival.ts), so the mark goes on at the new picture's load, and comes off
  // when the reveal ends or on the next pick, which starts it over.
  const [picked, setPicked] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const awaitingArt = useRef(false);
  const pick = (index: number) => {
    if (index !== activeIndex) {
      awaitingArt.current = true;
      setPicked(true);
      setRevealing(false);
    }
    onSelect(index);
  };
  const artLoaded = (event: SyntheticEvent<HTMLImageElement>) => {
    if (!awaitingArt.current) return;
    awaitingArt.current = false;
    // Art that follows a banner without any is a new image, and already fades in as it arrives.
    if (!event.currentTarget.hasAttribute(ARRIVED)) setRevealing(true);
  };
  const head = <div className="front-panel-head">
    <h2 className="section-title">{t('banners.title')}</h2>
    {showHeaderLink && <Link prefetch={false} href="/gacha-simulator" className="front-panel-link">{t('banners.simulator')}</Link>}
  </div>;

  if (banners.length === 0) {
    return (
      <section className="front-panel front-home-panel front-gacha-panel">
        {head}
        <p className="hint">{t('banners.none')}</p>
      </section>
    );
  }

  const active = banners[Math.min(activeIndex, banners.length - 1)];

  return (
    <section className="front-panel front-home-panel front-gacha-panel">
      {head}
      <div className="front-gacha-main">
        <Link prefetch={false} href={`/gacha-simulator?banner=${encodeURIComponent(active.name)}`} className="front-gacha-poster-wrap"
          data-front-reveal={revealing ? '' : undefined} onAnimationEnd={event => { if (event.animationName === 'front-art-reveal') setRevealing(false); }}>
          {/* The home page's hero on a phone (its LCP at 390): the first banner is fetched
              at once and first, and a banner picked later comes in on screen. Without art
              yet (null until the image repository publishes it), /gacha's placeholder. */}
          {shownArt(active)
            ? <>
              <ContentArt className="front-gacha-backdrop" aria-hidden="true" ownColors src={shownArt(active)!} />
              <Image src={shownArt(active)!} alt={shownName(active)} fill sizes="600px" style={{ objectFit: 'contain' }} priority={activeIndex === 0} onLoad={artLoaded} />
            </>
            : <span className="art-placeholder front-gacha-art-placeholder">{t('banners.noArtYet')}</span>}
          <StateBadge state={bannerState(active, clock, countdown)} />
        </Link>
      </div>

      {banners.length > 1 && (
        <div className="front-gacha-thumbs" onKeyDown={event => carouselKeys(event, pick)}>
          {banners.map((b, i) => {
            const state = bannerState(b, clock, countdown);
            return (
              <button
                type="button"
                key={b.name}
                className={`front-gacha-thumb${i === activeIndex ? ' active' : ''}`}
                onClick={() => pick(i)}
                title={thumbLabel(shownName(b), state, t)}
                aria-label={thumbLabel(shownName(b), state, t)}
                aria-current={i === activeIndex ? 'true' : undefined}
              >
                {shownArt(b) ? (
                  /* Request enough source width for the landscape preview's cover
                     crop; a tiny rendition becomes blurry when scaled to its height. */
                  <Image src={shownArt(b)!} alt="" width={192} height={61} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span className="art-placeholder" aria-hidden="true">{t('banners.noArt')}</span>
                )}
                <StateBadge state={state} compact />
              </button>
            );
          })}
        </div>
      )}

      {/* The banner shown, after the pictures that switch it: its name, its time and who is in it. */}
      <div className="front-gacha-info">
        {/* Every banner's name holds its room in one cell, as the carousels' slides do, so a
            pick whose name takes a line more or less moves nothing under it. */}
        <span className="front-gacha-caption">
          <span key={active.name} className="front-gacha-name" data-picked={picked ? '' : undefined} lang={official.banner(active.name)?.name ? official.lang : undefined}>{shownName(active)}</span>
          {banners.filter(b => b !== active).map(b => <span key={b.name} className="front-gacha-name-room" data-name={shownName(b)} lang={official.banner(b.name)?.name ? official.lang : undefined} aria-hidden="true" />)}
        </span>
        <CountdownTimer start={active.start} target={active.end} />
      </div>
      <FeaturedLineup banner={active} banners={banners} portraits={portraits} />
    </section>
  );
}
