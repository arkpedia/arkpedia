import Link from 'next/link';
import type { ReactNode } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useReaderClock } from '@/lib/time/readerClock';
import Picture from '../components/CalendarPicture';
import GameArt, { shareArt } from '../components/GameArt';
import GameIcon from '../components/GameIcon';
import { useServer } from '../components/Server';
import type { Artwork } from '../lib/archive';
import ArtworkButton from '../components/ArtworkButton';
import { dateLabel, dayLabel, endOf, startOf, statusOf, type Version } from '../lib/calendar';
import NewsCard, { NewsSource } from '../components/NewsCard';
import { useLiveCalendar } from '../lib/live';
import type { VersionProps } from '../lib/pageData';
import { serverZone, type Server } from '../lib/server';
import { siteHref } from '../lib/siteHref';
import { activities, versionPath, type VersionVideo } from '../lib/versions';
import styles from '../components/Version.module.css';

const TEXT = {
  heading: (id: string) => `Version ${id} // At a glance`,
  description: (title: string) => `Explore ${title} in Arknights: Endfield, including the update’s operators, weapons, world and events.`,
  home: 'Endfield', versions: 'Browse versions', previous: 'Previous version', next: 'Next version',
  upcoming: 'Upcoming', live: 'Live now', past: 'Past version', about: 'about ',
  calendar: 'Event calendar', notes: 'Official notice', art: 'View version artwork',
  operators: 'New operators', weapons: 'New weapons', areas: 'New areas', bosses: 'New bosses',
  story: 'Story', highlights: 'More highlights', events: 'Events & activities',
  more: (title: string) => `More ${title.replace(/^New /, '').toLowerCase()}`,
  permanent: 'Permanent',
  program: 'Preview program', trailer: 'Trailer', video: (id: string, kind: string) => `Version ${id} ${kind}`,
};

const calendarLink = (version: string) => siteHref(`/calendar?version=${encodeURIComponent(version)}`);

function Heading({ title, icon, children }: { title: string; icon: string; children?: ReactNode }) {
  return <div className={styles.heading}>
    <h2 className="section-title"><GameIcon kind="nav" value={icon} />{title}</h2>{children}
  </div>;
}

/** Keep the launch roster and armory available without pushing the world and story off screen. */
function Collection({ title, icon, layout, limit, children }: {
  title: string; icon: string; layout: string; limit: number; children: ReactNode[];
}) {
  if (!children.length) return null;
  return <section>
    <Heading title={title} icon={icon} />
    <div className={layout}>{children.slice(0, limit)}</div>
    {children.length > limit && <details className={styles.more}>
      <summary>{TEXT.more(title)}</summary>
      <div className={layout}>{children.slice(limit)}</div>
    </details>}
  </section>;
}

function Roster({ operators, weapons }: Pick<VersionProps, 'operators' | 'weapons'>) {
  return <div className={styles.roster}>
    <Collection title={TEXT.operators} icon="operators" layout={styles.people} limit={2}>
      {operators.map(op => <Link key={op.id} className={styles.operator} prefetch={false} href={siteHref(op.href)}>
        <span className={styles.portrait}><GameArt src={op.image} width={150} height={210} alt="" /></span>
        <span className={styles.identity}>
          <span className={styles.name}><strong className="entity-title entity-title-sm">{op.name}</strong><Rarity n={rarityLevel(op.rarity)} /></span>
          <span className={styles.meta}><span><GameIcon kind="element" value={op.element} />{op.element}</span><span><GameIcon kind="profession" value={op.profession} />{op.profession}</span></span>
        </span>
      </Link>)}
    </Collection>
    <Collection title={TEXT.weapons} icon="weapons" layout={styles.weapons} limit={6}>
      {weapons.map(weapon => <Link key={weapon.id} className={styles.weapon} prefetch={false} href={siteHref(`/weapons?item=${encodeURIComponent(weapon.id)}`)}>
        <GameArt src={weapon.image} width={100} height={100} alt="" />
        <strong className="entity-title entity-title-xs">{weapon.name}</strong>
        <span className={styles.meta}><Rarity n={rarityLevel(weapon.rarity)} />{weapon.type}</span>
      </Link>)}
    </Collection>
  </div>;
}

function Landscapes({ items, section }: { items: Artwork[]; section: 'maps' | 'bosses' }) {
  return <Collection title={section === 'maps' ? TEXT.areas : TEXT.bosses} icon={section === 'maps' ? 'maps' : 'archive'}
    layout={section === 'maps' ? styles.landscapes : `${styles.landscapes} ${styles.bosses}`} limit={2}>
    {items.map(item => <ArtworkButton key={item.id} item={item} section={section} label={item.inGameName || item.name}>
      <GameArt src={item.image} width={560} height={315} alt="" />
      <strong className="entity-title entity-title-sm">{item.inGameName || item.name}</strong>
    </ArtworkButton>)}
  </Collection>;
}

