import DataLink from '@/components/account/DataLink';
import InfoPopover from '@/components/ui/InfoPopover';
import { paradoxAvailability, stageRewardSanity } from '@/lib/pulls/rewardOverview';
import type { Roster } from '@/lib/planner/roster';
import { RewardAmount } from './RewardAmount';
import Image from '@/components/content/ContentImage';
import DoneStamp, { useStampArrival } from '@/components/ui/DoneStamp';
import { usePressed } from '@/lib/ui/usePressed';
import { useLayoutEffect, useRef, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import type { BacklogSources } from '@/lib/pulls/pulls';
import { formatDayMonthYear, formatNumber } from '@/lib/pulls/format';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';
import { OfficialStoryTitlesProvider, useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';

type Show = 'all' | 'unclaimed' | 'claimed';
const SHOW = ['all', 'unclaimed', 'claimed'] as const;

interface Item { id: string; name: string; amount: number; stages?: string[]; stageCodes?: string[]; certs?: number; operatorId?: string; unlock?: { elite: number; level: number } }

/**
 * The Past events popup's contents (pages/pull-planner.tsx): what is left of the back catalogue,
 * group by group, each item a tick the reader can always change. An import ticks them once
 * (the page's ticksFrom); after that they are the reader's, for an import that has aged or a
 * what-if. `backlog` is what each unticked item still pays (unclaimedBacklog: what the import
 * left of it); `cleared` is the import's cleared stages, which name the stages left when an
 * item is opened. Whether any of it counts toward the forecast is the Include checkbox on
 * the frame that opens this. `dropped` is how many stages of each chapter and event the
 * Reward Tracker's toggles left out (excludeStageKinds), already gone from `backlog`: an item
 * they leave nothing of is no longer still to claim, so Unclaimed does not list it.
 */
/** Chapter titles come from the game's own story titles in the reader's language. */
export function PastRewards(props: Parameters<typeof PastRewardsList>[0]) {
  return <OfficialStoryTitlesProvider><PastRewardsList {...props} /></OfficialStoryTitlesProvider>;
}

/** A Paradox Simulation's operator, as the game's square portrait: a box that keeps its place
 *  without one, and stays empty rather than show a broken image. The row names the operator. */
function ParadoxPortrait({ src }: { src: string | undefined }) {
  const [failed, setFailed] = useState(false);
  return <span className="pulls-past-portrait" aria-hidden="true">{src && !failed && <Image src={src} width={32} height={32} alt="" onError={() => setFailed(true)} />}</span>;
}

function PastRewardsList({ backlog, dropped, doneKeys, doneEvents, annihilationDone, onKeys, onEvents, onAnnihilation, imported, cleared, operatorBuilds, operatorIcons, layout }: {
  backlog: BacklogSources;
  dropped: Readonly<Record<string, number>>;
  doneKeys: Set<string>; doneEvents: Set<string>; annihilationDone: boolean;
  onKeys: (keys: Set<string>) => void; onEvents: (keys: Set<string>) => void; onAnnihilation: (done: boolean) => void;
  imported: { at: string } | null;
  cleared: ReadonlySet<string> | null;
  /** 'popup': the Pull Planner's dialog, one group open at a time in a scrolling body. 'page':
   *  the Reward Tracker, every group a section of the page. */
  layout: 'popup' | 'page';
  operatorBuilds?: Roster;
  /** The Paradox Simulations' operator portraits by operator id, on the page (lib/pulls/rewardIcons.ts). */
  operatorIcons?: Readonly<Record<string, string>>;
}) {
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(PULLS_TEXT);
  const storyTitles = useOfficialStoryTitles();
  const chapterName = (c: BacklogSources['chapters'][number]) => {
    const episode = /^Episode (\d+)$/.exec(c.label);
    const label = episode ? text('past.chapter.episode', { number: Number(episode[1]) }) : c.label === 'Prologue' ? text('past.chapter.prologue') : c.label;
    return `${label} · ${storyTitles.group(c.id) ?? c.name}`;
  };
  const locale = useSiteLocale();
  const [open, setOpen] = useState('story');
  const [category, setCategory] = useState('story');
  const [limits, setLimits] = useState<Record<string, number>>({});
  /* With an import the list opens on what is left to claim, without one on everything (there
     is nothing ticked to hide yet). The account loads after the first paint, so the default
     follows it until the reader picks a filter; their pick then stays. */
  const [picked, setPicked] = useState<Show | null>(null);
  const show: Show = picked ?? (imported ? 'unclaimed' : 'all');
  const [detail, setDetail] = useState<string | null>(null);
  /* `unit`: what the group pays, the resource its amounts are counted in. */
  const groups: { id: string; name: string; unit: 'op' | 'orundum'; items: Item[] }[] = [
    { id: 'story', name: text('past.group.story'), unit: 'op', items: backlog.chapters.map((c) => ({ id: c.id, name: chapterName(c), amount: c.op, stages: c.stages, stageCodes: c.stageCodes })) },
    // By release date, oldest first, as the chapters and the Annihilation maps are listed.
    { id: 'events', name: text('past.group.events'), unit: 'op', items: [...backlog.playable].sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'))
      .map((e) => ({ id: e.id, name: e.name, amount: e.op, stages: e.stages, stageCodes: e.stageCodes })) },
    { id: 'annihilation', name: text('past.group.annihilation'), unit: 'orundum', items: backlog.annihilation },
    { id: 'resources', name: text('past.group.resources'), unit: 'op', items: backlog.resources },
    { id: 'paradox', name: text('past.group.paradox'), unit: 'orundum', items: [...(backlog.paradox ?? [])].sort((a, b) => Number(paradoxAvailability(b, operatorBuilds).ready === true) - Number(paradoxAvailability(a, operatorBuilds).ready === true) || a.name.localeCompare(b.name)) },
  ];
  const complete = (group: string, id: string) => group === 'events' ? doneEvents.has(id) : group === 'annihilation' && annihilationDone || group === 'resources' && doneKeys.has('daily') || doneKeys.has(id);
  const [pressed, press] = usePressed();
  const setCompleted = (group: typeof groups[number], ids: string[], done: boolean) => {
    const next = new Set(group.id === 'events' ? doneEvents : doneKeys);
    // Expand old all-or-nothing saves only when the user edits this category.
    if (group.id === 'annihilation' && annihilationDone) { group.items.forEach((item) => next.add(item.id)); onAnnihilation(false); }
    if (group.id === 'resources' && next.has('daily')) { group.items.forEach((item) => next.add(item.id)); next.delete('daily'); }
    ids.forEach((id) => (done ? next.add(id) : next.delete(id)));
    (group.id === 'events' ? onEvents : onKeys)(next);
    press();
  };
  const leftOut = (item: Item) => !item.amount && !!dropped[item.id];
  const shown = (group: string, item: Item) => show === 'all' || (show === 'claimed' ? complete(group, item.id) : !complete(group, item.id) && !leftOut(item));
  /* What opening an item says: every stage claimed, or the ones left by their codes. Without
     an import, or for a stage list the release does not name, its whole list. */
  const stagesLeft = (group: string, item: Item) => {
    if (complete(group, item.id)) return <p className="hint pulls-past-detail">{text('past.stages.claimed')}</p>;
    /* How many more stages the reader's stage filters leave out, said after the list when any. */
    const skipped = dropped[item.id] ?? 0;
    if (leftOut(item)) return <p className="hint pulls-past-detail">{skipped ? text('past.stages.onlyLeftOutMore', { skipped }) : text('past.stages.onlyLeftOut')}</p>;
    const codes = item.stageCodes;
    if (!item.stages || !codes || codes.length !== item.stages.length) return <p className="hint pulls-past-detail">{text('past.stages.unlisted')}</p>;
    const left = cleared ? codes.filter((_, index) => !cleared.has(item.stages![index])) : codes;
    if (cleared && !left.length) return <p className="hint pulls-past-detail">{text('past.stages.allCleared')}</p>;
    const values = { count: left.length, stages: left.join(', '), skipped };
    return <p className="hint pulls-past-detail">{cleared
      ? (skipped ? text('past.stages.notClearedMore', values) : text('past.stages.notCleared', values))
      : (skipped ? text('past.stages.opStagesMore', values) : text('past.stages.opStages', values))}</p>;
  };
  /* A Paradox Simulation's requirement (paradoxAvailability), after whether it is claimed or ready. */
  const paradoxNote = (availability: ReturnType<typeof paradoxAvailability>, done: boolean) => {
    const requirement = !availability.unlock ? text('past.paradox.unknown')
      : text(availability.owned ? 'past.paradox.requires' : 'past.paradox.notOwned', availability.unlock);
    return done ? text('past.paradox.claimed', { requirement }) : availability.ready === true ? text('past.paradox.ready', { requirement }) : requirement;
  };
  /* On the page, opening an item adds a line and closing it takes the line away: the list holds
     the tallest height it has had, so closing one never shortens the page under the reader
     (the Anti-Page Jump rule). A new filter starts afresh; the reader is at the filter then. */
  const rootRef = useRef<HTMLDivElement>(null);
  const floor = useRef(0);
  /* A new filter, the reader's or the default once the import loads, measures afresh: a floor
     kept from All would leave Unclaimed's list a page of empty space. Measured here, not left
     to the observer below: a filter that lists the same rows changes no size, so it never
     fires, and the next press (All claimed) would shorten the page. */
  useLayoutEffect(() => {
    const root = rootRef.current;
    floor.current = 0;
    if (!root) return;
    root.style.minHeight = '';
    if (layout !== 'page') return;
    floor.current = root.offsetHeight;
    root.style.minHeight = `${floor.current}px`;
  }, [show, category, layout]);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (layout !== 'page' || !root) return;
    const observer = new ResizeObserver(() => {
      if (root.offsetHeight > floor.current) { floor.current = root.offsetHeight; root.style.minHeight = `${floor.current}px`; }
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [layout]);
  const left = (group: typeof groups[number]) => text(group.unit === 'op' ? 'past.leftOp' : 'past.leftOrundum', { amount: formatNumber(group.items.reduce((n, item) => n + (complete(group.id, item.id) ? 0 : item.amount), 0)) });
  const body = (group: typeof groups[number]) => {
    const items = group.items.filter((item) => shown(group.id, item));
    const staged = group.id === 'story' || group.id === 'events';
    // An empty Unclaimed list is not always a finished one: the reader's stage filters may hide what is left.
    const claimed = group.items.every((item) => complete(group.id, item.id));
    return <>
      <div className="pulls-eventlist-acts"><button type="button" className="ghost btn-sm" onClick={() => setCompleted(group, group.items.map((item) => item.id), true)}>{text('claims.all')}</button><button type="button" className="ghost btn-sm" onClick={() => setCompleted(group, group.items.map((item) => item.id), false)}>{text('claims.none')}</button></div>
      {show === 'claimed'
        ? !items.length && <p className="hint pulls-past-empty">{text('past.noneClaimed')}</p>
        : <AllClaimed done={!items.length} stamped={show === 'unclaimed' && group.items.length > 0 && claimed} pressed={pressed} text={text(claimed ? 'past.allClaimed' : 'past.stages.onlyLeftOut')} stamp={text('past.stamp')} />}
      {/* One row each: the tick (the .check primitive), and for a chapter or event a button
          that names the stages left. */}
      <ul className="pulls-past-list" aria-label={text('claims.listLabel', { group: group.name })}>{items.slice(0, limits[group.id] ?? 30).map((item) => {
        const key = `${group.id}:${item.id}`;
        const done = complete(group.id, item.id);
        const sanity = group.unit === 'op' ? stageRewardSanity(item.stages ?? (group.id === 'resources' ? [item.id.slice(item.id.indexOf(':') + 1)] : undefined), backlog.stageSanity, cleared) : null;
        const availability = group.id === 'paradox' ? paradoxAvailability(item, operatorBuilds) : null;
        return <li key={item.id} className={`pulls-past-row${done ? ' on' : ''}${availability?.ready === false && !done ? ' is-locked' : ''}`}>
          <label className="check pulls-past-check"><input type="checkbox" checked={done} onChange={(event) => setCompleted(group, [item.id], event.target.checked)} /><span className="visually-hidden">{text('claims.itemLabel', { name: item.name })}</span></label>
          {staged
            ? <button type="button" className="btn-bare pulls-past-name" aria-expanded={detail === key} onClick={() => setDetail(detail === key ? null : key)}>{officialNames.operator(item.name) ?? officialNames.eventName(item.name)}</button>
            : availability && operatorIcons
              ? <span className="pulls-past-name pulls-past-paradox"><ParadoxPortrait key={item.operatorId} src={item.operatorId ? operatorIcons[item.operatorId] : undefined} />
                  <span>{officialNames.operator(item.name) ?? officialNames.eventName(item.name)}<small className="pulls-paradox-requirement">{paradoxNote(availability, done)}</small></span></span>
              : <span className="pulls-past-name">{officialNames.operator(item.name) ?? officialNames.eventName(item.name)}{availability && <small className="pulls-paradox-requirement">{paradoxNote(availability, done)}</small>}</span>}
          <span className="pulls-past-amount">{done ? '✓' : item.certs && !item.amount ? layout === 'page' ? <CertAmount count={item.certs} label={text('past.certs', { count: item.certs })} /> : text('past.certs', { count: item.certs }) : <>
            {layout === 'page' ? <RewardAmount iconOnly resource={group.unit} amount={item.amount} /> : text(group.unit === 'op' ? 'past.amountOp' : 'past.amountOrundum', { amount: formatNumber(item.amount) })}
            {layout === 'page' && group.unit === 'op' && (sanity === null ? <small title={text('past.sanityMissing')}>{text('past.sanityUnknown')}</small> : <RewardAmount iconOnly resource="sanity" amount={sanity} />)}
          </>}</span>
          {staged && detail === key && stagesLeft(group.id, item)}
        </li>;
      })}</ul>
      <LoadOnScroll shown={Math.min(limits[group.id] ?? 30, items.length)} total={items.length} onMore={() => setLimits(value => ({ ...value, [group.id]: (value[group.id] ?? 30) + 30 }))} />
    </>;
  };
  return <div ref={rootRef} className={layout === 'page' ? 'pulls-past-page' : 'pulls-past-body'}>
    <div className="pulls-past-tools">
    <SegmentedControl label={text('past.show')} value={show} options={SHOW.map(value => ({ value, label: text(`show.${value}`) }))} onChange={setPicked} />
    <InfoPopover label={text('past.about')}><p>{imported ? text('past.aboutImported', { date: formatDayMonthYear(imported.at.slice(0, 10), locale) }) : text('past.aboutManual')}</p><DataLink /></InfoPopover>
    </div>
    {layout === 'page' && <Tabs label={text('past.category')} id="first-clear-category" value={category} onChange={setCategory} options={groups.map(group => ({ value: group.id, label: group.name }))} />}
    {groups.filter(group => layout !== 'page' || group.id === category).map((group) => layout === 'page'
      ? <section key={group.id} className="op-section pulls-past-section" {...tabPanelProps('first-clear-category', group.id)}>
          <h2 id={`past-${group.id}`}>{group.name} <span className="hint pulls-note">{left(group)}</span></h2>
          {body(group)}
        </section>
      : <details className="pulls-disclosure" key={group.id} open={open === group.id}>
          <summary onClick={(event) => { event.preventDefault(); setOpen((previous) => (previous === group.id ? '' : group.id)); }}>{group.name}<span className="hint pulls-note">{left(group)}</span></summary>
          {body(group)}
        </details>)}
  </div>;
}

/** The line an empty list shows, with the stamp once everything in it is claimed. Mounted with
 *  its list, so ticking the last reward lands the stamp and opening an empty list only shows it. */
function AllClaimed({ done, stamped, pressed, text, stamp }: { done: boolean; stamped: boolean; pressed: boolean; text: string; stamp: string }) {
  const arrive = useStampArrival(done && stamped, pressed);
  if (!done) return null;
  return <p className="hint pulls-past-empty pulls-past-claimed">{stamped && <DoneStamp arrive={arrive}>{stamp}</DoneStamp>}{text}</p>;
}

/** An Annihilation's yellow certificates, as the page's other amounts are: the game's icon and the
 *  number, its words for a screen reader and the pointer. Yellow certs are Distinction Certificates. */
function CertAmount({ count, label }: { count: number; label: string }) {
  return <span className="pulls-reward-amount" title={label}>
    <Image src="/material-icons/Distinction%20Certificate.webp" width={24} height={24} alt="" />
    <span aria-hidden="true">{formatNumber(count)}</span><span className="visually-hidden">{label}</span>
  </span>;
}
