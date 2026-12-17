import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import GameArt from './GameArt';
import { useReaderClock } from '@/lib/time/readerClock';
import { artAt, bannerFaces, countdown, endText, nextBanner, openBanners, startOf, timeLabel, type Calendar, type Entry, type Face } from '../lib/calendar';
import { siteHref } from '../lib/siteHref';
import GameIcon from './GameIcon';
import OperatorTiles from './OperatorTiles';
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
/** Places kept before the reader's clock is known, by how many earlier operators each has: a Chartered banner and a RE-Factor one. */
const usual = [2, 0];

/** The banner's official picture. It names the operator and the banner itself, so it has no alt;
 *  `name` stands in for a picture that is missing or does not load. */
export function Cover({ src, width, name, className }: { src?: string; width: number; name?: string; className?: string }) {
  const [failed, setFailed] = useState('');
  return <span className={`${styles.cover}${className ? ` ${className}` : ''}`} aria-hidden="true">
    {src && failed !== src ? <GameArt src={artAt(src, width)} width={640} height={360} alt="" data-ef-zoom=""
      ref={image => { if (image?.complete && !image.naturalWidth) setFailed(src); }} onError={() => setFailed(src)} />
      : <span className={styles.noArt}><GameIcon kind="nav" value="operators" />{name && <span className="entity-title entity-title-sm entity-title-name">{name}</span>}</span>}
  </span>;
}

/** How many tall cards stand beside the art: the stylesheet shares out the width by them. */
const shares = (raised: number, earlier: number) => ({ '--raised': raised, '--earlier': earlier }) as CSSProperties;

/** Whose rate is up, large; then the `earlier` ones still in the banner, small. `standing` gives them
 *  their own height, where no banner art beside them sets it (the calendar's details). */
export function BannerOperators({ raised = [], earlier = [], faces, standing }: { raised?: Entry['operators']; earlier?: Entry['operators']; faces: Record<string, Face>; standing?: boolean }) {
  if (!raised.length && !earlier.length) return null;
  return <div className={`${styles.operators}${standing ? ` ${styles.standing}` : ''}`} style={shares(raised.length, earlier.length)}>
    {!!raised.length && <OperatorTiles operators={raised} faces={faces} label={TEXT.rateUp} />}
    {!!earlier.length && <div className={styles.also}><span className="hint">{TEXT.earlier}</span><OperatorTiles operators={earlier} faces={faces} label={TEXT.earlierLabel} /></div>}
  </div>;
}

function Banner({ entry, faces, now }: { entry: Entry; faces: Record<string, Face>; now: number }) {
  const server = useServer();
  const { raised, earlier } = bannerFaces(entry);
  return <li className={styles.banner} style={shares(raised.length, earlier.length)}>
    <Link prefetch={false} className={styles.poster} href={siteHref(`/calendar?item=${encodeURIComponent(entry.id)}`)} aria-label={TEXT.details(entry.name)}>
      <Cover src={entry.cover} width={960} name={entry.name} />
    </Link>
    {/* The art shows it. */}
    <h3 className="visually-hidden">{entry.name}</h3>
    <BannerOperators raised={raised} earlier={earlier} faces={faces} />
    <p className={styles.when}><span className="label-tag">{entry.kind}</span><strong>{countdown(entry, server, now)}</strong><span>{endText(entry, server)}</span></p>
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
      <Link prefetch={false} className="front-panel-link" href={siteHref('/calendar')} aria-label={TEXT.allLabel}>{TEXT.all}</Link>
    </div>
    {open.length ? <ul className={styles.banners} data-count={open.length}>
      {open.map(entry => <Banner key={entry.id} entry={entry} faces={faces} now={now} />)}
    </ul> : !now || (!calendar && asking) ? <ul className={styles.banners} data-count={usual.length} aria-hidden="true">
      {usual.map((earlier, i) => <li key={i} className={styles.banner} style={shares(1, earlier)}>
        <span className={styles.poster}><span className={styles.cover} /></span><span className={styles.operators} /><span className={`${styles.when} ${styles.waiting}`} />
      </li>)}
    </ul> : <p className={`sub ${styles.none}`}>{calendar ? TEXT.none : TEXT.unknown}{next && ` ${TEXT.next(next.name, timeLabel(startOf(next, server), server))}`}</p>}
  </section>;
}
