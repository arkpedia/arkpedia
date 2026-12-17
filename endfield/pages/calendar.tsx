import Head from 'next/head';
import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useReaderClock } from '@/lib/time/readerClock';
import { DAY_MS } from '@/lib/time/servers.mjs';
import { BannerOperators, Cover } from '../components/Banners';
import { NewsSource } from '../components/NewsCard';
import { choose, serverOptions, useServer } from '../components/Server';
import { artAt, countdown, currentVersion, dayLabel, duringVersion, endOf, endText, groupNames, startOf, statusOf, timeLabel, timeline, type Calendar as CalendarData, type Entry, type Face, type Version } from '../lib/calendar';
import { readFaces } from '../lib/catalogue';
import { useLiveCalendar } from '../lib/live';
import { readEvents, readReference } from '../lib/reference';
import { type Server } from '../lib/server';
import styles from '../components/Calendar.module.css';

const TEXT = {
  title: 'Event calendar',
  eyebrow: 'Endfield // Version schedule',
  version: (version: string) => `Version ${version}`,
  board: (version: string) => `Version ${version} timeline`,
  pick: 'Version',
  server: 'Game server',
  now: 'Now',
  open: 'Open now',
  soon: 'Coming up',
  noSoon: 'Nothing else is announced for this version yet.',
  noOpen: 'Nothing is open right now.',
  loading: 'Loading the calendar',
  missing: 'The calendar could not be loaded. The official notices have every date.',
  source: 'Dates come from the official version notes. “About” marks an end the notes only give as the end of the version.',
  starts: 'Starts',
  ends: 'Ends',
  more: 'More opens',
  yours: 'your time',
  operators: (count: number) => count === 1 ? 'Rate-up operator' : 'Rate-up operators',
  weapons: 'Weapons',
  notice: 'Official notice',
};

interface WeaponArt { name: string; image: string }
interface Props { calendar: CalendarData | null; faces: Record<string, Face>; weapons: Record<string, WeaponArt> }
export function getStaticProps(): { props: Props } {
  return { props: { calendar: readEvents(), faces: readFaces(),
    weapons: Object.fromEntries((readReference()?.weapons ?? []).map(({ id, name, image }) => [id, { name, image: encodeAssetPath(image) }])) } };
}

const localTime = (ms: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);

function When({ ms, server }: { ms: number; server: Server }) {
  return <time dateTime={new Date(ms).toISOString()}>{timeLabel(ms, server)} server time<span className="hint">{localTime(ms)} {TEXT.yours}</span></time>;
}

function Details({ entry, faces, weapons, server, now, close }: { entry: Entry; faces: Props['faces']; weapons: Props['weapons']; server: Server; now: number; close: () => void }) {
  const end = endOf(entry, server);
  return <ImportDialog title={entry.name} onClose={close}>
    <div className={styles.details}>
      {entry.cover && <Cover src={entry.cover} width={1200} />}
      <p className={styles.kind}><span className="label-tag">{entry.kind}{entry.part && ` · ${entry.part}`}</span><strong>{countdown(entry, server, now)}</strong></p>
      <dl>
        <dt>{TEXT.starts}</dt><dd><When ms={startOf(entry, server)} server={server} /></dd>
        {entry.updates?.map((update, i) => <div key={i}><dt>{TEXT.more}</dt><dd><When ms={Date.parse(update[server])} server={server} /></dd></div>)}
        <dt>{TEXT.ends}</dt><dd>{end === null || entry.endExpected ? endText(entry, server) : <When ms={end} server={server} />}</dd>
      </dl>
      {!!entry.operators?.length && <><h3>{TEXT.operators(entry.operators.length)}</h3><BannerOperators raised={entry.operators} earlier={entry.earlier} faces={faces} standing /></>}
      {!!entry.weapons?.length && <><h3>{TEXT.weapons}</h3><ul className={styles.weapons}>{entry.weapons.map(({ id, name }) =>
        <li key={name}>{id && weapons[id] && <ContentImg alreadyPinned src={weapons[id].image} alt="" width={40} height={40} />}{name}</li>)}</ul></>}
      {entry.notice && <a className="ghost" href={entry.notice} target="_blank" rel="noopener noreferrer">{TEXT.notice} <ExternalLinkIcon /></a>}
    </div>
  </ImportDialog>;
}

