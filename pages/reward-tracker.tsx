import SegmentedControl from '@/components/ui/SegmentedControl';
import PageMeta from '@/components/layout/PageMeta';
import { welfarePriority, welfareRecommendationOrder, WELFARE_GUIDE } from '@/lib/pulls/welfarePriority';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { currentRegionalFreeRewards, regionalFreeRewards, type RegionalSchedules } from '@/lib/time/regional';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { remainingSanity } from '@/lib/pulls/rewardOverview';
import { remainingBacklog } from '@/lib/pulls/pulls';
import type { GetStaticProps } from 'next';
import type { ContentRelease } from '@/lib/content/types';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataLink from '@/components/account/DataLink';
import Image from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import { PastRewards } from '@/components/pulls/PastRewards';
import { withContentPage } from '@/lib/content/server';
import { formatNumber, formatOneDecimal } from '@/lib/pulls/format';
import { fillFromDeployment, ORUNDUM_PER_ORIGINITE, ORUNDUM_PER_PULL, type BacklogSources } from '@/lib/pulls/pulls';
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
import s from '@/styles/reward-tracker/RewardTracker.module.css';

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

const STAGE_FILTERS: { kind: StageKind; label: string }[] = [
  { kind: 'challenge', label: 'Exclude Challenge Mode' },
  { kind: 'h', label: 'Exclude H stages' },
  { kind: 'adverse', label: 'Exclude Adverse Environment' },
  { kind: 's', label: 'Exclude S stages' },
];

/* Short labels in the tile; full names for a screen reader, and so the tile's "All" is never
   taken for the reward lists' own "All" status filter. */
const PARADOX_CHOICES: { value: ParadoxExclusion; label: string; ariaLabel: string }[] = [
  { value: 'all', label: 'All', ariaLabel: 'All Paradox Simulations' },
  { value: 'unowned', label: 'Not owned', ariaLabel: 'Paradox Simulations of operators not owned' },
  { value: 'below-e2', label: 'Below Elite 2', ariaLabel: 'Paradox Simulations of operators below Elite 2' },
];

const NO_ROWS: ReadonlyMap<string, LockedReason> = new Map();

interface Props {
  /** The release's back catalogue (lib/pulls/sources.ts), as /pulls carries it. */
  backlogSources: BacklogSources;
  freeRewards?: FreeReward[];
  rewardIcons?: Record<string, string>;
  now: number;
  __contentRelease?: ContentRelease;
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
}

