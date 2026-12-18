import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import PageMeta from '@/components/layout/PageMeta';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ModalDialog from '@/components/ui/ModalDialog';
import PageHeader from '@/components/ui/PageHeader';
import Rarity from '@/components/ui/Rarity';
import XButton from '@/components/ui/XButton';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { useVirtualRows, type VirtualRowLayout } from '@/components/ui/useVirtualRows';
import { useServer } from '@/endfield/components/Server';
import styles from '@/endfield/components/Gacha.module.css';
import { artAt, countdown, endOf, endText, startOf, statusOf, timeLabel, wideCover, type Entry } from '@/endfield/lib/calendar';
import { bannersOn, COST, headhunt, historyCsv, issueReward, newSession, openIssue, nextRates, readSimulator, shareOf, TICKETS, urgentRecruitment, type Banner, type Item, type Pull, type Session, type Simulator, type Stars } from '@/endfield/lib/gacha';
import { operatorPath } from '@/endfield/lib/operators';
import { type Server } from '@/endfield/lib/server';
import { siteHref } from '@/endfield/lib/siteHref';
import { historyCsvFilename } from '@/lib/gacha/historyCsv';
import { useReaderClock } from '@/lib/time/readerClock';
import { downloadBlob } from '@/lib/ui/downloadBlob';

// This edition is English-only, like the rest of its pages.
const TEXT = {
  title: 'Gacha Simulator',
  description: 'Simulate Arknights: Endfield headhunting banners and weapon issues with the real rates, guarantees and rewards.',
  eyebrow: 'Endfield // Headhunting simulation',
  banners: 'Banners',
  headhunting: 'Headhunting',
  issues: 'Weapon issues',
  noNext: 'The next banner is not announced yet. It appears here once it is.',
  live: 'LIVE NOW',
  soon: 'UPCOMING',
  over: 'ENDED',
  loading: 'Loading the banners',
  failed: 'The banners could not be loaded.',
  retry: 'Try again',
  none: 'No banner is open or announced right now.',
  openArt: (name: string) => `Open the official art of ${name} (opens in a new tab)`,
  details: 'Rates and rules',
  notice: 'Official notice',
  pulls: 'Total pulls',
  issuesOpened: 'Issues opened',
  sinceSix: 'Pulls since last 6★',
  issuesSinceSix: 'Issues since last 6★',
  nextFive: '5★ or better within',
  nextSix: '6★ within',
  up: (name: string) => `${name} guaranteed within`,
  left: (count: number, unit: 'pull' | 'issue') => `${count} ${unit}${count === 1 ? '' : 's'}`,
  used: 'Used',
  oroberyl: 'Oroberyl spent',
  earned: 'Arsenal Tickets earned',
  spent: 'Arsenal Tickets spent',
  rates: 'Pull rates and results',
  reset: 'Reset',
  one: 'Pull one operator',
  ten: 'Pull ten operators',
  issue: 'Open one issue of ten weapons',
  free: 'Free ten',
  freeLabel: (left: number) => `Urgent Recruitment: use a free ten-pull, ${left} left`,
  freeTens: 'Free tens ready',
  nextFree: (at: number) => `next at ${at} pulls`,
  dossier: 'Headhunting Dossier',
  token: (name: string) => `${name}’s Token`,
  crate: 'Arms Offering Crates',
  every: (count: number) => `one every ${count} pulls`,
  at: (count: number) => `at ${count} pulls`,
  nextReward: (what: string, at: number) => `Next: ${what} at ${at} issues`,
  aCrate: 'a crate',
  latest: 'Latest pull',
  latestIssue: 'Latest issue',
  noPulls: 'No pulls yet.',
  featured: (issue: boolean) => `Rate-up ${issue ? 'weapon' : 'operator'}`,
  others: (issue: boolean) => `Other 6★ ${issue ? 'weapons' : 'operators'}`,
  owned: (count: number) => `Owned ×${count}`,
  ofSix: (percent: string) => `${percent}% of 6★`,
  view: (name: string, share: string, owned: string) => `View ${name}, ${[share, owned].filter(Boolean).join(', ')} (opens in a new tab)`,
  history: 'Pull history',
  historyLabel: 'Pull history, newest first',
  csv: 'Export CSV',
  csvTitle: 'One row per pull, for a spreadsheet or a chart',
  close: 'Close rates and rules',
  rules: 'Guarantees',
  rewards: 'Rewards',
  pool: 'Who can appear',
  weaponPool: 'What can appear',
  notStated: 'Not in the game’s tables',
};

