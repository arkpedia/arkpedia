import SegmentedControl from '@/components/ui/SegmentedControl';
import PageMeta from '@/components/layout/PageMeta';
import { welfarePriority, welfareRecommendationOrder, WELFARE_GUIDE } from '@/lib/pulls/welfarePriority';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { currentRegionalFreeRewards, regionalFreeRewards, withLightRegionalTable, type RegionalSchedules } from '@/lib/time/regional';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { remainingSanity } from '@/lib/pulls/rewardOverview';
import { remainingBacklog } from '@/lib/pulls/pulls';
import type { ContentRelease } from '@/lib/content/types';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataLink from '@/components/account/DataLink';
import Image from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import { PastRewards } from '@/components/pulls/PastRewards';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { packPageProps } from '@/lib/content/pageRows';
import { packRegionalPage } from '@/lib/time/regionalPage';
import { packBacklogPage, restoreRewardPage } from '@/lib/pulls/backlogPageRows';
import { formatNumber, formatOneDecimal } from '@/lib/pulls/format';
import { fillFromDeployment, ORUNDUM_PER_ORIGINITE, ORUNDUM_PER_PULL } from '@/lib/pulls/pulls';
import { restoreTrackerBacklog, trackerBacklogData, type TrackerBacklog } from '@/lib/pulls/backlogPageData';
import { usePastRewards } from '@/lib/pulls/usePastRewards';
import { PAST_PROGRESS_UNREAD } from '@/lib/pulls/pastProgress';
import FreeRewards from '@/components/pulls/FreeRewards';
import { allFreeRewards, freeOperatorsToClaim, freeRewardsForAccount, freeRewardTotals, importClaimedBeginner, rosterClaimedWelfare, rosterOperatorIds, type FreeReward, type LockedReason } from '@/lib/pulls/freeRewards';
import { excludeStageKinds, type StageKind } from '@/lib/pulls/stageKinds';
import { excludedParadox, type ParadoxExclusion } from '@/lib/pulls/paradoxExclusion';
import { useRewardFilters } from '@/lib/pulls/rewardTrackerFilters';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import { FreeOperatorPreview, WelfareCard } from '@/components/pulls/FreeOperator';
import { useReaderClock } from '@/lib/time/readerClock';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import StickyControls from '@/components/ui/StickyControls';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from '@/components/pulls/strings';

/*
 * The Reward Tracker (the Planner menu): every first-clear reward the game still owes the
 * reader -- the main story's and the playable events' Originite Prime, the resource stages',
 * and Annihilation's Orundum -- as its own page, the way the Skin Planner is the Pull
 * Planner's skin section on its own. The ticks are the ones the Pull Planner's Past events
 * popup shows (lib/pulls/usePastRewards.ts): one list, two places to keep it.
 *
 * The stage toggles leave the kinds of hard stage a reader cannot clear out of the totals and
 * the Unclaimed lists (lib/pulls/stageKinds.ts); each is off until the reader turns it on, and
 * kept in this browser (lib/pulls/rewardTrackerFilters.ts). The welfare operators are the ones
 * still obtainable now (lib/pulls/freeRewards.ts obtainableWelfare): Record Restoration's, and
 * an open event's own. An imported roster ticks every welfare row of an operator it holds
 * (rosterClaimedWelfare), while it holds it; and every beginner row its save records as
 * received (importClaimedBeginner). Those rows show locked.
 */

/* Each toggle's label is `tracker.exclude.<kind>`. */
const STAGE_FILTERS: readonly StageKind[] = ['challenge', 'h', 'adverse', 's'];

/* Short labels in the tile (`tracker.paradox.<value>`); full names for a screen reader
   (`….aria`), and so the tile's "All" is never taken for the reward lists' own "All" status filter. */
const PARADOX_CHOICES: readonly ParadoxExclusion[] = ['all', 'unowned', 'below-e2'];

const NO_ROWS: ReadonlyMap<string, LockedReason> = new Map();

interface Props {
  /** The release's back catalogue (lib/pulls/sources.ts), as /pulls carries it. */
  backlogSources: TrackerBacklog;
  freeRewards?: FreeReward[];
  rewardIcons?: Record<string, string>;
  /** Each Paradox Simulation's operator portrait by operator id (lib/pulls/rewardIcons.ts). */
  paradoxIcons?: Record<string, string>;
  now: number;
  __contentRelease?: ContentRelease;
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
}

