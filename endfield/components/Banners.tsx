import Link from 'next/link';
import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useReaderClock } from '@/lib/time/readerClock';
import { artAt, bannerFaces, countdown, endText, nextBanner, openBanners, startOf, timeLabel, type Calendar, type Entry, type Face } from '../lib/calendar';
import GameIcon from './GameIcon';
import { useServer } from './Server';
import home from './Home.module.css';
import styles from './Banners.module.css';

const TEXT = {
  title: 'Headhunting',
  all: 'Calendar',
  allLabel: 'View the event calendar',
  details: (name: string) => `${name}: dates and details`,
  rateUp: 'Rate-up operators',
  earlier: 'Also available',
  earlierLabel: 'Earlier rate-up operators still available',
  none: 'No headhunting banner is open right now.',
  unknown: 'The current banners could not be loaded.',
  next: (name: string, when: string) => `Next: ${name}, from ${when} server time.`,
};
/** Places kept before the reader's clock is known: a Chartered banner and a RE-Factor one. */
const usual = 2;

/** A banner's operators, a portrait and name each, linked to the operator's page: those with their
 *  rate up large, the `earlier` ones still in it small. */
export function Faces({ operators, faces, earlier = false }: { operators: Entry['operators']; faces: Record<string, Face>; earlier?: boolean }) {
  if (!operators?.length) return null;
  return <ul className={earlier ? styles.earlier : styles.faces} data-count={operators.length} aria-label={earlier ? TEXT.earlierLabel : TEXT.rateUp}>
    {operators.map(({ id, name }) => {
      const face = id === undefined ? undefined : faces[id];
      // An operator newer than this site's own records: the name is all there is yet.
      if (!face) return <li key={name}><span className={styles.face}><span className={styles.faceName}>{name}</span></span></li>;
      return <li key={name}><CatalogueLink href={face.href} className={styles.face}>
        <span className={`avatar tier-${face.rarity} ${styles.portrait}`}><ContentImg alreadyPinned src={face.image} alt="" width={earlier ? 36 : 72} height={earlier ? 36 : 72} /></span>
        <span className={styles.faceText}>
          <span className={styles.faceName}>{name}</span>
          {!earlier && <span className="hint"><Rarity n={rarityLevel(face.rarity)} /> {face.profession}</span>}
        </span>
      </CatalogueLink></li>;
    })}
  </ul>;
}

/** The banner's official picture. It names the operator and the banner itself, so it has no alt;
 *  `name` stands in for a picture that is missing or does not load. */
export function Cover({ src, width, name, className }: { src?: string; width: number; name?: string; className?: string }) {
  const [failed, setFailed] = useState('');
  return <span className={`${styles.cover}${className ? ` ${className}` : ''}`} aria-hidden="true">
    {src && failed !== src ? <ContentImg alreadyPinned src={artAt(src, width)} width={640} height={360} alt="" data-ef-zoom=""
      ref={image => { if (image?.complete && !image.naturalWidth) setFailed(src); }} onError={() => setFailed(src)} />
      : <span className={styles.noArt}><GameIcon kind="nav" value="operators" />{name && <span className="entity-title entity-title-sm entity-title-name">{name}</span>}</span>}
  </span>;
}

function Banner({ entry, faces, now }: { entry: Entry; faces: Record<string, Face>; now: number }) {
  const server = useServer();
  const { raised, earlier } = bannerFaces(entry);
  return <li className={styles.banner}>
    <Link prefetch={false} className={styles.poster} href={`/calendar?item=${encodeURIComponent(entry.id)}`} aria-label={TEXT.details(entry.name)}>
      <Cover src={entry.cover} width={960} name={entry.name} />
    </Link>
    <div className={styles.text}>
      <span className="label-tag">{entry.kind}</span>
      {/* The art shows it. */}
      <h3 className="visually-hidden">{entry.name}</h3>
      <Faces operators={raised} faces={faces} />
      {!!earlier.length && <div className={styles.also}><span className="hint">{TEXT.earlier}</span><Faces operators={earlier} faces={faces} earlier /></div>}
      <p className={styles.when}><strong>{countdown(entry, server, now)}</strong><span>{endText(entry, server)}</span></p>
    </div>
  </li>;
}

/** The banners open now, with whose rate is up (the home page). */
export default function Banners({ calendar, asking, faces }: { calendar: Calendar | null; asking: boolean; faces: Record<string, Face> }) {
  const server = useServer();
  // 0 on the export and the first render: which banner is open is the reader's clock to say.
  const now = useReaderClock(0, { tickMs: 60_000, onFocus: true });
  const open = calendar && now ? openBanners(calendar, server, now) : [];
  const next = calendar && now ? nextBanner(calendar, server, now) : undefined;
  return <section className={`front-panel front-home-panel ${styles.panel}`}>
    <div className={home.heading}>
      <h2 className={`section-title ${home.glyphHeading}`}><GameIcon kind="nav" value="operators" />{TEXT.title}</h2>
      <Link prefetch={false} className="front-panel-link" href="/calendar" aria-label={TEXT.allLabel}>{TEXT.all}</Link>
    </div>
    {open.length ? <ul className={styles.banners} data-count={open.length}>
      {open.map(entry => <Banner key={entry.id} entry={entry} faces={faces} now={now} />)}
    </ul> : !now || (!calendar && asking) ? <ul className={styles.banners} data-count={usual} aria-hidden="true">
      {Array.from({ length: usual }, (_, i) => <li key={i} className={styles.banner}><span className={styles.cover} /><span className={`${styles.text} ${styles.waiting}`} /></li>)}
    </ul> : <p className={`sub ${styles.none}`}>{calendar ? TEXT.none : TEXT.unknown}{next && ` ${TEXT.next(next.name, timeLabel(startOf(next, server), server))}`}</p>}
  </section>;
}
