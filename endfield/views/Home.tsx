import { previewPath, versionPath, videoThumbnail, type VersionVideo } from '../lib/versions';
import { EventVideos } from '@/components/events/EventVideos';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { useOfficialBroadcasts } from '@/lib/home/useOfficialBroadcasts';
import { SITE_EDITION } from '@/lib/edition/editions';
import { useReaderClock } from '@/lib/time/readerClock';
import { useServer } from '../components/Server';
import { timeLabel } from '../lib/calendar';
import { serverZone, type Server } from '../lib/server';
import { homeVersions } from '../lib/preview';
import { siteHref } from '../lib/siteHref';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import GameArt from '../components/GameArt';
import ArtworkButton from '../components/ArtworkButton';
import PageMeta from '@/components/layout/PageMeta';
import CatalogueLink from '@/components/ui/CatalogueLink';
import SponsoredSlot from '@/components/ui/SponsoredSlot';
import styles from '../components/Home.module.css';
import NewsCard, { NewsSource } from '../components/NewsCard';
import GameIcon from '../components/GameIcon';
import Banners from '../components/Banners';
import type { HomeProps } from '../lib/pageData';
import { useLiveCalendar, useLiveNews } from '../lib/live';

const TEXT = {
  starts: 'Starts in', watch: 'Watch on YouTube',
  title: (version: string) => `Version ${version} preview program`,
};

function Premiere({ startsAt, server }: { startsAt: string; server: Server }) {
  const now = useReaderClock(0, { precision: 'second', tickMs: 1000, onFocus: true });
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start) || now >= start) return null;
  const seconds = Math.ceil((start - now) / 1000);
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return <div className={styles.dates}>
    {now > 0 && <b role="timer">{TEXT.starts} {days > 0 && `${days}d `}{clock}</b>}
    <time dateTime={startsAt}>{timeLabel(start, server)} {serverZone(server)}</time>
  </div>;
}

function Preview({ video, image }: { video: VersionVideo; image: string }) {
  const poster = image === previewPath(video) ? image : undefined;
  const server = useServer();
  const title = TEXT.title(video.version);
  const youtubeUrl = `https://www.youtube.com/watch?v=${video.youtubeId}`;
  return <>
    <div className={styles.byline}>
      {video.startsAt && <Premiere startsAt={video.startsAt} server={server} />}
      <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={youtubeUrl}>
        {TEXT.watch} <ExternalLinkIcon />
      </a>
    </div>
    {SITE_EDITION === 'endfield' ?
      <a href={youtubeUrl} aria-label={title}><GameArt className={styles.poster} width={1200} height={675} src={poster ?? videoThumbnail(video)} alt="" /></a> :
      <EventVideos className={styles.player} large run="launch" videos={[{
        videoId: video.youtubeId, title, kind: 'special', published: '', poster,
      }]} />}
  </>;
}

function Versions({ patches }: { patches: ReturnType<typeof homeVersions> }) {
  const [selected, setSelected] = useState<string | null>(null);
  const index = Math.max(0, patches.findIndex(patch => patch.version === selected));
  const patch = patches[index];
  /* A step reads as one (styles/core/motion.css, U3): the number types on, the title comes in
     from the side of the button pressed, and the picture is revealed from that side once the
     new one is in. The picture stays the same <img>, so the old one stays up while the new
     one loads, and only its frame is cut. Nothing moves on the first paint or under reduced
     motion. Step follows the button, not the index: the list runs newest first. */
  const [step, setStep] = useState<'next' | 'prev' | null>(null);
  const frame = useRef<HTMLSpanElement>(null);
  const pending = useRef<{ step: 'next' | 'prev'; timer: number } | null>(null);
  const reveal = useRef<number | undefined>(undefined);
  function go(to: number, direction: 'next' | 'prev') {
    setSelected(patches[to].version);
    if (reducedMotion()) return;
    setStep(direction);
    if (pending.current) window.clearTimeout(pending.current.timer);
    // A picture that never loads reveals nothing.
    pending.current = { step: direction, timer: window.setTimeout(() => { pending.current = null; }, 1500) };
  }
  function arrived() {
    const el = frame.current;
    const next = pending.current;
    if (!el || !next) return;
    window.clearTimeout(next.timer);
    pending.current = null;
    // Taken off and put back, so a second step restarts the cut.
    delete el.dataset.efReveal;
    void el.offsetWidth;
    el.dataset.efReveal = next.step;
    window.clearTimeout(reveal.current);
    reveal.current = window.setTimeout(() => { delete el.dataset.efReveal; }, 400);
  }
  useEffect(() => () => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    window.clearTimeout(reveal.current);
  }, []);
  if (!patch) return null;
  return <section className="front-panel front-home-panel">
    <div className={styles.heading}>
      <h2 className={`section-title ${styles.glyphHeading}`} aria-live="polite">
        <GameIcon kind="nav" value="versions" />
        <span>Version <span className={styles.versionNumber} key={patch.version} data-ef-type={step ? '' : undefined}>{patch.version}</span></span>
      </h2>
      <div className={styles.arrows}>
        <button type="button" className="ghost btn-icon" aria-label="Previous version" disabled={index === patches.length - 1}
          onClick={() => go(index + 1, 'prev')}>‹</button>
        <button type="button" className="ghost btn-icon" aria-label="Next version" disabled={index === 0}
          onClick={() => go(index - 1, 'next')}>›</button>
      </div>
    </div>
    {patch.update ? <NewsCard post={patch.update} /> : !patch.published && patch.video ?
      <Preview key={patch.video.youtubeId} video={patch.video} image={patch.image} /> :
      <>
        {patch.image && <ArtworkButton item={{ id: patch.version, name: patch.title, image: patch.image }} className={styles.art}>
          <span className={styles.posterFrame} ref={frame}>
            <GameArt className={styles.poster} width={1200} height={675} src={patch.image} alt="" onLoad={arrived} onError={() => { pending.current = null; }} />
          </span>
        </ArtworkButton>}
        <Link className={`front-panel-link ${styles.versionTitle}`} key={patch.version} data-ef-step={step ?? undefined}
          aria-label={`${patch.title} · Version ${patch.version} at a glance`} prefetch={false} href={siteHref(versionPath(patch.version))}>
          {patch.title}
        </Link>
      </>}
  </section>;
}