export default function FreeOpPage({ backlogSources, freeRewards: globalFreeRewards = [], rewardIcons = {}, paradoxIcons, now }: Props) {
  const text = useSiteText(PULLS_TEXT);
  const { server, schedule } = useRegionalTime();
  const freeRewards = regionalFreeRewards(globalFreeRewards, schedule, server);
  const clock = useReaderClock(now, { tickMs: 1000, onFocus: true });
  const [viewQuery, setView] = useQueryState('view', 'stages');
  const view = viewQuery === 'free' ? 'free' : 'stages';
  const viewHold = useSwitchHold('reward-tracker');
  const [excluded, setExcluded, paradox, setParadox] = useRewardFilters();
  const backlog = useMemo(() => restoreTrackerBacklog(backlogSources, globalFreeRewards), [backlogSources, globalFreeRewards]);
  const past = usePastRewards(backlog, excluded, paradox);
  const [presentation, setPresentation] = useState(false);
  const [demoKeys, setDemoKeys] = useState(new Set<string>());
  const [demoEvents, setDemoEvents] = useState(new Set<string>());
  const [demoAnnihilation, setDemoAnnihilation] = useState(false);
  /* The presentation view counts everything uncleared, its stage filters still applied. */
  const demo = useMemo(() => {
    const staged = excludeStageKinds({ ...past.backlog, freeRewards: past.backlog.freeRewards?.map(reward => ({ ...reward, claimUnknown: false })) }, excluded, null);
    const out = excludedParadox(staged.backlog.paradox, paradox, past.account?.operatorBuilds);
    return out.size ? { ...staged, backlog: { ...staged.backlog, paradox: staged.backlog.paradox?.filter(stage => !out.has(stage.id)) } } : staged;
  }, [past.backlog, excluded, paradox, past.account]);
  const remaining = presentation ? remainingBacklog(demo.backlog, demoEvents, demoKeys, demoAnnihilation) : past.remaining;
  const leftOut = presentation
    ? [...demo.backlog.chapters.filter(c => !demoKeys.has(c.id)), ...demo.backlog.playable.filter(e => !demoEvents.has(e.id))].reduce((sum, item) => sum + (demo.dropped[item.id] ?? 0), 0)
    : past.leftOut;
  const eligible = freeRewardsForAccount(freeRewards, presentation ? null : past.account);
  const roster = useMemo(() => rosterOperatorIds(past.account), [past.account]);
  const locked = useMemo(() => new Map<string, LockedReason>([...[...rosterClaimedWelfare(eligible, roster)].map(id => [id, 'roster'] as const),
    ...importClaimedBeginner(eligible, past.account?.rewardClaims)]), [eligible, roster, past.account]);
  const keys = useMemo(() => presentation ? demoKeys : locked.size ? new Set([...past.doneKeys, ...locked.keys()]) : past.doneKeys, [presentation, demoKeys, locked, past.doneKeys]);
  /* A locked tick is the import's, not a mark to store: a change elsewhere keeps it out of the saved keys. */
  const onFreeKeys = presentation ? setDemoKeys : (next: Set<string>) => past.onKeys(new Set([...next].filter(key => !locked.has(key) || past.doneKeys.has(key))));
  const timed = freeRewardTotals(eligible.filter(reward => !reward.forecast), keys, clock);
  const originitePrime = remaining.originitePrime + timed.op;
  const orundum = remaining.orundum - remaining.originitePrime * ORUNDUM_PER_ORIGINITE + timed.orundum;
  const permits = remaining.permits + timed.permits;
  const orundumConverted = originitePrime * ORUNDUM_PER_ORIGINITE + orundum;
  const pullsUnconverted = orundum / ORUNDUM_PER_PULL + permits;
  const sanity = remainingSanity(presentation ? demo.backlog : past.counting, presentation ? demoKeys : past.doneKeys, presentation ? demoEvents : past.doneEvents, presentation ? demoAnnihilation : past.annihilationDone, presentation ? null : past.cleared);

  const pulls = (originitePrime * ORUNDUM_PER_ORIGINITE + orundum) / ORUNDUM_PER_PULL + permits;
  /* What the exclusions took out, in one line: the stages' Originite, then the Paradox Simulations'
     Orundum, or why the roster choices cannot be judged yet. */
  const paradoxOut = presentation ? (() => {
    const kept = new Set(demo.backlog.paradox?.map(stage => stage.id));
    const out = (past.backlog.paradox ?? []).filter(stage => !kept.has(stage.id));
    return { count: out.length, orundum: out.reduce((sum, stage) => sum + stage.amount, 0), known: past.paradoxLeftOut.known };
  })() : past.paradoxLeftOut;
  /* `excluded.stages`, then the Paradox Simulations' part: left out, or unknown without an import. */
  const summaryValues = { stages: leftOut, stagesShown: formatNumber(leftOut), paradox: paradoxOut.count, paradoxShown: formatNumber(paradoxOut.count), orundum: formatNumber(paradoxOut.orundum) };
  const paradoxPart = paradox === null ? null : paradoxOut.known ? 'Paradox' : 'ParadoxUnknown';
  const excludedSummary = excluded.size
    ? text(paradoxPart === 'Paradox' ? 'tracker.excluded.stagesParadox' : paradoxPart === 'ParadoxUnknown' ? 'tracker.excluded.stagesParadoxUnknown' : 'tracker.excluded.stages', summaryValues)
    : paradoxPart === 'Paradox' ? text('tracker.excluded.paradox', summaryValues) : paradoxPart === 'ParadoxUnknown' ? text('tracker.excluded.paradoxUnknown') : text('tracker.excluded.none');
  const [welfareOrder, setWelfareOrder] = useState<'recommended' | 'availability'>('recommended');
  const operators = freeOperatorsToClaim(eligible, keys, clock);
  if (welfareOrder === 'recommended') operators.sort((a, b) => welfareRecommendationOrder(a.operator.name) - welfareRecommendationOrder(b.operator.name));
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  /* Ticking a welfare operator in Free rewards, below, takes its row out of this list: the
     list holds the tallest height it has had, so the page never shortens under the reader
     (the Anti-Page Jump rule). The floor starts again whenever what the list is read from
     settles: the saved progress loads, or an import's claims are applied. Kept from the first
     paint, it was the height with every welfare operator listed, before those trimmed it, and
     the panel stayed that tall over one card (2026-10-21). */
  const welfareRef = useRef<HTMLDivElement>(null);
  const welfareBasis = `${presentation}|${past.progress === PAST_PROGRESS_UNREAD}|${past.account?.importedAt ?? ''}|${past.imported?.at ?? ''}`;
  useLayoutEffect(() => {
    const list = welfareRef.current;
    if (!list) return;
    list.style.minHeight = '';
    let floor = 0;
    const observer = new ResizeObserver(() => { const height = list.getBoundingClientRect().height; if (height > floor) { floor = height; list.style.minHeight = `${floor}px`; } });
    observer.observe(list);
    return () => observer.disconnect();
  }, [welfareBasis]);
  return (
    <>
      <PageMeta title={text('tracker.title')} description={text('tracker.description')} path="/free-op" />
      <PageHeader eyebrow={text('tracker.eyebrow')} title={text('tracker.title')}
        sub={text('tracker.sub')}
        actions={<><DataLink /><Link prefetch={false} href="/pull-planner" className="ghost btn-sm">{text('page.title')}</Link><InfoPopover label={text('tracker.about')}><p>{text('tracker.aboutText')}</p></InfoPopover></>} />
      <main className="free-op-page">
        <section className="op-section panel free-op-overview" aria-labelledby="free-op-left">
          <div className="free-op-heading">
            <h2 id="free-op-left">{text('tracker.left')}</h2>
            <label className="check"><input type="checkbox" checked={presentation} onChange={event => { setPresentation(event.target.checked); setDemoKeys(new Set()); setDemoEvents(new Set()); setDemoAnnihilation(false); }} />{text('tracker.presentation')}</label>
          </div>
          {presentation && <p className="hint free-op-demo-note">{text('tracker.presentationNote')}</p>}
          <dl className="free-op-summary">
            <div><Image src="/material-icons/Originite%20Prime.webp" alt="" width={48} height={48} /><dt>{text('wallet.originite')}</dt><dd>{formatNumber(originitePrime)}</dd></div>
            <div><Image src="/material-icons/Orundum.webp" alt="" width={48} height={48} /><dt>{text('tracker.orundumUnconverted')}</dt><dd>{formatNumber(orundum)}</dd></div>
            <div><Image src="/material-icons/Orundum.webp" alt="" width={48} height={48} /><dt>{text('tracker.orundumConverted')}</dt><dd>{formatNumber(orundumConverted)}</dd></div>
            <div><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={48} height={48} /><dt>{text('tracker.permits')}</dt><dd>{formatNumber(permits)}</dd></div>
            <div className="free-op-pull-total"><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={48} height={48} /><dt>{text('tracker.pullsUnconverted')}</dt><dd>{formatOneDecimal(pullsUnconverted)}</dd></div>
            <div className="free-op-pull-total"><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={48} height={48} /><dt>{text('tracker.pullsConverted')}</dt><dd>{formatOneDecimal(pulls)}</dd></div>
          </dl>
          {/* A strip of its own under the totals: the sanity they take, with the game's icon, then
              what it counts. */}
          <div className="free-op-sanity">
            <span className="free-op-sanity-lead">
              <Image src="/stat-icons/sanity.webp" alt="" width={20} height={20} />
              <span>{text('tracker.sanityLabel')}</span>
              <strong>{sanity === null ? text('tracker.sanityUnavailable') : formatNumber(sanity)}</strong>
            </span>
            <p>{text('tracker.sanityNote')}</p>
          </div>
          {/* Always the same lines, whatever is on, each short enough for one line on a phone: a
              toggle changes numbers, never the height. */}
          <fieldset className="free-op-filters">
            <legend>{text('tracker.exclusions')} <InfoPopover label={text('tracker.exclusionsAbout')}><p>{text('tracker.exclusionsText')}</p></InfoPopover></legend>
            <div className="free-op-stage-choices">{STAGE_FILTERS.map(kind => <label key={kind} className="check free-op-stage-choice"><input type="checkbox" checked={excluded.has(kind)} onChange={event => setExcluded(kind, event.target.checked)} />{text(`tracker.exclude.${kind}`)}</label>)}</div>
            {/* Its narrowing choice is always drawn, only disabled while the box is off: turning
                it on changes what is chosen, never the height. */}
            <div className="free-op-stage-choice free-op-paradox-choice">
              <label className="check free-op-paradox-toggle"><input type="checkbox" checked={paradox !== null} onChange={event => setParadox(event.target.checked ? 'all' : null)} />{text('tracker.exclude.paradox')}</label>
              <SegmentedControl label={text('tracker.paradoxWhich')} value={paradox ?? 'all'} onChange={setParadox}
                options={PARADOX_CHOICES.map(value => ({ value, label: text(`tracker.paradox.${value}`), ariaLabel: text(`tracker.paradox.${value}.aria`), disabled: paradox === null }))} />
            </div>
          </fieldset>
          <p className="hint free-op-excluded" aria-live="polite">{excludedSummary}</p>
          <div ref={welfareRef} className="free-op-welfare">
            <div className="free-op-heading"><div><h3>{text('group.welfare')}</h3><a className="free-op-welfare-guide" href={WELFARE_GUIDE} target="_blank" rel="noopener noreferrer">{text('tracker.welfareGuide')} <span aria-hidden="true">↗</span></a></div>
              <SegmentedControl label={text('tracker.welfareOrder')} value={welfareOrder} onChange={setWelfareOrder} options={[{ value: 'recommended', label: text('tracker.orderRecommended') }, { value: 'availability', label: text('tracker.orderAvailability') }]} /></div>
            {welfareOrder === 'availability' && <p className="support-copy">{text('tracker.availabilityNote')}</p>}
            {operators.length
              ? <ul className="free-op-welfare-list" aria-label={text('tracker.welfareList')}>{operators.map(({ reward, operator }) =>
                  <WelfareCard key={`${reward.id}:${operator.id}`} reward={reward} operator={operator} icon={rewardIcons[operator.id]} priority={welfarePriority(operator.name)} server={server} now={clock} onPreview={setPreview} />)}</ul>
              : <p className="hint free-op-welfare-empty">{text('tracker.welfareNone')}</p>}

          </div>
        </section>
        <StickyControls><Tabs label={text('tracker.rewardType')} id="free-reward-type" value={view} onChange={value => { viewHold.capture(); setView(value); }} options={[{ value: 'stages', label: text('tracker.stageRewards') }, { value: 'free', label: text('free.title') }]} /></StickyControls>
        <div ref={viewHold.ref} style={viewHold.style}>
        {view === 'stages' ? <div {...tabPanelProps('free-reward-type', 'stages')}><PastRewards backlog={presentation ? demo.backlog : past.counting} dropped={presentation ? demo.dropped : past.dropped} doneKeys={presentation ? demoKeys : past.doneKeys} doneEvents={presentation ? demoEvents : past.doneEvents} annihilationDone={presentation ? demoAnnihilation : past.annihilationDone}
          onKeys={presentation ? setDemoKeys : past.onKeys} onEvents={presentation ? setDemoEvents : past.onEvents} onAnnihilation={presentation ? setDemoAnnihilation : past.onAnnihilation} imported={presentation ? null : past.imported} cleared={presentation ? null : past.cleared} operatorBuilds={presentation ? undefined : past.account?.operatorBuilds} operatorIcons={paradoxIcons ?? {}} layout="page" />
        </div> : <div {...tabPanelProps('free-reward-type', 'free')}><FreeRewards icons={rewardIcons} rewards={eligible} done={keys} locked={presentation ? NO_ROWS : locked} onKeys={onFreeKeys} now={clock} server={server} /></div>}
        </div>
      </main>
      {preview && <FreeOperatorPreview key={preview.name} item={preview} onClose={closePreview} nativeModal />}
    </>
  );
}