const percent = (value: number) => `${+(value * 100).toFixed(2)}%`;
const RANKS = [[6, 'six'], [5, 'five'], [4, 'four']] as const;
const tone: Record<Stars, string> = { 6: 'pull-six', 5: 'pull-five', 4: 'pull-four' };

/** The operator's page, or the weapon's entry in the list. */
const itemHref = ({ id, name, element }: Item) => siteHref(element ? operatorPath(name) : `/weapons?item=${encodeURIComponent(id)}`);

function ItemImage({ item, className = '', size }: { item: Item; className?: string; size: number }) {
  return <ContentImg alreadyPinned src={item.image} alt="" width={size} height={size} className={`${className} ${item.element ? styles.face : styles.weapon}`} />;
}

function PullTile({ pull, item, order, label, className = '' }: { pull: Pull; item: Item; order?: number; label?: string; className?: string }) {
  const marks = [pull.free === 'urgent' && 'free ten', pull.free === 'reward' && 'issue reward', pull.guarantee && 'guaranteed'].filter(Boolean).join(', ');
  const name = `${label ? `${label}: ` : ''}${item.name}, ${pull.rarity} stars${marks && `, ${marks}`}`;
  return <a href={itemHref(item)} target="_blank" rel="noreferrer" data-rarity={pull.rarity} title={name} aria-label={name}
    className={`gacha-pull-tile rarity-frame ${tone[pull.rarity]} ${styles.tile} ${className}`} style={order === undefined ? undefined : { '--i': order } as CSSProperties}>
    <span className="gacha-pull-face"><ItemImage item={item} className="gacha-pull-icon" size={80} /></span>
  </a>;
}

function historyRows(element: HTMLDivElement): VirtualRowLayout {
  const grid = element.querySelector<HTMLElement>('.gacha-history-grid');
  if (!grid) return { columns: 10, rowStride: 72 };
  const { gridTemplateColumns, rowGap } = getComputedStyle(grid);
  return { columns: gridTemplateColumns.split(' ').length, rowStride: (grid.firstElementChild?.getBoundingClientRect().height ?? 65) + (parseFloat(rowGap) || 0) };
}

function History({ history, items, unit }: { history: Pull[]; items: Record<string, Item>; unit: string }) {
  const newest = useMemo(() => history.map((pull, index) => ({ pull, index })).reverse(), [history]);
  const rows = useVirtualRows(newest.length, historyRows, { columns: 10, rowStride: 72 }, 3);
  return <div className="gacha-history-list" ref={rows.scrollerRef} role="region" aria-label={TEXT.historyLabel} tabIndex={0}>
    <div style={{ height: rows.before }} aria-hidden="true" />
    <div className="gacha-history-grid">
      {newest.slice(rows.firstIndex, rows.lastIndex).map(({ pull, index }) => <PullTile key={index} pull={pull} item={items[pull.id]} label={`${unit} #${pull.number}`} />)}
    </div>
    <div style={{ height: rows.after }} aria-hidden="true" />
  </div>;
}

