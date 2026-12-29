import Link from 'next/link';
import { useCallback, useState, type ReactNode } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import PageHeader from '@/components/ui/PageHeader';
import GuideNavigation from '../components/GuideNavigation';
import { ChevronGlyph } from '@/components/ui/StyledSelect';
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
import { newsDate } from '../lib/news';
import type { VersionProps } from '../lib/pageData';
import { serverZone, type Server } from '../lib/server';
import { siteHref } from '../lib/siteHref';
import { skinOfferLabel } from '../lib/skins';
import { activities, guideSections, previewCodeVisible, versionPath, type VersionVideo, type AnnouncementKind, type Highlight, type VersionReward } from '../lib/versions';
import styles from '../components/Version.module.css';

const TEXT = {
  heading: (id: string, label = 'At a glance') => `Version ${id} // ${label}`,
  description: (title: string) => `Explore ${title} in Arknights: Endfield, including the update’s operators, weapons, world and events.`,
  home: 'Endfield', versions: 'Browse versions', previous: 'Previous version', next: 'Next version',
  upcoming: 'Upcoming', live: 'Live now', past: 'Past version', about: 'about ',
  calendar: 'Event calendar', notes: 'Official notice', art: 'View version artwork',
  operators: 'New operators', weapons: 'New weapons', areas: 'New areas', bosses: 'New bosses',
  story: 'Story', highlights: 'More highlights', events: 'Events & activities',
  more: (title: string) => `More ${title.replace(/^New /, '').toLowerCase()}`,
  permanent: 'Permanent', skins: 'New skins', gallery: 'View skins', launch: 'Launch', preview: 'Events & highlights',
  rewards: 'Rewards', guide: 'Version guide rewards', register: 'Pre-register',
  claim: 'Claim by', ended: 'Pre-registration closed', expires: 'Expires',
  showRewards: 'All rewards & claim details', hideRewards: 'Hide reward details',
  copy: 'Copy code', copied: 'Copied', manual: 'Select the code to copy it manually.',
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

const icons = { operators: 'operators', weapons: 'weapons', areas: 'maps', bosses: 'archive' };

function PreviewItem({ item, id, card = false, compact = false, detail = false, children }: {
  item: Highlight & { art?: Artwork | null }; id: string; card?: boolean; compact?: boolean; detail?: boolean; children?: ReactNode;
}) {
  const { title, description, image, source } = item;
  const lastWord = title.lastIndexOf(' ') + 1;
  const art = item.art ?? (image && { id, name: title, image });
  return <article id={id} tabIndex={detail ? -1 : undefined} className={card ? styles.announcement : styles.story}>
    {art && <ArtworkButton item={art}>
      <GameArt width={360} height={202} src={art.image} alt="" />
    </ArtworkButton>}
    <div>
      <h3 className="entity-title entity-title-sm entity-title-name">
        {source && !detail ? <a href={source} target="_blank" rel="noopener noreferrer">
          {title.slice(0, lastWord)}<span className={styles.sourceWord}>{title.slice(lastWord)} <ExternalLinkIcon /></span>
        </a> : title}
      </h3>
      {compact && item.element && item.profession
        ? <span className={styles.meta}><span><GameIcon kind="element" value={item.element} />{item.element}</span>
          <span><GameIcon kind="profession" value={item.profession} />{item.profession}</span></span> : null}
      {compact && item.summary
        ? <p>{item.summary}</p>
        : description && <p>{description}</p>}
      {children}
      {detail && !compact && <Sources item={item} />}
    </div>
  </article>;
}

function Deadline({ endsAt }: { endsAt: string }) {
  // Retain the time zone the publisher used for claiming, independently of server time.
  const offset = endsAt.slice(19).replace('Z', '').replace(/:00$/, '').replace(/^([+-])0/, '$1');
  return <time dateTime={endsAt}>{newsDate(endsAt.slice(0, 10))} at {endsAt.slice(11, 16)}&nbsp;UTC{offset}</time>;
}

function RewardCode({ item }: { item: VersionReward }) {
  const [message, setMessage] = useState('');
  const { code, endsAt } = item;
  if (!code) return null;
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(TEXT.copied);
    } catch { setMessage(TEXT.manual); }
  }
  return <article className={styles.code}>
    <code>{code}</code>
    <button className="ghost btn-sm" type="button" onClick={() => copy(code)}>{TEXT.copy}</button>
    <span role="status">{message}</span>
    <span>{item.summary || item.description}</span>
    {endsAt && <span className="hint">{TEXT.expires} <Deadline endsAt={endsAt} /></span>}
  </article>;
}

