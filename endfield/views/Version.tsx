import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import PageHeader from '@/components/ui/PageHeader';
import { useRouter } from 'next/router';
import ImportDialog from '@/components/account/ImportDialog';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useReaderClock } from '@/lib/time/readerClock';
import Picture from '../components/CalendarPicture';
import GameArt, { shareArt, useGameArt } from '../components/GameArt';
import GameIcon from '../components/GameIcon';
import { useServer } from '../components/Server';
import type { Artwork } from '../lib/archive';
import ArtworkButton from '../components/ArtworkButton';
import VersionRewardImage from '../components/VersionRewardImage';
import { dateLabel, dayLabel, endOf, startOf, statusOf, type Version } from '../lib/calendar';
import NewsCard, { NewsSource } from '../components/NewsCard';
import { useLiveCalendar } from '../lib/live';
import { newsDate } from '../lib/news';
import type { VersionProps } from '../lib/pageData';
import { serverZone, type Server } from '../lib/server';
import { siteHref } from '../lib/siteHref';
import { skinOfferLabel, skinPrice } from '../lib/skins';
import { versionPulls } from '../lib/versionPulls';
import { activities, guideRewardRows, guideSections, previewCodeVisible, versionPath, type VersionVideo, type CatalogueTile, type AnnouncementKind, type Highlight, type VersionReward } from '../lib/versions';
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
  rewards: 'Rewards', subtotal: 'Anniversary subtotal', guide: 'Version guide rewards', register: 'Pre-register',
  paid: 'Paid offers', excluded: 'Excluded from pull totals',
  claim: 'Claim by', ended: 'Pre-registration closed', expires: 'Expires',
  copy: 'Copy code', copied: 'Copied', manual: 'Select the code to copy it manually.',
  program: 'Preview program', trailer: 'Trailer', video: (id: string, kind: string) => `Version ${id} ${kind}`,
};

const calendarLink = (version: string) => siteHref(`/calendar?version=${encodeURIComponent(version)}`);