function Chip({ item, share, count }: { item: Item; share: number; count: number }) {
  const ofSix = TEXT.ofSix(String(+(share * 100).toFixed(2))), owned = count > 0 ? TEXT.owned(count) : '';
  return <a href={itemHref(item)} target="_blank" rel="noreferrer" aria-label={TEXT.view(item.name, ofSix, owned)} className={`gacha-featured-chip gacha-featured-chip-${item.rarity} ${styles.tile}`} style={{ display: 'flex' }}>
    <span className="gacha-featured-portrait"><ItemImage item={item} size={44} /></span>
    <span className="gacha-featured-info">
      <span className="gacha-featured-name">{item.name}</span>
      <span className="gacha-featured-meta">
        <span className="gacha-featured-percent">{ofSix}</span>
        {owned && <span className="gacha-featured-count">{owned}</span>}
      </span>
    </span>
  </a>;
}

function Stat({ label, value, tone = '' }: { label: string; value: string | number; tone?: '' | 'is-active' | 'is-warn' | 'is-muted' }) {
  return <div className="gacha-pity-stat"><span className="gacha-pity-label">{label}</span><span className={`gacha-pity-value ${tone}`}>{value}</span></div>;
}

function Stats({ banner, session, name }: { banner: Banner; session: Session; name: string }) {
  const { headhunting, issue } = banner;
  const { count, sinceSix, sinceFive, upDone, history } = session;
  const muted = count ? '' as const : 'is-muted' as const;
  if (issue) return <div className="panel gacha-pity-row">
    <Stat label={TEXT.issuesOpened} value={count} tone={muted} />
    <Stat label={TEXT.issuesSinceSix} value={sinceSix} tone={sinceSix ? '' : 'is-muted'} />
    <Stat label={TEXT.nextSix} value={TEXT.left(issue.sixWithinIssues - sinceSix, 'issue')} tone={issue.sixWithinIssues - sinceSix === 1 ? 'is-active' : ''} />
    <Stat label={TEXT.up(name)} value={upDone ? TEXT.used : TEXT.left(issue.upWithinIssues - count, 'issue')} tone={upDone ? 'is-muted' : issue.upWithinIssues - count === 1 ? 'is-active' : ''} />
    <Stat label={TEXT.spent} value={(count * COST.tickets).toLocaleString('en-US')} tone={muted} />
  </div>;
  const rules = headhunting!;
  return <div className="panel gacha-pity-row">
    <Stat label={TEXT.pulls} value={count} tone={muted} />
    <Stat label={TEXT.sinceSix} value={sinceSix} tone={sinceSix + 1 >= rules.risesAt ? 'is-warn' : sinceSix ? '' : 'is-muted'} />
    <Stat label={TEXT.nextFive} value={TEXT.left(rules.fiveWithin - sinceFive, 'pull')} tone={rules.fiveWithin - sinceFive === 1 ? 'is-active' : ''} />
    <Stat label={TEXT.up(name)} value={upDone ? TEXT.used : TEXT.left(rules.upWithin - count, 'pull')} tone={upDone ? 'is-muted' : rules.upWithin - count === 1 ? 'is-active' : ''} />
    <Stat label={TEXT.oroberyl} value={(count * COST.oroberyl).toLocaleString('en-US')} tone={muted} />
    <Stat label={TEXT.earned} value={history.reduce((sum, { rarity }) => sum + TICKETS[rarity], 0).toLocaleString('en-US')} tone={muted} />
  </div>;
}

function Rewards({ banner, session, name, free }: { banner: Banner; session: Session; name: string; free: () => void }) {
  const { headhunting, issue } = banner;
  if (issue) {
    let at = session.count + 1;
    while (!issueReward(issue, at)) at += 1;
    return <div className={styles.rewards}><ul>
      <li>{TEXT.crate} <strong>×{session.crates}</strong></li>
      <li>{name} <strong>×{session.history.filter(({ free }) => free === 'reward').length}</strong></li>
      <li>{TEXT.nextReward(issueReward(issue, at) === 'up' ? name : TEXT.aCrate, at)}</li>
    </ul></div>;
  }
  const { urgentAt, dossierAt, tokenEvery } = headhunting!;
  const next = urgentAt.find(at => at > session.count);
  return <div className={styles.rewards}>
    <ul>
      <li>{TEXT.freeTens} <strong>×{session.urgent}</strong>{next !== undefined && `, ${TEXT.nextFree(next)}`}</li>
      {dossierAt !== undefined && <li>{TEXT.dossier} <strong>×{session.count >= dossierAt ? 1 : 0}</strong>, {TEXT.at(dossierAt)}</li>}
      <li>{TEXT.token(name)} <strong>×{Math.floor(session.count / tokenEvery)}</strong>, {TEXT.every(tokenEvery)}</li>
    </ul>
    <button type="button" className="ghost btn-sm" disabled={!session.urgent} onClick={free} aria-label={TEXT.freeLabel(session.urgent)}>{TEXT.free}</button>
  </div>;
}