function Sources({ item }: { item: Highlight }) {
  const links = [item.source, item.showcase].filter((url): url is string => !!url);
  return links.length ? <div className={styles.sources}>
    {links.map(url => {
      const label = url.includes('youtube.com/') ? 'Watch replay' : url.includes('/news/') ? 'Official news' : 'Official guide';
      return <a key={url} className="front-panel-link" target="_blank" rel="noopener noreferrer"
        href={url} aria-label={`${label} for ${item.title}`}>{label} <ExternalLinkIcon /></a>;
    })}
  </div> : null;
}

type Disclosure = { open: boolean; toggle: () => void };
function Rewards({ registration, rewards, now, launchDate, start, open, toggle, cover }: Pick<VersionProps, 'registration' | 'rewards' | 'launchDate' | 'start'> & Disclosure & { now: number; cover: ReactNode }) {
  const [lead, ...items] = rewards.filter(item => !item.code);
  const ended = registration && now >= Date.parse(registration.endsAt);
  const codes = rewards.filter(item => item.code && previewCodeVisible(now, item.endsAt, start, launchDate));
  const signup = registration && {
    title: TEXT.guide, description: registration.description,
    image: registration.image, source: registration.source,
  };
  return <section id="gifts" tabIndex={-1} className={styles.overview} aria-label={TEXT.rewards}>
    {cover}
    <div className={styles.claims}>
      {registration && <article id="registration">
        {!ended && <>
          <h2 className="entity-title entity-title-name">{registration.amount || TEXT.guide}</h2>
          <p>{registration.summary || registration.description}</p>
        </>}
        <div className={styles.signup}>
          {!ended && <a className="primary btn-sm" href={registration.url} target="_blank" rel="noopener noreferrer">
            {TEXT.register} <ExternalLinkIcon />
          </a>}
          <span className="hint">{ended ? TEXT.ended : TEXT.claim} <Deadline endsAt={registration.endsAt} /></span>
        </div>
      </article>}
      {lead && <article id="rewards">
        <h2 className="entity-title entity-title-name">{lead.amount || lead.title}</h2>
        <p>{lead.summary || lead.description}</p>
      </article>}
      {codes.map(item => <RewardCode key={item.code} item={item} />)}
      <button className={`btn-bare ${styles.rewardToggle}`} type="button" aria-expanded={open} aria-controls="reward-details"
        onClick={toggle}>{open ? TEXT.hideRewards : TEXT.showRewards}<ChevronGlyph /></button>
    </div>
    <div id="reward-details" className={styles.rewardDetails} hidden={!open}>
      {signup && <PreviewItem id="claim-details" item={ended ? { ...signup, description: TEXT.ended } : signup} detail>
        {!ended && registration?.details && <p>{registration.details}</p>}
      </PreviewItem>}
      {lead && <PreviewItem id="anniversary" item={lead} detail />}
      {codes.map(item => <PreviewItem key={item.code} id={`claim-${item.code}`} item={item} detail />)}
      {items.map((item, index) => <PreviewItem key={item.title} id={`reward-${index}`} item={item} detail />)}
    </div>
  </section>;
}

const sectionInfo = {
  headhunting: { label: 'Banners', title: 'Headhunting & weapon issues', icon: 'operators' },
  events: { label: 'Events', title: 'Events & activities', icon: 'versions' },
  pass: { label: 'Pass', title: 'Protocol Pass & supplies', icon: 'archive' },
  equipment: { label: 'Equipment', title: 'Equipment & accessories', icon: 'weapons' },
  gameplay: { label: 'Gameplay', title: 'Gameplay systems', icon: 'maps' },
  quality: { label: 'Improvements', title: 'Quality of life', icon: 'archive' },
  highlights: { label: 'Highlights', title: 'More highlights', icon: 'archive' },
  program: { label: 'More news', title: 'More from the program', icon: 'news' },
};
type GuideSections = ReturnType<typeof guideSections>;

function GuideFold({ id, title, icon, items, open, toggle }: Disclosure & {
  id: string; title: string; icon: string; items: (Highlight & { art?: Artwork | null })[];
}) {
  const images = items.flatMap(item => item.image || item.art?.image || []).slice(0, 3);
  const captions = id === 'headhunting' || id === 'events'
    ? items.slice(0, 2).map(item => item.summary || item.title)
    : [id === 'pass' && items[0].summary || items.slice(0, 2).map(item => item.title).join(' · ')];
  return <section id={id} tabIndex={-1} className={styles.fold}>
    <h2>
      <button type="button" className="btn-bare" aria-expanded={open} aria-controls={`list-${id}`} aria-label={title} onClick={toggle}>
        <GameIcon kind="nav" value={icon} />
        <span className={styles.foldText}>
          <span className="entity-title entity-title-name">{title}</span>
          {!open && captions.map(text => <span key={text} className="hint">{text}</span>)}
        </span>
        {!open && images.length > 0 && <span className={styles.strip}>
          {images.map(src => <GameArt key={src} src={src} width={176} height={99} alt="" />)}
        </span>}
        <ChevronGlyph />
      </button>
    </h2>
    <div id={`list-${id}`} hidden={!open} className={styles.entries}>
      {items.map((item, index) => <PreviewItem key={item.title} id={`${id}-${index}`} item={item} detail />)}
    </div>
  </section>;
}

