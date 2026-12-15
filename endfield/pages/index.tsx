import type { InferGetStaticPropsType } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import styles from '../components/Home.module.css';
import { featuredAlbums } from '../lib/search';
import data from '@/data/endfield-tier-list.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import NewsCard, { NewsSource } from '../components/NewsCard';
import GameIcon from '../components/GameIcon';
import { readNews } from '../lib/reference';
import { readOperators } from '../lib/catalogue';
import { operatorPath } from '../lib/operators';
import { archiveSections as sections } from '../lib/archive';

export function getStaticProps() {
  const news = readNews();
  const operators = readOperators().map(({ id, name, image, rarity, details }) => ({ id,
    href: operatorPath(name), name, image, rarity, profession: details.profession, type: 'Operator',
  }));
  const spotlight = ['chr_0040_sweetpie', 'chr_0016_laevat', 'chr_0004_pelica', 'chr_0005_chen', 'chr_0013_aglina', 'chr_0006_wolfgd'];
  return { props: {
    news: news.slice(0, 3),
    featured: spotlight.flatMap(id => operators.filter(op => op.id === id)),
    patches: [...data.patches].reverse(), version: data.dataVersion,
    music: featuredAlbums().slice(0, 3),
    archive: (['stories', 'maps', 'bosses', 'gamemodes'] as const).map(section => ({
      section, name: section === 'maps' ? 'Interactive map' : sections[section], image: encodeAssetPath(data[section][0].image), href: `/archive?section=${section}`,
    })),
  } };
}

type HomeProps = InferGetStaticPropsType<typeof getStaticProps>;

function Versions({ patches, version }: Pick<HomeProps, 'patches' | 'version'>) {
  const [index, setIndex] = useState(() => Math.max(0, patches.findIndex(patch => patch.version === version)));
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
    setIndex(to);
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
  return <section className="front-panel front-home-panel">
    <div className={styles.heading}>
      <h2 className={`section-title ${styles.glyphHeading}`} aria-live="polite">
        <GameIcon kind="nav" value="versions" />
        <span>Version <span className={styles.versionNumber} key={patch.id} data-ef-type={step ? '' : undefined}>{patch.version}</span></span>
      </h2>
      <div className={styles.arrows}>
        <button type="button" className="ghost btn-icon" aria-label="Previous version" disabled={index === patches.length - 1}
          onClick={() => go(index + 1, 'prev')}>‹</button>
        <button type="button" className="ghost btn-icon" aria-label="Next version" disabled={index === 0}
          onClick={() => go(index - 1, 'next')}>›</button>
      </div>
    </div>
    <Link className="front-events-main" prefetch={false} href={`/archive?section=patches&item=${encodeURIComponent(patch.id)}`}>
      <span className={styles.posterFrame} ref={frame}>
        <ContentImg className={styles.poster} alreadyPinned width={1200} height={675} src={patch.image} alt="" onLoad={arrived} onError={() => { pending.current = null; }} />
      </span>
      <span className={`entity-title entity-title-sm entity-title-name ${styles.versionTitle}`} key={patch.id} data-ef-step={step ?? undefined}>{patch.title}</span>
    </Link>
  </section>;
}

function Heading({ name, href }: { name: string; href: string }) {
  return <div className={styles.heading}>
    <h2 className={`section-title ${styles.glyphHeading}`}><GameIcon kind="nav" value={href.slice(1)} />{name}</h2>
    <Link prefetch={false} className="front-community-more" href={href} aria-label={`View all ${name.toLowerCase()}`}>View all</Link>
  </div>;
}

export default function Home({ patches, version, featured, music, archive, news }: HomeProps) {
  return <>
    <Head><title>Arknights: Endfield | Arkpedia</title></Head>
    <main id="main" className={`front-page-layout ${styles.home}`}>
      <h1 className="visually-hidden">Arknights: Endfield</h1>
      <div className="front-hero-row">
        <Versions patches={patches} version={version} />
        <section className={`front-panel front-home-panel ${styles.news}`}>
          <Heading name="News" href="/news" />
          {news.length ? news.map(post => <NewsCard key={post.id} post={post} compact />) : <NewsSource />}
        </section>
      </div>
      <section className={`front-panel front-home-panel ${styles.operators}`}>
        <Heading name="Featured operators" href="/operators" />
        <div className={styles.tiles}>
          {featured.map(op => <CatalogueLink key={op.href} href={op.href} className="card roster-card">
            <div className={`avatar tier-${op.rarity}`}>
              <ContentImg alreadyPinned src={op.image} alt="" width={160} height={160} />
            </div>
            <span className={styles.name}>
              <span className="entity-title entity-title-xs entity-title-name">{op.name}</span>
              <span className="hint"><Rarity n={rarityLevel(op.rarity)} /> {op.profession}</span>
            </span>
          </CatalogueLink>)}
        </div>
      </section>
      <section className="front-panel front-home-panel">
        <Heading name="Archive" href="/archive" />
        <div className={styles.archiveGrid}>
          {archive.map(({ href, image, name, section }) => <CatalogueLink key={href} className="card roster-card" href={href}>
            <ContentImg alreadyPinned src={image} width={180} height={124} alt="" />
            <span className="entity-title entity-title-xs entity-title-name">{section === 'maps' && <GameIcon kind="nav" value="maps" />}{name}</span>
          </CatalogueLink>)}
        </div>
      </section>
      <section className="front-panel front-home-panel">
        <Heading name="Music" href="/music" />
        <div className={styles.tiles}>
          {music.map(({ href, image, name }) => <CatalogueLink key={href} className="card roster-card" href={href}>
            <div className="avatar"><ContentImg alreadyPinned src={image} width={160} height={160} alt="" /></div>
            <span className={`entity-title entity-title-xs entity-title-name ${styles.name}`}>{name}</span>
          </CatalogueLink>)}
        </div>
      </section>
      <aside className={styles.tools} aria-label="More tools">
        <a className="ghost" href="https://www.arkpedia.net/polls/tier-list">Tier list maker <ExternalLinkIcon /></a>
        <a className="ghost" href="https://www.arkpedia.net/polls/chart-maker">Chart maker <ExternalLinkIcon /></a>
        <span className="hint">Choose Endfield in either tool on Arkpedia.</span>
      </aside>
    </main>
  </>;
}
