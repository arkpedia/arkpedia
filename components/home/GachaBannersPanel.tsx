import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useRef, useState, type SyntheticEvent } from 'react';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import CountdownTimer from '../ui/CountdownTimer';
import { GachaBannerWithWindow } from '@/lib/home/frontPageContent';
import { isLineupPending } from '@/lib/gacha/bannerLineup';
import { isBannerLive } from '@/lib/gacha/upcomingBanners';
import { windowCountdown } from '@/lib/schedule/gameWindow';
import { useShortCountdown } from '@/components/ui/useShortCountdown';
import { useReaderClock } from '@/lib/time/readerClock';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import FeaturedLineup from './FeaturedLineup';
import type { FeaturedPortrait } from '@/lib/home/featuredPortraits';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { ARRIVED } from '@/lib/ui/imageArrival';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { plannerBannerTiming } from '@/lib/gacha/bannerTimingLabel';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';

interface Props {
  banners: GachaBannerWithWindow[];
  activeIndex: number;
  onSelect: (index: number) => void;
  /** The featured operators' portraits by name (lib/home/featuredPortraits.ts). */
  portraits?: Record<string, FeaturedPortrait>;
  /** The request's clock (epoch ms), from the page's contentPageClock `now`.
   *  Timing labels render from it on the server and in the first client paint,
   *  which must agree, and from the reader's clock once mounted (lib/time/readerClock.ts). */
  now: number;
  /** The small link to the simulator beside the heading (pageIsDisclosed on the home page). */
  showHeaderLink?: boolean;
  /** The first poster is a hero on the homepage. Embedded panels load it in view. */
  priorityPoster?: boolean;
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

/** Keep pool numbers when shortening recurring names. A solo banner is easier
 * to find by its operator, with the official banner name on the panel and tab tooltip. */
function choiceName(banner: GachaBannerWithWindow, name: string, operatorName: (operator: string) => string) {
  const pool = name.replace(/^Standard Pool #(?=\d)/, 'Standard ').replace(/^Joint Operation (?=\d)/, 'Joint Op. ').replace(/^Kernel #(?=\d)/, 'Kernel ');
  if (pool !== name) return pool;
  return banner.six_stars?.length === 1 && !banner.globalLineupPending && banner.lineupSource !== 'pending'
    ? operatorName(banner.six_stars[0]) : name;
}

function choiceTitle(name: string, state: BannerState, t: SiteText<typeof HOME_TEXT.messages>): string {
  if (!state) return name;
  return state.kind === 'live' ? t('banners.name.live', { banner: name }) : t('banners.name.starts', { banner: name, time: state.startsIn });
}

export default function GachaBannersPanel({ banners, activeIndex, onSelect, portraits, now, showHeaderLink = true, priorityPoster = true }: Props) {
  // The request's clock first, so the markup and the first client paint agree; the reader's
  // after mount, re-read each minute and on focus (a tab left open sees a banner open or end),
  // as /gacha reads it for its LIVE NOW.
  const clock = useReaderClock(now, { tickMs: 60_000, onFocus: true });
  const countdown = useShortCountdown();
  const timingLabel = useTimingLabel();
  const t = useSiteText(HOME_TEXT);
  // Keep the canonical link key. JP and KR use only their own pool artwork.
  const official = useOfficialMaterial();
  const names = useOfficialRecordNames();
  const hold = useSwitchHold('home-banners');
  const shownName = (banner: GachaBannerWithWindow) => official.banner(banner.name)?.name ?? bannerDisplayName(banner.name);
  const shownArt = (banner: GachaBannerWithWindow) => banner.timingServer === 'jp' || banner.timingServer === 'kr' ? banner.banner_image : official.banner(banner.name)?.art ?? banner.banner_image;
  // Some standard pools arrive with confirmed rate-ups before their poster.
  const lineupArt = (banner: GachaBannerWithWindow) => {
    const stars = banner.six_stars;
    if (isLineupPending(banner) || !stars?.length || stars.length > 2) return null;
    const images = stars.map(name => portraits?.[name]?.src);
    if (!images.every((src): src is string => !!src)) return null;
    return <span className="front-gacha-lineup-art" aria-hidden="true">
      {images.map(src => <Image key={src} src={src} alt="" width={180} height={360} />)}
    </span>;
  };
  // The artwork reveal (styles/core/motion.css) answers the reader's own pick, never the load:
  // the first banner is a phone's LCP. The old picture stays up until the new one is in
  // (lib/ui/imageArrival.ts), so the mark goes on at the new picture's load, and comes off
  // when the reveal ends or on the next pick, which starts it over.
  const reduced = useReducedMotion();
  const [picked, setPicked] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const awaitingArt = useRef(false);
  const pick = (index: number) => {
    if (index !== activeIndex) {
      hold.capture();
      awaitingArt.current = !reduced;
      setPicked(!reduced);
      setRevealing(false);
    }
    onSelect(index);
  };
  const artLoaded = (event: SyntheticEvent<HTMLImageElement>) => {
    if (reduced || !awaitingArt.current) return;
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

  const selected = Math.min(activeIndex, banners.length - 1);
  const active = banners[selected];
  const art = shownArt(active);
  const state = bannerState(active, clock, countdown);
  const options = banners.map((b, value) => {
    const status = bannerState(b, clock, countdown);
    const full = shownName(b);
    const preview = shownArt(b);
    const short = choiceName(b, full, names.operatorName);
    const narrow = short.replace(/^Standard (?=\d)/, 'Std. ').replace(/^Joint Op\. (?=\d)/, 'JO ');
    const title = choiceTitle(full, status, t);
    return {
      value, title, ariaLabel: short === full ? title : `${short} · ${title}`,
      label: <>
        <span className="front-gacha-preview">
          {preview
            ? <Image src={preview} alt={full} width={256} height={82} />
            : lineupArt(b) ?? <span className="art-placeholder front-gacha-empty">{t('banners.noArt')}</span>}
          {status?.kind === 'upcoming' && <span className="front-gacha-soon">{t('banners.in', { time: status.startsInShort })}</span>}
        </span>
        <span className="front-gacha-choice">
          {narrow === short ? short : <><span className="front-gacha-wide">{short}</span><span className="front-gacha-narrow">{narrow}</span></>}
        </span>
      </>,
    };
  });

  return (
    <section className="front-panel front-home-panel front-gacha-panel">
      {head}
      {banners.length > 1 && <Tabs className="front-gacha-tabs" label={t('banners.title')} id="home-banners" options={options} value={selected} onChange={pick} />}
      <div ref={hold.ref} style={hold.style} {...(banners.length > 1 ? tabPanelProps('home-banners', selected) : {})}>
        <Link prefetch={false} href={`/gacha-simulator?banner=${encodeURIComponent(active.name)}`} className="front-gacha-poster-wrap"
          aria-label={shownName(active)}
          data-front-reveal={revealing ? '' : undefined} onAnimationEnd={event => { if (event.animationName === 'front-art-reveal') setRevealing(false); }}>
          {art
            ? <Image src={art} alt={shownName(active)} width={1024} height={328} sizes="600px" priority={priorityPoster && activeIndex === 0} onLoad={artLoaded} />
            : lineupArt(active) ?? <span className="art-placeholder front-gacha-art-placeholder">{t('banners.noArtYet')}</span>}
        </Link>
        <div className="front-gacha-info">
          <span key={active.name} className="front-gacha-name" data-picked={picked ? '' : undefined} lang={official.banner(active.name)?.name ? official.lang : undefined}>{shownName(active)}</span>
          {state?.kind === 'live' && <span className="badge-live">{t('banners.live')}</span>}
          <span className="front-gacha-time front-window">
            <span className="front-window-label">{timingLabel(plannerBannerTiming(active))}</span>
            <CountdownTimer start={active.start} target={active.end} />
          </span>
        </div>
        <FeaturedLineup banner={active} portraits={portraits} />
      </div>
    </section>
  );
}