function FeaturedOperators({ items, open, toggle }: Disclosure & { items: Highlight[] }) {
  return <section id="operators" tabIndex={-1}>
    <Heading title={TEXT.operators} icon="operators">
      <button type="button" aria-expanded={open} aria-controls="operator-profiles" className={`btn-bare ${styles.expand}`} onClick={toggle}>
        {open ? 'Hide skills' : 'Skills & sources'} <ChevronGlyph />
      </button>
    </Heading>
    <div className={styles.people} id="operator-profiles">
      {items.map((item, index) => <PreviewItem key={item.title} id={`operators-${index}`} item={item} card detail compact={!open} />)}
    </div>
  </section>;
}

function Guide({ cover, groups, announced, skins, stories, registration, rewards, now, launchDate, start }:
  Pick<VersionProps, 'announced' | 'skins' | 'stories' | 'registration' | 'rewards' | 'launchDate' | 'start'> &
  { groups: GuideSections; cover: ReactNode; now: number }) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const reveal = useCallback((id: string) => setOpened(old => old[id] ? old : { ...old, [id]: true }), []);
  const controls = (id: string) => ({ open: !!opened[id], toggle: () => setOpened(old => ({ ...old, [id]: !old[id] })) });
  const panels = [
    { id: 'weapons', title: TEXT.weapons, label: 'Weapons', icon: icons.weapons, items: announced.weapons },
    ...groups.filter(({ group }) => group === 'headhunting' || group === 'events')
      .map(({ group, items }) => ({ id: group, ...sectionInfo[group], items })),
    { id: 'areas', title: TEXT.areas, label: 'Areas', icon: icons.areas, items: announced.areas },
    { id: 'bosses', title: TEXT.bosses, label: 'Bosses', icon: icons.bosses, items: announced.bosses },
    { id: 'story', title: TEXT.story, label: TEXT.story, icon: 'news', items: stories },
    ...groups.filter(({ group }) => group !== 'headhunting' && group !== 'events')
      .map(({ group, items }) => ({ id: group, ...sectionInfo[group], items })),
  ].filter(panel => panel.items.length);
  const links = [
    { value: 'gifts', label: TEXT.rewards },
    ...(announced.operators.length ? [{ value: 'operators', label: 'Operators' }] : []),
    ...(skins.length ? [{ value: 'skins', label: 'Skins' }] : []),
    ...panels.map(({ id, label }) => ({ value: id, label })),
  ];
  return <>
    <GuideNavigation links={links} opened={opened} reveal={reveal} />
    <Rewards cover={cover} registration={registration} rewards={rewards} now={now} launchDate={launchDate} start={start} {...controls('gifts')} />
    <div className={styles.featured}>
      {!!announced.operators.length && <FeaturedOperators items={announced.operators} {...controls('operators')} />}
      {!!skins.length && <NewSkins skins={skins} />}
    </div>
    <div className={styles.folds}>
      {panels.map(panel => <GuideFold key={panel.id} {...panel} {...controls(panel.id)} />)}
    </div>
  </>;
}

function Announced({ kind, items }: { kind: AnnouncementKind; items: Highlight[] }) {
  if (!items.length) return null;
  return <section id={kind}>
    <Heading title={TEXT[kind]} icon={icons[kind]} />
    <div className={styles.people}>
      {items.map((item, index) => <PreviewItem key={item.title} id={`${kind}-${index}`} item={item}
        card={index % 2 !== 0 || index < items.length - 1} />)}
    </div>
  </section>;
}

