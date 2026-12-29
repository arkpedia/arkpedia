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
import { skinOfferLabel, skinPrice } from '../lib/skins';
import { activities, guideSections, previewCodeVisible, versionPath, type VersionVideo, type CatalogueTile, type AnnouncementKind, type Highlight, type VersionReward } from '../lib/versions';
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
    <h2 className="section-title" tabIndex={title === TEXT.rewards || title === TEXT.skins ? -1 : undefined}><GameIcon kind="nav" value={icon} />{title}</h2>{children}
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

function PreviewItem({ item, id, card = false, detail = false, children }: {
  item: Highlight & { art?: Artwork | null }; id: string; card?: boolean; detail?: boolean; children?: ReactNode;
}) {
  const { title, description, image, source } = item;
  const lastWord = title.lastIndexOf(' ') + 1;
  const art = item.art ?? (image ? { id, name: title, image } : undefined);
  const direct = item.catalogue?.find(link => link.name === title);
  return <article id={id} tabIndex={detail ? -1 : undefined} className={card ? styles.announcement : styles.story}>
    {item.catalogue?.length ? <span className={styles.profile}>
      {item.catalogue.map(link => <Link key={link.href} prefetch={false} href={siteHref(link.href)} aria-label={link.name}>
        <GameArt width={150} height={150} src={link.image} alt="" />
        {link.name !== title && <strong className="entity-title entity-title-xs">{link.name}</strong>}
      </Link>)}
    </span> : art && <ArtworkButton item={art}>
      <GameArt width={360} height={202} src={art.image} alt="" />
    </ArtworkButton>}
    <div>
      <h3 className="entity-title entity-title-sm entity-title-name">
        {direct ? <Link prefetch={false} href={siteHref(direct.href)}>{direct.name}</Link> : source && !detail ? <a href={source} target="_blank" rel="noopener noreferrer">
          {title.slice(0, lastWord)}<span className={styles.sourceWord}>{title.slice(lastWord)} <ExternalLinkIcon /></span>
        </a> : title}
      </h3>
      {item.group && item.items && <Drops items={item.items} />}
      {description && <p>{description}</p>}
      {children}
      {detail && <Sources item={item} art={item.catalogue ? art : undefined} />}
    </div>
  </article>;
}

function Deadline({ endsAt }: { endsAt: string }) {
  // Retain the time zone the publisher used for claiming, independently of server time.
  const offset = endsAt.slice(19).replace('Z', '').replace(/:00$/, '').replace(/^([+-])0/, '$1');
  return <time dateTime={endsAt}>{newsDate(endsAt.slice(0, 10))} at {endsAt.slice(11, 16)}&nbsp;UTC{offset}</time>;
}

function Drops({ items }: Pick<VersionReward, 'items'>) {
  if (!items?.length) return null;
  return <span className={styles.drops}>
    {items.map(({ label, amount, icon }) =>
      <span key={label} title={label} className={styles.drop}>
        {icon && <GameArt src={icon} width={36} height={36} alt="" />}
        <span className={icon ? 'visually-hidden' : undefined}>{label} </span>
        <b>{amount.length < 3 && '×'}{amount}</b>
      </span>)}
  </span>;
}

function RewardCode({ item }: { item: VersionReward }) {
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const { code, when, endsAt } = item;
  if (!code) return null;
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(TEXT.copied);
    } catch { setMessage(TEXT.manual); }
  }
  return <div className={styles.code}>
    <div className={styles.codeHeader}>
      <code>{code}</code>
      <button className="ghost btn-sm" type="button" onClick={() => copy(code)}>{TEXT.copy}</button>
      <span role="status">{message}</span>
      {endsAt ? <span className="hint">{TEXT.expires} <Deadline endsAt={endsAt} /></span> : <span className="hint">{when}</span>}
    </div>
    <button className={`btn-bare ${styles.rewardButton}`} type="button" aria-expanded={open} aria-controls={`redeem-${code}`}
      onClick={() => setOpen(!open)}>
      {item.items?.length ? <Drops items={item.items} /> : item.summary || item.description}
      <span className="front-panel-link">Redeem in game <ChevronGlyph /></span>
    </button>
    <div id={`redeem-${code}`} className={styles.entries} hidden={!open}>
      {item.redeemSteps && <p className={styles.steps}>{item.redeemSteps}</p>}
      <PreviewItem id={`claim-${code}`} item={item} detail />
    </div>
  </div>;
}