function Heading({ title, icon, children, focus }: { title: string; icon: string; children?: ReactNode; focus?: boolean }) {
  return <div className={styles.heading}>
    <h2 className="section-title" tabIndex={focus || title === TEXT.rewards || title === TEXT.skins ? -1 : undefined}><GameIcon kind="nav" value={icon} />{title}</h2>{children}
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

function PreviewItem({ item, id, card = false }: { item: Entry; id: string; card?: boolean }) {
  const { title, description, image, source } = item;
  const lastWord = title.lastIndexOf(' ') + 1;
  const art = item.art ?? (image ? { id, name: title, image } : undefined);
  return <article id={id} className={card ? styles.announcement : styles.story}>
    {art && <ArtworkButton item={art}>
      <GameArt width={360} height={202} src={art.image} alt="" />
    </ArtworkButton>}
    <div>
      <h3 className="entity-title entity-title-sm entity-title-name">
        {source ? <a href={source} target="_blank" rel="noopener noreferrer">
          {title.slice(0, lastWord)}<span className={styles.sourceWord}>{title.slice(lastWord)} <ExternalLinkIcon /></span>
        </a> : title}
      </h3>
      {description && <p>{description}</p>}
    </div>
  </article>;
}

type Entry = VersionReward & { art?: Artwork | null; details?: string; url?: string };
type OpenDetails = (item: Entry) => void;

function GuideDialog({ item, close }: { item: Entry; close: () => void }) {
  const art = useGameArt();
  const image = item.art?.image || item.image;
  const sources = [item.source, item.showcase].filter((url): url is string => !!url);
  return <ImportDialog title={item.code || item.title} className={styles.guideDialog} onClose={close}>
    <article className={styles.detail}>
      {item.catalogue?.length ? <div className={styles.profile}>
        {item.catalogue.map(link => <Link key={link.href} prefetch={false} href={siteHref(link.href)}>
          <GameArt width={150} height={150} src={link.image} alt="" />
          <strong className="entity-title entity-title-xs">{link.name}</strong>
        </Link>)}
      </div> : image && <a className={styles.slide} href={art(image)} target="_blank" rel="noopener noreferrer"
        aria-label={`Open full-size artwork for ${item.title} in a new tab`}>
        <GameArt width={720} height={405} src={image} alt="" />
      </a>}
      <div>
        {item.when && <span className={styles.date}>{item.when}</span>}
        <Drops items={item.items} />
        {item.redeemSteps && <p><strong>{item.redeemSteps}</strong></p>}
        {item.description && <p>{item.description}</p>}
        {item.details && <p>{item.details}</p>}
        <div className={styles.sources}>
          {item.url && <a className="primary btn-sm" href={item.url} target="_blank" rel="noopener noreferrer">{TEXT.register} <ExternalLinkIcon /></a>}
          {!!item.catalogue?.length && image && <a className="front-panel-link" href={art(image)} target="_blank" rel="noopener noreferrer">Artwork <ExternalLinkIcon /></a>}
          {sources.map(url => {
            const label = url.includes('youtube.com/') ? 'Watch replay' : url.startsWith('https://x.com/') ? 'Official post'
              : url.includes('/news/') ? 'Official news' : 'Official guide';
            return <a key={url} className="front-panel-link" target="_blank" rel="noopener noreferrer"
              href={url} aria-label={`${label} for ${item.title}`}>{label} <ExternalLinkIcon /></a>;
          })}
        </div>
      </div>
    </article>
  </ImportDialog>;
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

function RewardCode({ item, open }: { item: VersionReward; open: OpenDetails }) {
  const [message, setMessage] = useState('');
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
    <button className={`btn-bare ${styles.rewardButton}`} type="button" aria-haspopup="dialog"
      id={`claim-${code}`} onClick={() => open(item)}>
      {item.items?.length ? <Drops items={item.items} /> : item.summary || item.description}
      <span className="front-panel-link">Redeem in game</span>
    </button>
  </div>;
}

function Amount({ value, icon }: { value: string; icon?: string }) {
  return <strong className={`entity-title entity-title-sm entity-title-name ${styles.amount}`}>
    {icon && <GameArt width={22} height={22} src={icon} alt="" />}{value}
  </strong>;
}

function Registration({ registration, now }: Pick<VersionProps, 'registration'> & { now: number }) {
  const [show, setShow] = useState(false);
  if (!registration) return null;
  const ended = now >= Date.parse(registration.endsAt);
  return <div id="registration" className={styles.signup}>
    {!ended && <>
      <a className="primary btn-sm" href={registration.url} target="_blank" rel="noopener noreferrer">
        {TEXT.register} <ExternalLinkIcon />
      </a>
      <button id="claim-details" type="button" className="btn-bare" aria-haspopup="dialog" onClick={() => setShow(true)}
        aria-label={`${TEXT.guide} · ${registration.items?.map(item => item.amount + ' ' + item.label).join(', ') || registration.amount}`}>
        {registration.items?.length ? <Drops items={registration.items} /> : registration.amount || TEXT.guide}
      </button>
      {show && <GuideDialog item={{ ...registration, title: TEXT.guide }} close={() => setShow(false)} />}
    </>}
    <span className="hint">{ended ? TEXT.ended : TEXT.claim} <Deadline endsAt={registration.endsAt} /></span>
  </div>;
}

function Rewards({ patch, rewards, sources, open, oroberyl }: Pick<VersionProps, 'patch' | 'rewards' | 'oroberyl'> & { sources: Entry[]; open: OpenDetails }) {
  const lead = rewards.find(item => !item.code && !item.notesOnly);
  const rows = guideRewardRows(rewards, sources);
  const codes = rewards.filter(item => item.code);
  const pulls = versionPulls([...rows, ...codes]);
  return <section id="gifts" aria-label={TEXT.rewards}>
    <Heading title={TEXT.rewards} icon="archive">
      {!!rows.length && <VersionRewardImage input={{
        version: patch.version, title: patch.title, artwork: patch.image, subtotal: lead?.amount ?? '',
        rows: rows.map(({ title, when, items }) => ({ title, when, items })), codes, pulls,
      }} />}
    </Heading>
    {lead && <div id="rewards" className={styles.totals}>
      <button className="btn-bare" type="button" aria-haspopup="dialog" onClick={() => open(rewards.find(item => item.notesOnly) ?? lead)}>
        <span className={styles.date}>{TEXT.subtotal}</span>
        <Amount value={lead.amount || lead.title} icon={oroberyl} />
      </button>
    </div>}
    {codes.map(item => <RewardCode key={item.code} item={item} open={open} />)}
    <div className={styles.rewardRows}>
      {rows.map(({ id, title, when, items, detail }) =>
        <button id={id} key={id} type="button" className={`btn-bare ${styles.rewardButton}`}
          aria-haspopup="dialog" onClick={() => open(detail)}>
          <span>
            <strong>{title}</strong>
            {when && <span className={styles.date}>{when}</span>}
          </span>
          <Drops items={items} />
        </button>)}
    </div>
    {pulls && <div className={styles.pulls}>
      <div>
        <strong>{pulls.label}</strong>
        <span className={styles.date}>{pulls.condition}</span>
        <b>{pulls.value}</b>
      </div>
      <span className={styles.breakdown}>{pulls.breakdown.map((part, i) => <span key={part}>{i ? ' ' : ''}{part}</span>)}</span>
      {pulls.note && <span className={styles.date}>{pulls.note}</span>}
    </div>}
  </section>;
}

function PaidOffers({ offers, open }: { offers: Highlight[]; open: OpenDetails }) {
  return <section id="paid" className={styles.guideSection}>
    <Heading title={TEXT.paid} icon="archive" focus><span className="hint">{TEXT.excluded}</span></Heading>
    {offers.map((offer, index) => {
      const icon = offer.items?.find(item => item.icon && item.amount === '1')?.icon;
      return <button key={offer.title} id={`paid-${index}`} type="button" className={`btn-bare ${styles.offer}`}
        aria-haspopup="dialog" onClick={() => open(offer)}>
        {icon && <GameArt src={icon} width={44} height={44} alt="" />}
        <span>
          <strong>{offer.compactTitle || offer.title}</strong>
          {offer.summary && <span className={styles.date}>{offer.summary}</span>}
        </span>
        <span className={styles.skinPrice}>{offer.amount}
          {offer.when && <span className={styles.date}>{offer.when}</span>}
        </span>
      </button>;
    })}
  </section>;
}

const sectionInfo = {
  headhunting: { title: 'Banners', icon: 'operators' },
  events: { title: 'Events & activities', icon: 'versions' },
  pass: { title: 'Protocol Pass & supplies', icon: 'archive' },
  equipment: { title: 'Equipment & accessories', icon: 'weapons' },
  gameplay: { title: 'Gameplay systems', icon: 'maps' },
  quality: { title: 'Quality of life', icon: 'archive' },
  highlights: { title: 'More highlights', icon: 'archive' },
  program: { title: 'More from the program', icon: 'news' },
};
type GuideSections = ReturnType<typeof guideSections>;

function RosterTile({ item, id, operator, profile, open }: { open: OpenDetails; item: Highlight; id: string; operator: boolean; profile?: CatalogueTile }) {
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
    {profile ? <>
      <Link className={className} href={siteHref(profile.href)} prefetch={false}>{content}</Link>
      <button type="button" aria-haspopup="dialog" className={`btn-bare ${styles.sourceButton}`}
        aria-label={`Announcement for ${title}`} onClick={() => open(item)}>Announcement</button>
    </> : <button type="button" aria-haspopup="dialog" className={`btn-bare ${className}`} onClick={() => open(item)}>{content}</button>}
  </div>;
}

const improvements: Record<string, string> = {
  'Story Mode and Op Files': 'Retry battles in Story Mode and review missions',
  'Team presets': 'Save up to 15 team presets',
  'Resource Management': 'Enable auto-cleanup for played story files',
  'Earlier regions and gear': 'Craft older gear with new materials',
  'AIC Factory': 'Set up Live-Run in up to two regions',
  'Lighting and shadows': 'Improved lighting, reflections and shadows',
  'Beginner rewards and earlier chapters': 'Return to Valley IV or Wuling at any time',
};

function Highlights({ id, items, open }: { id: string; items: Entry[]; open: OpenDetails }) {
  const action = (index: number) => ({
    type: 'button' as const, id: `${id}-${index}`, 'aria-haspopup': 'dialog' as const, onClick: () => open(items[index]),
  });
  if (id === 'operators' || id === 'weapons') {
    const operator = id === 'operators';
    return <>
      <div className={operator ? styles.people : styles.weapons}>
        {items.map((item, index) => item.catalogue?.map((profile, n) =>
          <RosterTile key={profile.href} profile={profile} item={item} operator={operator} open={open}
            id={n ? `${id}-${index}-tile-${n}` : `${id}-${index}`} />)
          ?? (index < 2 && <RosterTile key={item.title} item={item} operator={operator} open={open} id={`${id}-${index}`} />))}
      </div>
      {items.map((item, index) => index >= 2 && !item.catalogue &&
        <button key={item.title} {...action(index)} className={`btn-bare ${styles.extraWeapon}`}>
          <strong>{item.title}</strong><span>{item.summary}</span>
        </button>)}
    </>;
  }
  if (id === 'areas' || id === 'bosses') return <div className={`${styles.landscapes} ${styles.scenes}`}>
    {items.map((item, index) => <button key={item.title} {...action(index)} className="btn-bare">
      {item.image && <GameArt src={item.image} width={560} height={315} alt="" />}
      <strong className="entity-title entity-title-sm">{item.title}</strong>
    </button>)}
  </div>;
  if (id === 'quality') return <ul className={styles.improvements}>
    {items.map((item, index) => <li key={item.title}>
      <button {...action(index)} className="btn-bare">{improvements[item.title] || item.summary || item.title}</button>
    </li>)}
  </ul>;
  return <div className={id === 'program' ? styles.program : undefined}>
    {items.map((item, index) => <button key={item.title} {...action(index)} className={`btn-bare ${styles.event}`}>
      {item.image && <span className={styles.thumb}><GameArt src={item.image} width={296} height={148} alt="" /></span>}
      <span>
        <strong className="entity-title entity-title-xs">{item.title}</strong>
        <span className={styles.date}>{item.summary}</span>
      </span>
      <Drops items={item.items} />
    </button>)}
  </div>;
}

function Guide({ patch, cover, groups, announced, skins, stories, rewards, paidOffers, registration, now, launchDate, start, oroberyl }:
  Pick<VersionProps, 'patch' | 'announced' | 'skins' | 'stories' | 'rewards' | 'paidOffers' | 'registration' | 'launchDate' | 'start' | 'oroberyl'> &
  { groups: GuideSections; cover: ReactNode; now: number }) {
  const [selection, open] = useState<Entry | null>(null);
  const { asPath } = useRouter();
  // Search results link to a specific announcement. Section fragments only
  // position the page. Ordinary clicks never write a hash or move the viewport.
  useEffect(() => {
    function followFragment() {
      const id = window.location.hash.slice(1);
      const target = document.getElementById(id);
      if (!target?.closest('main')) return;
      if (target.matches('section')) {
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
        return;
      }
      if (!/^(?:[a-z]+-\d+|anniversary|rewards|claim-[A-Z0-9]+|claim-details)$/.test(id)) return;
      const trigger = target.matches('button[aria-haspopup="dialog"]') ? target
        : target.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
      trigger?.focus({ preventScroll: true });
      trigger?.click();
    }
    followFragment();
    window.addEventListener('hashchange', followFragment);
    return () => window.removeEventListener('hashchange', followFragment);
  }, [asPath]);
  const active = (item: Entry) => (!item.code && !item.preUpdate) || previewCodeVisible(now, item.endsAt, start, launchDate);
  const available = rewards.filter(active);
  const visibleGroups = groups.map(group => ({ ...group, items: group.items.filter(active) }));
  const panels = [
    { id: 'operators', title: TEXT.operators, icon: icons.operators, items: announced.operators },
    { id: 'weapons', title: TEXT.weapons, icon: icons.weapons, items: announced.weapons },
    { id: 'areas', title: TEXT.areas, icon: icons.areas, items: announced.areas },
    { id: 'bosses', title: TEXT.bosses, icon: icons.bosses, items: announced.bosses },
    { id: 'story', title: TEXT.story, icon: 'news', items: stories },
    ...visibleGroups.map(({ group, items }) => ({ id: group, ...sectionInfo[group], items })),
  ].filter(panel => panel.items.length);
  const panel = (id: string) => {
    const data = panels.find(item => item.id === id);
    return data && <section key={id} id={id} className={styles.guideSection}>
      <Heading title={data.title} icon={data.icon} focus />
      <Highlights id={id} items={data.items} open={open} />
    </section>;
  };
  const signup = registration && now < Date.parse(registration.endsAt) ? { ...registration, title: TEXT.guide } : null;
  const sources = [...stories, ...visibleGroups.flatMap(group => group.items), ...(signup ? [signup] : [])];
  const dialog = selection && active(selection) && (!selection.url || signup) ? selection : null;
  return <>
    <div className={styles.spread}>
      {cover}
      <div className={styles.roster}>{panel('operators')}{panel('weapons')}</div>
    </div>
    <div className={`${styles.spread} ${styles.systems}`}>
      {!!skins.length && <NewSkins skins={skins} />}
      <Rewards patch={patch} rewards={available} sources={sources} oroberyl={oroberyl} open={open} />
      {!!paidOffers.length && <PaidOffers offers={paidOffers} open={open} />}
      {['areas', 'events', 'bosses', 'headhunting', 'story', 'equipment', 'gameplay', 'pass', 'quality', 'highlights', 'program'].map(panel)}
    </div>
    {dialog && <GuideDialog item={dialog} close={() => open(null)} />}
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

export default function Overview({ patch, video, trailer, update, hasArtwork, previous, next, areas, bosses, operators, weapons, stories, highlights, calendar, announced, skins, launchDate, registration, rewards, paidOffers = [], program, oroberyl, ...details }: VersionProps) {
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
      {guided && <Registration registration={registration} now={now} />}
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
      {guided ? <Guide patch={patch} cover={cover} oroberyl={oroberyl} groups={groups} announced={announced} skins={skins} stories={stories}
        rewards={rewards} paidOffers={paidOffers} registration={registration} now={now} launchDate={launchDate} start={start} /> : <>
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