function NewSkins({ skins }: Pick<VersionProps, 'skins'>) {
  return <section id="skins" tabIndex={-1}>
    <Heading title={TEXT.skins} icon="operators">
      <Link href={siteHref('/skins')} className="front-panel-link" prefetch={false}>{TEXT.gallery}</Link>
    </Heading>
    <div className={styles.people}>
      {skins.map(skin => <Link key={skin.id} className={styles.outfit} prefetch={false}
        href={siteHref(`/skins?q=${encodeURIComponent(skin.operator)}`)}>
        {skin.image && <GameArt width={360} height={202} src={skin.image} alt="" />}
        <strong className="entity-title entity-title-sm entity-title-name">{skin.name}</strong>
        <span className="hint">{skin.operator}</span>
        {skin.offer && <span className={styles.skinPrice}>
          {skinOfferLabel(skin.offer)}
          {skin.offer.type === 'bundle' && <span className="hint"> · v{skin.version} bundle</span>}
        </span>}
      </Link>)}
    </div>
  </section>;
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

export default function Overview({ patch, video, trailer, update, hasArtwork, previous, next, areas, bosses, operators, weapons, stories, highlights, calendar, announced, skins, launchDate, registration, rewards, program, ...details }: VersionProps) {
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
  const people = !!roster || !!announced.operators.length || !!announced.weapons.length;
  const hasWorld = areas.length || bosses.length || announced.areas.length || announced.bosses.length || stories.length;
  const preview = !schedule && Object.values(announced).some(items => items.length);
  const groups = program.length || registration || rewards.length || highlights.some(item => item.group) ? guideSections(highlights, program) : [];
  const guided = !!(groups.length || registration || rewards.length);
  const features = !groups.length && highlights.length > 0 && <section className={preview ? styles.features : undefined}>
    <Heading title={preview ? TEXT.preview : TEXT.highlights} icon="archive" />
    {highlights.map((item, index) => <PreviewItem key={item.title} id={`highlight-${index}`} item={item} />)}
  </section>;
  const cover = <div className={styles.cover}>
    {update ? <NewsCard post={update} /> : hasArtwork || (video && patch.image.startsWith('/endfield/previews/')) ?
      <ArtworkButton item={patch} label={TEXT.art} section="patches">
        <GameArt width={1200} height={675} src={patch.image} alt="" />
      </ArtworkButton> : !notice && <NewsSource />}
    <div className={styles.byline}>
      {trailer && <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={watchUrl(trailer)} aria-label={videoName(trailer)}>
        {groups.length ? TEXT.trailer : videoName(trailer)} <ExternalLinkIcon />
      </a>}
      {video && <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={watchUrl(video)} aria-label={groups.length ? TEXT.video(video.version, 'Livestream replay') : videoName(video)}>
        {groups.length ? 'Livestream replay' : videoName(video)} <ExternalLinkIcon />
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
  </div>;
  return <>
    <PageMeta title={`Version ${patch.version} · ${patch.title}`} path={`/endfield${versionPath(patch.version)}`} image={update?.cover || shareArt(patch.image)}
      description={update?.title ?? TEXT.description(patch.title)} />
    <PageHeader slim compact inlineTrail className={styles.header} back={{ href: siteHref('/'), label: TEXT.home }} title={patch.title}
      eyebrow={!start && launchDate
        ? <>{TEXT.heading(patch.version, TEXT.launch)} <time dateTime={launchDate}>{newsDate(launchDate)}</time></>
        : TEXT.heading(patch.version)}
      actions={<nav className={styles.nav} aria-label={TEXT.versions}>
        {previous && <Link className="ghost" prefetch={false} aria-label={`${TEXT.previous} ${previous}`} href={siteHref(versionPath(previous))}>‹ {previous}</Link>}
        {next && <Link className="ghost" prefetch={false} aria-label={`${TEXT.next} ${next}`} href={siteHref(versionPath(next))}>{next} ›</Link>}
      </nav>} />
    <main key={patch.version} id="main" className={styles.page}>
      {guided ? <Guide cover={cover} groups={groups} announced={announced} skins={skins} stories={stories}
        registration={registration} rewards={rewards} now={now} launchDate={launchDate} start={start} /> : <>
      <div className={styles.spread} data-preview={!!skins.length && people || undefined}>
        {cover}
        {people && <div className={styles.roster}>
          {!!roster && <Roster operators={operators} weapons={weapons} />}
          <Announced kind="operators" items={announced.operators} />
          <Announced kind="weapons" items={announced.weapons} />
        </div>}
        {!!skins.length && <NewSkins skins={skins} />}
      </div>
      {(!!hasWorld || features || schedule) && <div className={styles.spread} data-guide={preview || undefined}>
        {(!!hasWorld || (!preview && features)) && <div className={styles.world}>
          {(areas.length > 0 || bosses.length > 0) && <div className={styles.places}>
            <Landscapes items={areas} section="maps" />
            <Landscapes items={bosses} section="bosses" />
          </div>}
          <Announced kind="areas" items={announced.areas} />
          <Announced kind="bosses" items={announced.bosses} />
          {!!stories.length && <section id="story">
            <Heading title={TEXT.story} icon="news" />
            {stories.map((item, index) => <PreviewItem key={item.title} id={`story-${index}`} item={item} />)}
          </section>}
          {!preview && features}
        </div>}
        {preview && features}
        {schedule && <Events schedule={schedule} operators={operators} weapons={weapons} server={server} now={now} />}
      </div>}
      </>}
      {guided && schedule && <Events schedule={schedule} operators={operators} weapons={weapons} server={server} now={now} />}
    </main>
  </>;
}