function RewardRow({ id, item, children, notes }: { id: string; item: VersionReward; children?: ReactNode; notes?: VersionReward[] }) {
  const [open, setOpen] = useState(false);
  return <div className={styles.rewardRow}>
    <button type="button" className={`btn-bare ${styles.rewardButton}`} onClick={() => setOpen(!open)}
      aria-expanded={open} aria-controls={`details-${id}`}>
      <span>
        <strong className="entity-title entity-title-sm entity-title-name">{item.compactTitle || item.title}</strong>
        {item.when && <span className={styles.date}>{item.when}</span>}
      </span>
      <Drops items={item.items} />
      <ChevronGlyph />
    </button>
    <div id={`details-${id}`} className={styles.entries} hidden={!open}>
      <PreviewItem id={id} item={item} detail>{children}</PreviewItem>
      {notes?.map((note, index) => <PreviewItem key={note.title} id={`${id}-note-${index}`} item={note} detail />)}
    </div>
  </div>;
}

function Sources({ item, art }: { item: Highlight; art?: Artwork }) {
  const links = [item.source, item.showcase].filter((url): url is string => !!url);
  return links.length || art ? <div className={styles.sources}>
    {art && <ArtworkButton className="front-panel-link" item={art}>Artwork</ArtworkButton>}
    {links.map(url => {
      const label = url.includes('youtube.com/') ? 'Watch replay' : url.includes('/news/') ? 'Official news' : 'Official guide';
      return <a key={url} className="front-panel-link" target="_blank" rel="noopener noreferrer"
        href={url} aria-label={`${label} for ${item.title}`}>{label} <ExternalLinkIcon /></a>;
    })}
  </div> : null;
}

type Disclosure = { open: boolean; toggle: () => void };
type Entry = Highlight & { art?: Artwork | null };

function Amount({ value, icon }: { value: string; icon?: string }) {
  return <strong className={`entity-title entity-title-sm entity-title-name ${styles.amount}`}>
    {icon && <GameArt width={22} height={22} src={icon} alt="" />}{value}
  </strong>;
}

function Registration({ registration, oroberyl, now }: Pick<VersionProps, 'registration' | 'oroberyl'> & { now: number }) {
  if (!registration) return null;
  const ended = now >= Date.parse(registration.endsAt);
  return <div id="registration" className={styles.signup}>
    {!ended && <>
      <a className="primary btn-sm" href={registration.url} target="_blank" rel="noopener noreferrer">
        {TEXT.register} <ExternalLinkIcon />
      </a>
      <Amount value={registration.amount || TEXT.guide} icon={oroberyl} />
    </>}
    <span className="hint">{ended ? TEXT.ended : TEXT.claim} <Deadline endsAt={registration.endsAt} /></span>
  </div>;
}

function Rewards({ registration, rewards, now, launchDate, start, open, toggle, oroberyl }: Pick<VersionProps, 'registration' | 'rewards' | 'launchDate' | 'start' | 'oroberyl'> & Disclosure & { now: number }) {
  const [lead, ...items] = rewards.filter(item => !item.code && !item.notesOnly);
  const selectors = items.filter(item => item.selector);
  const ended = registration && now >= Date.parse(registration.endsAt);
  const codes = rewards.filter(item => item.code && previewCodeVisible(now, item.endsAt, start, launchDate));
  return <section id="gifts" aria-label={TEXT.rewards}>
    <Heading title={TEXT.rewards} icon="archive">
      <button className="btn-bare front-panel-link" type="button" aria-expanded={open} aria-controls="reward-details"
        aria-label={open ? TEXT.hideRewards : TEXT.showRewards} onClick={toggle}>
        {open ? 'Hide' : 'All rewards'} <ChevronGlyph />
      </button>
    </Heading>
    {lead && <div id="rewards" className={styles.totals}>
      <span>
        <Amount value={lead.amount || lead.title} icon={oroberyl} />
        <span className={styles.date}>Across anniversary events</span>
      </span>
      {!open && !!selectors.length && <button type="button" className={`btn-bare ${styles.selectors}`} aria-expanded={false} aria-controls="reward-details" onClick={toggle}>
        <span>Free 6★ picks<span className={styles.date}>{selectors[0].when}</span></span>
        <Drops items={selectors.flatMap(item => item.items || [])} />
      </button>}
    </div>}
    {codes.map(item => <RewardCode key={item.code} item={item} />)}
    <div id="reward-details" hidden={!open}>
      {registration && <RewardRow id="claim-details" item={ended
        ? { title: TEXT.guide, description: TEXT.ended, when: TEXT.ended, source: registration.source }
        : { ...registration, title: TEXT.guide }}>
        {!ended && registration.details && <p>{registration.details}</p>}
      </RewardRow>}
      {lead && <RewardRow id="anniversary" item={lead} notes={rewards.filter(item => item.notesOnly)} />}
      {items.map((item, index) => <RewardRow key={item.title} id={`reward-${index}`} item={item} />)}
    </div>
  </section>;
}