function Events({ schedule, server, now, operators, weapons }: Pick<VersionProps, 'operators' | 'weapons'> &
  { schedule: Version; server: Server; now: number }) {
  const board = {
    faces: Object.fromEntries(operators.map(op => [op.id, op])),
    weapons: Object.fromEntries(weapons.map(weapon => [weapon.id, weapon])),
  };
  const events = activities(schedule, server, now);
  if (!events.length) return null;
  return <section>
    <Heading title={TEXT.events} icon="versions">
      <Link href={calendarLink(schedule.version)} className="front-panel-link" prefetch={false}>{TEXT.calendar}</Link>
    </Heading>
    {events.slice(0, 8).map(entry => {
      const status = now && now < Date.parse(schedule.end) && statusOf(entry, server, now);
      const end = endOf(entry, server);
      return <Link key={entry.id} prefetch={false} className={styles.event} href={`${calendarLink(schedule.version)}&item=${encodeURIComponent(entry.id)}`}>
        <span className={styles.thumb}><GameIcon kind="nav" value="versions" /><Picture entry={entry} board={board} /></span>
        <span>
          <strong className="entity-title entity-title-xs">{entry.name}{entry.part && ` · ${entry.part}`}</strong>
          <span className={styles.date}>
            {status === 'upcoming' ? <b>{TEXT.upcoming}</b> : status === 'live' && end !== null ? <b>{TEXT.live}</b> : null}
            {dayLabel(startOf(entry, server), server)}
            {end ? ` – ${entry.endExpected ? TEXT.about : ''}${dayLabel(end, server)}` : entry.permanent ? ` · ${TEXT.permanent}` : ''}
          </span>
        </span>
      </Link>;
    })}
  </section>;
}

const videoName = (video: VersionVideo) => TEXT.video(video.version, video.kind === 'trailer' ? TEXT.trailer : TEXT.program);
const watchUrl = (video: VersionVideo) => `https://www.youtube.com/watch?v=${video.youtubeId}`;

export default function Overview({ patch, video, update, hasArtwork, previous, next, areas, bosses, operators, weapons, stories, highlights, calendar, ...details }: VersionProps) {
  const server = useServer();
  const now = useReaderClock(0, { tickMs: 60_000, onFocus: true });
  const { value } = useLiveCalendar(calendar);
  const schedule = value?.versions.find(v => v.version === patch.version) ?? calendar?.versions[0];
  const start = schedule?.start ?? details.start;
  const end = schedule?.end ?? details.end;
  const notice = details.notice ?? schedule?.notice;
  const state = !now || !start ? null : now < Date.parse(start) ? TEXT.upcoming
    : end && now < Date.parse(end) ? TEXT.live : end && !schedule?.endExpected ? TEXT.past : null;
  const roster = operators.length || weapons.length;
  const hasWorld = areas.length || bosses.length || stories.length || highlights.length;
  return <>
    <PageMeta title={`Version ${patch.version} · ${patch.title}`} path={`/endfield${versionPath(patch.version)}`} image={update?.cover || shareArt(patch.image)}
      description={update?.title ?? TEXT.description(patch.title)} />
    <PageHeader slim compact inlineTrail className={styles.header} back={{ href: siteHref('/'), label: TEXT.home }} eyebrow={TEXT.heading(patch.version)} title={patch.title}
      actions={<nav className={styles.nav} aria-label={TEXT.versions}>
        {previous && <Link className="ghost" prefetch={false} aria-label={`${TEXT.previous} ${previous}`} href={siteHref(versionPath(previous))}>‹ {previous}</Link>}
        {next && <Link className="ghost" prefetch={false} aria-label={`${TEXT.next} ${next}`} href={siteHref(versionPath(next))}>{next} ›</Link>}
      </nav>} />
    <main key={patch.version} id="main" className={styles.page}>
      <div className={styles.spread}>
        <div className={styles.cover}>
          {update ? <NewsCard post={update} /> : hasArtwork ?
            <ArtworkButton item={patch} label={TEXT.art} section="patches">
              <GameArt width={1200} height={675} src={patch.image} alt="" />
            </ArtworkButton> : !notice && <NewsSource />}
          <div className={styles.byline}>
            {video && <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={watchUrl(video)}>
              {videoName(video)} <ExternalLinkIcon />
            </a>}
            {start && <div className={styles.dates}>
              {state && <b>{state}</b>}
              <span>{dateLabel(Date.parse(start), server)}{end && ` – ${schedule?.endExpected ? TEXT.about : ''}${dateLabel(Date.parse(end), server)}`}</span>
              <span>{serverZone(server)}</span>
            </div>}
            {notice && <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={notice}>{TEXT.notes} <ExternalLinkIcon /></a>}
            {schedule && !schedule.entries.some(x => x.group === 'event' || x.group === 'gameplay') &&
              <Link href={calendarLink(patch.version)} prefetch={false} className="front-panel-link">{TEXT.calendar}</Link>}
          </div>
        </div>
        {!!roster && <Roster operators={operators} weapons={weapons} />}
      </div>
      {(!!hasWorld || schedule) && <div className={styles.spread}>
        {!!hasWorld && <div className={styles.world}>
          {(areas.length > 0 || bosses.length > 0) && <div className={styles.places}>
            <Landscapes items={areas} section="maps" />
            <Landscapes items={bosses} section="bosses" />
          </div>}
          {!!stories.length && <section>
            <Heading title={TEXT.story} icon="news" />
            {stories.map(({ title, description, art }) => <article className={styles.story} key={title}>
              {art && <ArtworkButton item={art}>
                <GameArt width={360} height={202} src={art.image} alt="" />
              </ArtworkButton>}
              <div><h3 className="entity-title entity-title-sm">{title}</h3>{description && <p>{description}</p>}</div>
            </article>)}
          </section>}
          {!!highlights.length && <section>
            <Heading title={TEXT.highlights} icon="archive" />
            {highlights.map(({ title, description }) => <article className={styles.story} key={title}>
              <div><h3 className="entity-title entity-title-sm">{title}</h3><p>{description}</p></div>
            </article>)}
          </section>}
        </div>}
        {schedule && <Events schedule={schedule} operators={operators} weapons={weapons} server={server} now={now} />}
      </div>}
    </main>
  </>;
}