/** `page`: the edition's own address of the list the panel samples. */
function Heading({ name, page }: { name: string; page: string }) {
  return <div className={styles.heading}>
    <h2 className={`section-title ${styles.glyphHeading}`}><GameIcon kind="nav" value={page.slice(1)} />{name}</h2>
    <Link prefetch={false} className="front-panel-link" href={siteHref(page)} aria-label={`View all ${name.toLowerCase()}`}>View all</Link>
  </div>;
}

export default function Home({ patches, calendar: builtCalendar, faces, music, archive, news: builtNews }: HomeProps) {
  const posts = useLiveNews(builtNews);
  const news = posts.slice(0, 3);
  const { broadcasts } = useOfficialBroadcasts();
  const { value: calendar, asking } = useLiveCalendar(builtCalendar);
  return <>
    <PageMeta title="Arknights: Endfield" fullTitle="Arkpedia Endfield — Arknights: Endfield reference" path="/endfield"
      description="An Arknights: Endfield reference: operators, weapons, the event calendar, news, maps, story art and music." />
    <main id="main" className={`front-page-layout ${styles.home}`}>
      <h1 className="visually-hidden">Arknights: Endfield</h1>
      <div className="front-hero-row">
        <Versions patches={homeVersions(patches, broadcasts, posts)} />
        <section className={`front-panel front-home-panel ${styles.news}`}>
          <Heading name="News" page="/news" />
          {news.length ? news.map(post => <NewsCard key={post.id} post={post} compact />) : <NewsSource />}
        </section>
      </div>
      <Banners calendar={calendar} asking={asking} faces={faces} />
      <SponsoredSlot placement="home" className={`front-panel front-home-panel ${styles.sponsor}`} />
      <section className="front-panel front-home-panel">
        <Heading name="Archive" page="/archive" />
        <div className={styles.archiveGrid}>
          {archive.map(({ href, item, name, section }) => <div key={href} className="card roster-card">
            <ArtworkButton item={item} section={section} className={styles.art}>
              <GameArt src={item.image} width={180} height={124} alt="" />
            </ArtworkButton>
            <Link prefetch={false} href={siteHref(href)} className="front-panel-link">{section === 'maps' && <GameIcon kind="nav" value="maps" />}{name}</Link>
          </div>)}
        </div>
      </section>
      <section className="front-panel front-home-panel">
        <Heading name="Music" page="/music" />
        <div className={styles.tiles}>
          {music.map(({ href, image, name }) => <CatalogueLink key={href} className="card roster-card" href={siteHref(href)}>
            <div className="avatar"><GameArt src={image} width={160} height={160} alt="" /></div>
            <span className={`entity-title entity-title-xs entity-title-name ${styles.name}`}>{name}</span>
          </CatalogueLink>)}
        </div>
      </section>
      <aside className={styles.tools} aria-label="More tools">
        <Link className="ghost" prefetch={false} href={siteHref('/polls/tier-list')}>Tier list maker</Link>
        <Link className="ghost" prefetch={false} href={siteHref('/polls/chart-maker')}>Chart maker</Link>
      </aside>
    </main>
  </>;
}