/** The banner's rules in words, from its own numbers. */
function rulesOf({ entry, headhunting, issue, upShare }: Banner, name: string): { guarantees: string[]; rewards: string[]; unstated: string[] } {
  const again = entry.kind.startsWith('RE-Factor');
  if (issue) return {
    guarantees: [
      'Each issue is ten weapons, with at least one 5★ or better.',
      `If ${issue.sixWithinIssues - 1} issues in a row have no 6★, the next one has.${again ? ' This count does not carry over.' : ''}`,
      `${name} is guaranteed by the ${issue.upWithinIssues}th issue if you have not received it, once.${again ? ' The count carries over when this issue returns.' : ''}`,
    ],
    rewards: [`The ${issue.rewardAt}th issue gives an Arms Offering Crate, the ${issue.rewardAt + issue.rewardEvery}th gives ${name}, and so on in turn every ${issue.rewardEvery} issues.${again ? ' The count carries over when this issue returns.' : ''}`],
    unstated: ['Where in an issue the guaranteed weapon comes. Here it is the last of the ten.', `An issue’s price of ${COST.tickets.toLocaleString('en-US')} Arsenal Tickets is from the Endfield wiki.`],
  };
  const { rates, risesAt, rise, fiveWithin, sixWithin, upWithin, urgentAt, dossierAt, tokenEvery } = headhunting!;
  return {
    guarantees: [
      `A 5★ or better comes within every ${fiveWithin} pulls.`,
      `From pull ${risesAt} without a 6★, its rate rises by ${percent(rise)} each pull, from ${percent(rates.six)}. Pull ${sixWithin} is certain.`,
      `${name} is guaranteed within the first ${upWithin} pulls, once.${again ? ' The count carries over when this banner returns.' : ' This count does not carry over to another banner.'}`,
      `The counts toward a 5★ and a 6★ carry over between ${again ? 'RE-Factor' : 'Chartered'} banners. Each banner here starts from zero.`,
    ],
    rewards: [
      `Urgent Recruitment: a free ten-pull after ${urgentAt.join(', ').replace(/, (\d+)$/, ' and $1')} pulls. It uses the base rates, has a 5★ or better, and counts toward nothing.${again ? ' Each is given once, and an unused one carries over when this banner returns.' : ''}`,
      ...(dossierAt ? [`A Headhunting Dossier at ${dossierAt} pulls: ten permits for the next Chartered banner.`] : []),
      `${name}’s Token every ${tokenEvery} pulls.${again ? ' The count carries over when this banner returns.' : ''}`,
      `Arsenal Tickets with every pull: ${TICKETS[6].toLocaleString('en-US')} for a 6★, ${TICKETS[5]} for a 5★ and ${TICKETS[4]} for a 4★.`,
    ],
    unstated: [
      `${name}’s ${percent(upShare)} of the 6★ is from the Endfield wiki. The other 6★ share the rest equally here.`,
      'Which rarity gives way as the 6★ rate rises. Here it is the 4★.',
    ],
  };
}