/** One version, a column a day: the official calendar's picture of it, drawn from the notes. */
function Board({ calendar, version, server, now, open }: { calendar: CalendarData; version: Version; server: Server; now: number; open: (entry: Entry) => void }) {
  const { days, first, rows } = useMemo(() => timeline(calendar, version, server), [calendar, version, server]);
  const scroller = useRef<HTMLDivElement>(null);
  const today = now ? (now - first) / DAY_MS : -1;
  const running = today >= 0 && today <= days;
  // Where the board is wider than the screen it opens on today, once per version.
  const placed = useRef('');
  useEffect(() => {
    const box = scroller.current;
    if (!box || !now || placed.current === version.version) return;
    placed.current = version.version;
    const { width } = box.firstElementChild!.getBoundingClientRect();
    box.scrollLeft = running ? today / days * width - box.clientWidth * 0.35 : 0;
  }, [now, version.version, running, today, days]);
  const at = (day: number) => `${day / days * 100}%`;
  /* The Now line runs over every bar. One that opened in the last days has its name right there,
     so its words start after the line, where the bar has room for them. */
  const past = (from: number, to: number) => running && today > from && today - from < 4 && to - today >= 5
    ? { marginInlineStart: `${(today - from) / (to - from) * 100}%` } : undefined;
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => i * 7);
  return <div ref={scroller} className={styles.scroller} role="region" aria-label={TEXT.board(version.version)} tabIndex={0}>
    <div className={styles.board} style={{ '--days': days } as CSSProperties}>
      <div className={styles.axis} aria-hidden="true">
        {weeks.filter(day => !running || today < day - 1 || today > day + 3.5).map(day => <span key={day} style={{ left: at(day) }}>{dayLabel(first + day * DAY_MS, server)}</span>)}
      </div>
      <div className={styles.lines} aria-hidden="true">
        {weeks.map(day => <i key={day} style={{ left: at(day) }} />)}
        {running && <b style={{ left: at(today) }}><span>{TEXT.now}</span></b>}
      </div>
      {rows.map(({ group, lanes, bars }) => <section key={group} className={styles.row} data-group={group}>
        <h3><span>{groupNames[group]}</span></h3>
        <ul style={{ '--lanes': lanes } as CSSProperties}>
          {bars.map(({ entry, from, to, lane, cutStart, open: runsOn }) => <li key={entry.id} style={{ left: at(from), width: at(to - from), '--lane': lane } as CSSProperties}>
            <button type="button" className={`btn-bare ${styles.bar}`} data-status={now ? statusOf(entry, server, now) : undefined}
              data-cut={cutStart || undefined} data-open={runsOn || undefined} data-art={entry.cover ? '' : undefined}
              title={`${entry.name} · ${dayLabel(startOf(entry, server), server)} to ${endText(entry, server)}`} onClick={() => open(entry)}>
              {entry.cover && <ContentImg alreadyPinned src={artAt(entry.cover, 640)} alt="" width={640} height={360} />}
              <span className={styles.barText} style={past(from, to)}><strong>{entry.name}</strong><small>{entry.kind}{entry.part && ` · ${entry.part}`}</small></span>
            </button>
          </li>)}
        </ul>
      </section>)}
    </div>
  </div>;
}

function List({ title, entries, empty, server, now, open }: { title: string; entries: Entry[]; empty: string; server: Server; now: number; open: (entry: Entry) => void }) {
  return <section className={styles.list}>
    <h2 className="section-title">{title}</h2>
    {entries.length ? <ul>{entries.map(entry => <li key={entry.id}>
      <button type="button" className="btn-bare" data-ef-rule="" onClick={() => open(entry)}>
        <span><strong data-ef-rule-ink="">{entry.name}</strong><small>{entry.kind}{entry.part && ` · ${entry.part}`}</small></span>
        <span className={styles.left}>{countdown(entry, server, now)}</span>
      </button>
    </li>)}</ul> : <p className="sub">{empty}</p>}
  </section>;
}

const defaults = { version: '', item: '' };
export default function Calendar({ calendar: built, faces, weapons }: Props) {
  const { value: calendar, asking } = useLiveCalendar(built);
  const server = useServer();
  const now = useReaderClock(0, { tickMs: 60_000, onFocus: true });
  const [query, update] = useQueryRecord(defaults);
  const current = calendar && (now ? currentVersion(calendar, now) : calendar.versions[0]);
  const item = calendar && query.item ? calendar.versions.flatMap(version => version.entries).find(entry => entry.id === query.item) : undefined;
  const version = calendar?.versions.find(({ version }) => version === query.version) ?? current;
  const open = (entry: Entry) => update({ item: entry.id });
  const during = calendar && current && now ? duringVersion(calendar, current, server) : [];
  const listed = (status: 'live' | 'upcoming') => during.filter(entry => statusOf(entry, server, now) === status);
  return <>
    <Head><title>Event calendar | Endfield | Arkpedia</title></Head>
    <PageHeader slim title={TEXT.title} eyebrow={TEXT.eyebrow} actions={calendar && version ? <div className={styles.tools}>
      <StyledSelect label={TEXT.pick} value={version.version} onChange={value => update({ version: value === current?.version ? '' : value })}
        options={calendar.versions.map(({ version, title }) => ({ value: version, label: `${version} · ${title}` }))} />
      <SegmentedControl label={TEXT.server} options={serverOptions} value={server} onChange={choose} />
    </div> : undefined} />
    <main id="main" className={styles.main}>
      {!calendar || !version ? asking ? <div className={styles.waiting} role="status"><span className="visually-hidden">{TEXT.loading}</span></div> : <div className="waiting-box"><p>{TEXT.missing}</p><NewsSource /></div> : <>
        <section className={styles.head} aria-live="polite">
          <h2 className="section-title">{TEXT.version(version.version)}</h2>
          <p className="sub">{version.title} · {dayLabel(Date.parse(version.start), server)} to {version.endExpected ? 'about ' : ''}{dayLabel(Date.parse(version.end), server)}</p>
        </section>
        <Board calendar={calendar} version={version} server={server} now={now} open={open} />
        {version === current && <div className={styles.lists}>
          <List title={TEXT.open} empty={now ? TEXT.noOpen : ''} server={server} now={now} open={open}
            entries={listed('live').sort((a, b) => (endOf(a, server) ?? Infinity) - (endOf(b, server) ?? Infinity) || 0)} />
          <List title={TEXT.soon} empty={now ? TEXT.noSoon : ''} server={server} now={now} open={open}
            entries={listed('upcoming').sort((a, b) => startOf(a, server) - startOf(b, server))} />
        </div>}
        <p className="hint">{TEXT.source}</p>
      </>}
    </main>
    {item && now > 0 && <Details entry={item} faces={faces} weapons={weapons} server={server} now={now} close={() => update({ item: '' })} />}
  </>;
}