const sectionInfo = {
  headhunting: { label: 'Banners', title: 'Banners', icon: 'operators' },
  events: { label: 'Events', title: 'Events & activities', icon: 'versions' },
  pass: { label: 'Pass', title: 'Protocol Pass & supplies', icon: 'archive' },
  equipment: { label: 'Equipment', title: 'Equipment & accessories', icon: 'weapons' },
  gameplay: { label: 'Gameplay', title: 'Gameplay systems', icon: 'maps' },
  quality: { label: 'Improvements', title: 'Quality of life', icon: 'archive' },
  highlights: { label: 'Highlights', title: 'More highlights', icon: 'archive' },
  program: { label: 'More news', title: 'More from the program', icon: 'news' },
};
type GuideSections = ReturnType<typeof guideSections>;

function RosterTile({ item, id, operator, profile }: { item: Highlight; id: string; operator: boolean; profile?: CatalogueTile }) {
  const title = profile?.name ?? item.title;
  const image = profile?.image || item.tile || item.image;
  const level = profile?.rarity ?? item.rarity;
  const rarity = level && <Rarity n={rarityLevel(level)} />;
  const profession = profile?.profession ?? item.profession;
  const element = profile?.element ?? item.element;
  const className = operator ? styles.operator : styles.weapon;
  const content = !image ? <strong>{title}</strong> : operator ? <>
    <span className={profile || item.tile ? styles.portrait : styles.poster}><GameArt src={image} width={150} height={210} alt="" /></span>
    <span className={styles.identity}>
      <span className={styles.name}><strong className="entity-title entity-title-sm">{title}</strong>{rarity}</span>
      <span className={styles.meta}>
        {element && <span><GameIcon kind="element" value={element} />{element}</span>}
        {profession && <span><GameIcon kind="profession" value={profession} />{profession}</span>}
      </span>
    </span>
  </> : <>
    <GameArt src={image} width={100} height={100} alt="" />
    <strong className="entity-title entity-title-xs">{title}</strong>
    <span className={styles.meta}>{rarity}{profile?.type || item.type || item.summary}</span>
  </>;
  return <div id={id}>
    {profile ? <Link className={className} href={siteHref(profile.href)} prefetch={false}>{content}</Link>
      : image ? <ArtworkButton item={{ id, name: item.title, image: item.image || image }} className={className}>
        {content}
      </ArtworkButton> : content}
  </div>;
}

function Highlights({ id, items }: { id: string; items: Entry[] }) {
  if (id === 'operators' || id === 'weapons') {
    const operator = id === 'operators';
    return <div className={operator ? styles.people : styles.weapons}>
      {items.map((item, index) => item.catalogue?.map((profile, n) =>
        <RosterTile key={profile.href} profile={profile} item={item} operator={operator}
          id={index < 2 && !n ? `${id}-${index}` : `${id}-${index}-tile-${n}`} />)
        ?? (index < 2 && <RosterTile key={item.title} item={item} operator={operator} id={`${id}-${index}`} />))}
    </div>;
  }
  if (id === 'areas' || id === 'bosses') return <div className={`${styles.landscapes} ${styles.scenes}`}>
    {items.map((item, index) => item.image && <ArtworkButton key={item.title}
      item={{ id: `${id}-${index}`, name: item.title, image: item.image }}>
      <GameArt src={item.image} width={560} height={315} alt="" />
      <strong className="entity-title entity-title-sm">{item.title}</strong>
    </ArtworkButton>)}
  </div>;
  if (id === 'events' || id === 'headhunting') return <>
    {items.slice(0, id === 'events' ? 4 : 2).map((item, index) => <div key={item.title} className={styles.event}>
      {item.image && <ArtworkButton className={styles.thumb} item={{ id: `${id}-${index}`, name: item.title, image: item.image }}>
        <GameArt src={item.image} width={296} height={148} alt="" />
      </ArtworkButton>}
      <span>
        <strong className="entity-title entity-title-xs">{item.title}</strong>
        <span className={styles.date}>{item.summary}</span>
      </span>
    </div>)}
  </>;
  return <div className={styles.summary}>{id === 'pass' ? items[0].summary : items.slice(0, 2).map(item => item.title).join(' · ')}</div>;
}