/* bundledWhenUnpublished: no release before this has /free-op, and on Vercel there is no data/
   to build it from. The builder reads the deployed back catalogue, including the first-clear
   table shipped as a static asset. finalize fills what an older release lacks, as /pulls does. */
FreeOpPage.restorePageProps = restoreRewardPage;

export const getStaticProps = withPageTransport(withContentPage<Props>('/free-op', async () => {
  const { readBundledBacklogSources } = await import('@/lib/pulls/sources');
  const free = await (await import('@/lib/pulls/freeRewardCatalogue')).readFreeRewardCatalogue();
  const { freeRewardIcons } = await import('@/lib/pulls/rewardIcons');
  const rewards = allFreeRewards(free);
  return { props: { backlogSources: await readBundledBacklogSources(), freeRewards: rewards, rewardIcons: freeRewardIcons(rewards) } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { readBundledBacklogSources } = await import('@/lib/pulls/sources');
    const { readFreeRewardCatalogue } = await import('@/lib/pulls/freeRewardCatalogue');
    const { rewardTrackerArt, paradoxPortraits } = await import('@/lib/pulls/rewardIcons');
    const { withWelfareEventLinks } = await import('@/lib/pulls/freeRewards');
    const { loadAllEventYears } = await import('@/lib/events/loadEventsData');
    // Decide availability against the complete release first. A reward closed on
    // Global may still be open elsewhere when the reader switches servers.
    const catalogue = props.freeRewards ?? allFreeRewards(await readFreeRewardCatalogue());
    const current = currentRegionalFreeRewards(catalogue, props.__contentTables?.['regional-schedules'], props.now);
    const freeRewards = withWelfareEventLinks(current, loadAllEventYears() as { name: string }[]);
    const backlogSources = fillFromDeployment(props.backlogSources, await readBundledBacklogSources());
    return withLightRegionalTable({
      ...props, freeRewards, ...rewardTrackerArt(freeRewards, props.rewardIcons, props.__contentRelease),
      backlogSources: trackerBacklogData(backlogSources, freeRewards), paradoxIcons: await paradoxPortraits(backlogSources.paradox),
    }, { rewardIds: freeRewards.map(reward => reward.id) });
  },
}), props => packPageProps(packBacklogPage(packRegionalPage(props)), ['freeRewards']));