export default function FreeOpPage({ backlogSources, freeRewards: globalFreeRewards = [], rewardIcons = {}, now }: Props) {
  const { server, schedule } = useRegionalTime();
  const freeRewards = regionalFreeRewards(globalFreeRewards, schedule, server);
  const clock = useReaderClock(now, { tickMs: 1000, onFocus: true });
  const [viewQuery, setView] = useQueryState('view', 'stages');
  const view = viewQuery === 'free' ? 'free' : 'stages';
  const viewHold = useSwitchHold('reward-tracker');
  const [excluded, setExcluded, paradox, setParadox] = useRewardFilters();
  const past = usePastRewards(backlogSources, excluded, paradox);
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
  const excludedSummary = [
    excluded.size ? `${formatNumber(leftOut)} ${leftOut === 1 ? 'stage' : 'stages'} left out, ${formatNumber(leftOut)} OP.` : '',
    paradox === null ? '' : !paradoxOut.known ? 'Import your account to leave out Paradox Simulations by operator.'
      : `${formatNumber(paradoxOut.count)} Paradox ${paradoxOut.count === 1 ? 'Simulation' : 'Simulations'} left out, ${formatNumber(paradoxOut.orundum)} Orundum.`,
  ].filter(Boolean).join(' ') || 'Every stage counts.';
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
      <PageMeta title="Reward Tracker" description="Every free operator, Originite Prime and reward still waiting for you in Arknights, ticked off as you claim them." path="/free-op" />
      <PageHeader eyebrow="Rhodes Island // Reward Tracker" title="Reward Tracker"
        sub="Track first clears, free rewards and the pulls still waiting for you."
        actions={<><DataLink /><Link prefetch={false} href="/pull-planner" className="ghost btn-sm">Pull Planner</Link><InfoPopover label="About Reward Tracker"><p>Your first-clear and permanent reward completion is shared with the Pull Planner. Mark rewards as claimed below, or use Import / export to fill completion from your account.</p></InfoPopover></>} />
      <main className="free-op-page">
        <section className={`op-section panel free-op-overview ${s.overview}`} aria-labelledby="free-op-left">
          <div className={`free-op-heading ${s.headingRow}`}>
            <h2 id="free-op-left">Still to claim</h2>
            <label className="check"><input type="checkbox" checked={presentation} onChange={event => { setPresentation(event.target.checked); setDemoKeys(new Set()); setDemoEvents(new Set()); setDemoAnnihilation(false); }} />Fully uncompleted view</label>
          </div>
          {presentation && <p className="hint free-op-demo-note">Presentation view. Your saved completion stays unchanged.</p>}
          <dl className={s.summaryGrid}>
            <div className={s.kpiTile}><Image src="/material-icons/Originite%20Prime.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Originite Prime</dt><dd className={s.kpiValue}>{formatNumber(originitePrime)}</dd></div>
            <div className={s.kpiTile}><Image src="/material-icons/Orundum.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Orundum (OP unconverted)</dt><dd className={s.kpiValue}>{formatNumber(orundum)}</dd></div>
            <div className={s.kpiTile}><Image src="/material-icons/Orundum.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Orundum (OP converted)</dt><dd className={s.kpiValue}>{formatNumber(orundumConverted)}</dd></div>
            <div className={s.kpiTile}><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Headhunting permits</dt><dd className={s.kpiValue}>{formatNumber(permits)}</dd></div>
            <div className={`${s.kpiTile} ${s.kpiTotal}`}><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Pulls (OP unconverted)</dt><dd className={s.kpiValue}>{formatOneDecimal(pullsUnconverted)}</dd></div>
            <div className={`${s.kpiTile} ${s.kpiTotal}`}><Image src="/material-icons/Headhunting%20Permit.webp" alt="" width={44} height={44} /><dt className={s.kpiLabel}>Pulls (OP converted)</dt><dd className={s.kpiValue}>{formatOneDecimal(pulls)}</dd></div>
          </dl>
          <div className={s.sanityBar}>
            <span className={s.sanityLead}>
              <Image src="/stat-icons/sanity.webp" alt="" width={20} height={20} className={s.sanityIcon} />
              <span>Remaining sanity:</span>
              <strong className={s.sanityValue}>{sanity === null ? 'Unavailable for some stages' : formatNumber(sanity)}</strong>
            </span>
            <p className={s.sanityNote}>One successful clear per unfinished stage; excludes retries, farming and unlock costs. Pull totals include headhunting permits.</p>
          </div>
          {/* Always the same lines, whatever is on, each short enough for one line on a phone: a
              toggle changes numbers, never the height. */}
          <fieldset className={`free-op-filters ${s.filters}`}>
            <legend className={s.filterLegend}>Stage exclusions <InfoPopover label="About stage exclusions"><p>Leave out stage types you cannot clear yet. The totals and unclaimed stage lists update together; your completion marks stay saved.</p></InfoPopover></legend>
            <div className="free-op-stage-choices">{STAGE_FILTERS.map(({ kind, label }) => <label key={kind} className={`check free-op-stage-choice ${s.stageChoice}`}><input type="checkbox" checked={excluded.has(kind)} onChange={event => setExcluded(kind, event.target.checked)} />{label}</label>)}</div>
            {/* Its narrowing choice is always drawn, only disabled while the box is off: turning
                it on changes what is chosen, never the height. */}
            <div className={`free-op-stage-choice free-op-paradox-choice ${s.paradoxChoice}`}>
              <label className="check free-op-paradox-toggle"><input type="checkbox" checked={paradox !== null} onChange={event => setParadox(event.target.checked ? 'all' : null)} />Exclude Paradox Simulations</label>
              <SegmentedControl label="Which Paradox Simulations to exclude" value={paradox ?? 'all'} onChange={setParadox}
                options={PARADOX_CHOICES.map(choice => ({ ...choice, disabled: paradox === null }))} />
            </div>
          </fieldset>
          <p className={`hint free-op-excluded ${s.excludedNote}`} aria-live="polite">{excludedSummary}</p>
          <div ref={welfareRef} className={`free-op-welfare ${s.welfareSection}`}>
            <div className={`free-op-heading ${s.welfareHead}`}><div className={s.welfareTitleGroup}><h3>Welfare operators</h3><a className={s.welfareGuide} href={WELFARE_GUIDE} target="_blank" rel="noopener noreferrer">kukkikaze’s welfare recommendations · +3 highest, +0 lowest <span aria-hidden="true">↗</span></a></div>
              <SegmentedControl label="Welfare order" value={welfareOrder} onChange={setWelfareOrder} options={[{ value: 'recommended', label: 'Recommended' }, { value: 'availability', label: 'Availability' }]} /></div>
            {welfareOrder === 'availability' && <p className={s.welfareSupportCopy}>Running events ending soon come first, then permanent Record Restoration rewards. Your event unlocks and required stars are not checked here.</p>}
            {operators.length
              ? <ul className="free-op-welfare-list" aria-label="Welfare operators to claim">{operators.map(({ reward, operator }) =>
                  <WelfareCard key={`${reward.id}:${operator.id}`} reward={reward} operator={operator} icon={rewardIcons[operator.id]} priority={welfarePriority(operator.name)} server={server} now={clock} onPreview={setPreview} />)}</ul>
              : <p className="hint free-op-welfare-empty">No welfare operator to claim right now.</p>}

          </div>
        </section>
        <StickyControls><Tabs label="Reward type" id="free-reward-type" value={view} onChange={value => { viewHold.capture(); setView(value); }} options={[{ value: 'stages', label: 'Stage rewards' }, { value: 'free', label: 'Free rewards' }]} /></StickyControls>
        <div ref={viewHold.ref} style={viewHold.style}>
        {view === 'stages' ? <div {...tabPanelProps('free-reward-type', 'stages')}><PastRewards backlog={presentation ? demo.backlog : past.counting} dropped={presentation ? demo.dropped : past.dropped} doneKeys={presentation ? demoKeys : past.doneKeys} doneEvents={presentation ? demoEvents : past.doneEvents} annihilationDone={presentation ? demoAnnihilation : past.annihilationDone}
          onKeys={presentation ? setDemoKeys : past.onKeys} onEvents={presentation ? setDemoEvents : past.onEvents} onAnnihilation={presentation ? setDemoAnnihilation : past.onAnnihilation} imported={presentation ? null : past.imported} cleared={presentation ? null : past.cleared} operatorBuilds={presentation ? undefined : past.account?.operatorBuilds} layout="page" />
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
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/free-op', async () => {
  const { readBundledBacklogSources } = await import('@/lib/pulls/sources');
  const { default: free } = await import('@/data/free-rewards.json');
  const { freeRewardIcons } = await import('@/lib/pulls/rewardIcons');
  const rewards = allFreeRewards(free);
  return { props: { backlogSources: await readBundledBacklogSources(), freeRewards: rewards, rewardIcons: freeRewardIcons(rewards) } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { readBundledBacklogSources } = await import('@/lib/pulls/sources');
    const { default: free } = await import('@/data/free-rewards.json');
    const { rewardTrackerArt } = await import('@/lib/pulls/rewardIcons');
    const { withWelfareEventLinks } = await import('@/lib/pulls/freeRewards');
    const { loadAllEventYears } = await import('@/lib/events/loadEventsData');
    const freeRewards = withWelfareEventLinks(currentRegionalFreeRewards(props.freeRewards ?? allFreeRewards(free), props.__contentTables?.['regional-schedules'], props.now), loadAllEventYears() as { name: string }[]);
    return { ...props, freeRewards, ...rewardTrackerArt(freeRewards, props.rewardIcons, props.__contentRelease), backlogSources: fillFromDeployment(props.backlogSources, await readBundledBacklogSources()) };
  },
});