function GuideFold({ id, title, icon, items, open, toggle }: Disclosure & {
  id: string; title: string; icon: string; items: Entry[];
}) {
  if (!items.length) return null;
  return <section id={id} className={styles.fold}>
    <h2 className="section-title" tabIndex={-1}>
      <button type="button" className="btn-bare" aria-expanded={open} aria-controls={`list-${id}`} aria-label={title} onClick={toggle}>
        <GameIcon kind="nav" value={icon} />{title}
        <span className="front-panel-link">{open ? 'Hide' : 'Details'} <ChevronGlyph /></span>
      </button>
    </h2>
    {!open && <Highlights id={id} items={items} />}
    <div id={`list-${id}`} className={styles.entries} hidden={!open}>
      {items.map((item, index) => {
        if (!open && (id === 'operators' || id === 'weapons') && index < 2) return null;
        return <PreviewItem key={item.title} id={`${id}-${index}`} item={item} detail />;
      })}
    </div>
  </section>;
}

function Guide({ cover, groups, announced, skins, stories, registration, rewards, now, launchDate, start, oroberyl }:
  Pick<VersionProps, 'announced' | 'skins' | 'stories' | 'registration' | 'rewards' | 'launchDate' | 'start' | 'oroberyl'> &
  { groups: GuideSections; cover: ReactNode; now: number }) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const reveal = useCallback((id: string) => setOpened(old => old[id] ? old : { ...old, [id]: true }), []);
  const controls = (id: string) => ({ open: !!opened[id], toggle: () => setOpened(old => ({ ...old, [id]: !old[id] })) });
  const panels = [
    { id: 'operators', title: TEXT.operators, label: 'Operators', icon: icons.operators, items: announced.operators },
    { id: 'weapons', title: TEXT.weapons, label: 'Weapons', icon: icons.weapons, items: announced.weapons },
    { id: 'areas', title: TEXT.areas, label: 'Areas', icon: icons.areas, items: announced.areas },
    { id: 'bosses', title: TEXT.bosses, label: 'Bosses', icon: icons.bosses, items: announced.bosses },
    { id: 'story', title: TEXT.story, label: TEXT.story, icon: 'news', items: stories },
    ...groups.map(({ group, items }) => ({ id: group, ...sectionInfo[group], items })),
  ].filter(panel => panel.items.length);
  const panel = (id: string) => {
    const data = panels.find(item => item.id === id);
    return data && <GuideFold key={id} {...data} {...controls(id)} />;
  };
  const sections = [
    ...(skins.length ? [{ value: 'skins', label: 'Skins', view: <NewSkins key="skins" skins={skins} /> }] : []),
    { value: 'gifts', label: TEXT.rewards, view: <Rewards key="gifts" registration={registration} rewards={rewards}
      now={now} launchDate={launchDate} start={start} oroberyl={oroberyl} {...controls('gifts')} /> },
    ...['areas', 'events', 'bosses', 'headhunting', 'story', 'pass', 'equipment', 'gameplay', 'quality', 'highlights', 'program']
      .flatMap(value => {
        const data = panels.find(item => item.id === value);
        return data ? [{ value, label: data.label, view: panel(value) }] : [];
      }),
  ];
  return <>
    <div className={styles.spread}>
      {cover}
      <div className={styles.roster}>{panel('operators')}{panel('weapons')}</div>
    </div>
    <GuideNavigation links={sections} opened={opened} reveal={reveal} />
    <div className={`${styles.spread} ${styles.systems}`}>{sections.map(section => section.view)}</div>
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
  return <section id="skins">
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
          {skin.offer.type === 'login' && <span className={styles.date}>Regular price · {skinPrice(skin.offer.regular)}</span>}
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

export default function Overview({ patch, video, trailer, update, hasArtwork, previous, next, areas, bosses, operators, weapons, stories, highlights, calendar, announced, skins, launchDate, registration, rewards, program, oroberyl, ...details }: VersionProps) {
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
      {guided && <Registration registration={registration} oroberyl={oroberyl} now={now} />}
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
      {guided ? <Guide cover={cover} oroberyl={oroberyl} groups={groups} announced={announced} skins={skins} stories={stories}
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