function Details({ banner, items, close }: { banner: Banner; items: Record<string, Item>; close: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const { rates } = (banner.headhunting ?? banner.issue)!;
  const rules = rulesOf(banner, items[banner.up].name);
  return <ModalDialog overlayClassName="gacha-details-overlay" className="gacha-details-modal" ariaLabelledBy="ef-gacha-details" initialFocusRef={button} onClose={close}>
    <div className="gacha-details-header">
      <div><span className="gacha-pull-preview-rarity">{banner.entry.kind}</span><h2 id="ef-gacha-details">{TEXT.details}</h2><p>{banner.entry.name}</p></div>
      <XButton ref={button} className="gacha-preview-close" onClick={close} label={TEXT.close} />
    </div>
    <div className={`gacha-details-rates ${styles.rates}`}>{RANKS.map(([stars, key]) => <div key={key}><strong><Rarity n={stars} /></strong><span>{percent(rates[key])}</span></div>)}</div>
    {([[TEXT.rules, rules.guarantees], [TEXT.rewards, rules.rewards], [TEXT.notStated, rules.unstated]] as const).map(([title, lines]) =>
      <section className="gacha-details-section" key={title}><h3>{title}</h3><ul className={styles.rules}>{lines.map(line => <li key={line}>{line}</li>)}</ul></section>)}
    <section className="gacha-details-section">
      <h3>{banner.issue ? TEXT.weaponPool : TEXT.pool}</h3>
      {RANKS.map(([stars, key]) => <div className="gacha-details-pool" key={key}>
        <h4><Rarity n={stars} /></h4>
        <ul className={styles.names}>{banner[key].map(id => <li key={id}>{items[id].name}{stars === 6 && ` (${percent(shareOf(banner, id))})`}</li>)}</ul>
      </div>)}
    </section>
  </ModalDialog>;
}

/** "Ends in 6 days"; an issue without a date "Ends after 2 more Chartered banners". */
const ending = (entry: Entry, server: Server, now: number) => countdown(entry, server, now).replace(/^After/, 'Ends after');
const when = (entry: Entry, server: Server, now: number) => statusOf(entry, server, now) === 'upcoming' ? `From ${timeLabel(startOf(entry, server), server)} server time` : endText(entry, server);
/** An undated end is its own countdown ("After 2 more Chartered banners"): said once. */
const dated = (entry: Entry, server: Server, now: number) => statusOf(entry, server, now) === 'upcoming' || (statusOf(entry, server, now) === 'live' && endOf(entry, server) !== null);

function useSimulator() {
  const [simulator, setSimulator] = useState<Simulator | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setFailed(false);
    try {
      const response = await fetch('/api/endfield/gacha', { signal });
      const value = response.ok ? readSimulator(await response.json()) : null;
      if (!value) throw new Error(`HTTP ${response.status}`);
      setSimulator(value);
    } catch { if (!signal?.aborted) setFailed(true); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return { simulator, failed, load };
}

export default function EndfieldGachaSimulator() {
  const { simulator, failed, load } = useSimulator();
  const server = useServer();
  // 0 on the first render: which banner is open is the reader's clock to say.
  const now = useReaderClock(0, { tickMs: 60_000, onFocus: true });
  const [selected, setSelected] = useState('');
  // Each banner keeps its own pulls while the page is open.
  const [sessions, setSessions] = useState<Record<string, { session: Session; latest: Pull[] }>>({});
  // A banner the reader is on, or has pulls of, stays when it ends or the server changes.
  const banners = useMemo(() => simulator && now ? bannersOn(simulator, server, now, id => id === selected || !!sessions[id]) : [], [simulator, server, now, selected, sessions]);
  const [showHistory, setShowHistory] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const banner = banners.find(({ entry }) => entry.id === selected) ?? banners[0];
  const floor = useHeightFloor(banner?.entry.id);

  const items = simulator?.items ?? {};
  const { session, latest } = (banner && sessions[banner.entry.id]) ?? { session: newSession(), latest: [] };
  const keep = ({ session, pulls }: { session: Session; pulls: Pull[] }) => {
    setSelected(banner.entry.id);
    setSessions(all => ({ ...all, [banner.entry.id]: { session, latest: pulls } }));
  };
  const owned = (id: string) => session.history.filter(pull => pull.id === id).length;

  const groups = [[TEXT.headhunting, banners.filter(({ headhunting }) => headhunting)], [TEXT.issues, banners.filter(({ issue }) => issue)]] as const;
  const announced = banners.some(({ entry, headhunting }) => headhunting && statusOf(entry, server, now) === 'upcoming');
  const rates = banner && nextRates(banner, session);
  const name = banner && items[banner.up].name;

  return <>
    <PageMeta title={TEXT.title} description={TEXT.description} path="/endfield/gacha-simulator" />
    <PageHeader eyebrow={TEXT.eyebrow} title={TEXT.title} />
    <main className="gacha-main">
      {!banner || !rates ? <div className={styles.waiting}>
        {failed ? <p className="sub" role="alert">{TEXT.failed} <button type="button" className="ghost btn-sm" onClick={() => void load()}>{TEXT.retry}</button></p>
          : <p className="sub" role="status">{simulator && now ? TEXT.none : TEXT.loading}</p>}
      </div> : <div className="gacha-layout">
        <nav className={`gacha-banner-sidebar ${styles.side}`} aria-label={TEXT.banners}>
          <div className={styles.list}>
            {groups.map(([title, list], group) => !!list.length && [
              <h2 key={title}>{title}</h2>,
              ...list.map(({ entry, up }) => {
                const status = statusOf(entry, server, now), live = status === 'live', current = entry === banner.entry;
                return <button key={entry.id} type="button" className={`gacha-banner-sidebar-item${current ? ' active' : ''}`} aria-pressed={current} title={entry.name} onClick={() => setSelected(entry.id)}>
                  <ContentImg alreadyPinned src={entry.cover ? artAt(entry.cover, 640) : items[up].image} alt="" width={640} height={360}
                    className="gacha-banner-sidebar-bg" data-strip={wideCover(entry) || undefined} data-item={!entry.cover || undefined} />
                  <span className={`${live ? 'badge-live ' : 'label-tag '}gacha-banner-sidebar-live-badge`}>{live ? TEXT.live : status === 'ended' ? TEXT.over : TEXT.soon}</span>
                  <span className="gacha-banner-sidebar-text">
                    <span className="gacha-banner-sidebar-name">{items[up].name}</span>
                    <span className="gacha-banner-sidebar-date">{ending(entry, server, now)}</span>
                  </span>
                </button>;
              }),
              group === 0 && !announced && <p key="next" className="hint">{TEXT.noNext}</p>,
            ])}
          </div>
        </nav>

        <div className="gacha-main-col">
          <section className="op-section gacha-featured-section">
            <h2>{banner.entry.name} <span className="gacha-banner-date">({banner.entry.kind})</span></h2>
            {banner.entry.cover && <a className={`lift ${styles.art}`} href={banner.entry.cover} target="_blank" rel="noreferrer" aria-label={TEXT.openArt(banner.entry.name)}>
              <ContentImg key={banner.entry.id} alreadyPinned src={artAt(banner.entry.cover, 1600)} alt=""
                width={banner.entry.coverWidth || 1600} height={banner.entry.coverHeight || 900}
                data-strip={wideCover(banner.entry) || undefined} className={styles.cover} />
            </a>}
            <p className={`sub ${styles.when}`}><strong>{ending(banner.entry, server, now)}</strong>{dated(banner.entry, server, now) && ` · ${when(banner.entry, server, now)}`}</p>
            <div className="gacha-banner-actions">
              <button type="button" className="ghost btn-sm" onClick={() => { setSelected(banner.entry.id); setShowDetails(true); }}>{TEXT.details}</button>
              {banner.entry.notice && <a className="ghost btn-sm" href={banner.entry.notice} target="_blank" rel="noopener noreferrer">{TEXT.notice} <ExternalLinkIcon /></a>}
            </div>
          </section>

          <section className="op-section">
            <Stats banner={banner} session={session} name={name} />
            <div className="gacha-stats-rates">
              <div className={`gacha-rarity-stats ${styles.rates}`} role="group" aria-label={TEXT.rates}>
                {RANKS.map(([stars, key]) => <div className="gacha-rarity-stat" key={key}>
                  <span className="gacha-rarity-label"><Rarity n={stars} /> <small>({percent(rates[key])})</small></span>
                  <strong className="gacha-rarity-count">{session.history.filter(({ rarity }) => rarity === stars).length}</strong>
                </div>)}
              </div>
              <div className="gacha-pull-actions">
                <button type="button" className="gacha-action gacha-action-reset" onClick={() => keep({ session: newSession(), pulls: [] })}>{TEXT.reset}</button>
                {banner.headhunting ? <>
                  <button type="button" className="gacha-action gacha-action-single" aria-label={TEXT.one} onClick={() => keep(headhunt(banner, session, 1))}>x1</button>
                  <button type="button" className="gacha-action gacha-action-ten" aria-label={TEXT.ten} onClick={() => keep(headhunt(banner, session, 10))}>x10</button>
                </> : <button type="button" className="gacha-action gacha-action-ten" aria-label={TEXT.issue} onClick={() => keep(openIssue(banner, session))}>x10</button>}
              </div>
            </div>
            <Rewards banner={banner} session={session} name={name} free={() => keep(urgentRecruitment(banner, session))} />
          </section>

          <div ref={floor.ref}>
            <section className="op-section">
              <h2>{banner.issue ? TEXT.latestIssue : TEXT.latest}</h2>
              <div className="gacha-pull-grid">
                {latest.length ? latest.map((pull, i) => <PullTile key={`${session.history.length}-${i}`} pull={pull} item={items[pull.id]} className="lift" order={i} />)
                  : Array.from({ length: 10 }, (_, i) => <span key={i} className="gacha-pull-tile rarity-frame gacha-pull-tile-empty" aria-hidden="true" />)}
              </div>
              {!latest.length && <p className="visually-hidden">{TEXT.noPulls}</p>}
            </section>
            <section className="op-section gacha-roster-section">
              <h2>{TEXT.featured(!!banner.issue)}</h2>
              <div className="gacha-featured-row"><Chip item={items[banner.up]} share={banner.upShare} count={owned(banner.up)} /></div>
              <h3 style={{ marginTop: 16, marginBottom: 8 }}>{TEXT.others(!!banner.issue)}</h3>
              <div className="gacha-featured-row">
                {banner.six.filter(id => id !== banner.up).map(id => <Chip key={id} item={items[id]} share={shareOf(banner, id)} count={owned(id)} />)}
              </div>
            </section>
            <section className="op-section">
              <div className="gacha-history-head">
                <button type="button" className="ghost gacha-history-toggle" aria-expanded={showHistory && session.history.length > 0} disabled={!session.history.length} onClick={() => setShowHistory(open => !open)}>
                  <span className="gacha-history-arrow" aria-hidden="true">▸</span> {TEXT.history}{session.history.length > 0 && ` (${session.history.length})`}
                </button>
                <button type="button" className="ghost btn-sm" disabled={!session.history.length} title={TEXT.csvTitle}
                  onClick={() => downloadBlob(new Blob([historyCsv(banner, items, session.history)], { type: 'text/csv;charset=utf-8' }), historyCsvFilename(banner.entry.name))}>{TEXT.csv}</button>
              </div>
              {showHistory && session.history.length > 0 && <History key={banner.entry.id} history={session.history} items={items} unit={banner.issue ? 'Issue' : 'Pull'} />}
            </section>
            {floor.spacer}
          </div>
        </div>
      </div>}
    </main>
    {showDetails && banner && <Details banner={banner} items={items} close={() => setShowDetails(false)} />}
  </>;
}
