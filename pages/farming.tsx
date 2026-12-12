import { useRegionalTime } from '@/lib/time/useRegionalTime';
import PageMeta from '@/components/layout/PageMeta';
import { useReaderClock } from '@/lib/time/readerClock';
import { withContentPage } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import FarmingSourceChip from '@/components/farming/FarmingSourceChip';
import type { FarmingSources } from '@/lib/farming/farmingSources';
import Image from '@/components/content/ContentImage';
import { useMemo, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { FARMING_TEXT } from '@/components/farming/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';

/** The legend's stage kinds, in its order. */
const LEGEND = ['eventActive', 'efficient', 'focused', 'alternative'] as const;
import { FarmingMaterial, FarmingStage, FarmingTier } from '@/lib/farming/farmingTypes';
import { useReleaseTable } from '@/lib/content/context';
import ItemName from '@/components/content/ItemName';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { getFarmingWindows } from '@/lib/schedule/materialCountdown';
import { resolveEventStoreCountdown, resolveMaterialCountdowns, type FarmingWindows, type MaterialCountdown } from '@/lib/schedule/countdownWindows';

interface Props {
  /** The event windows; "NOW" and "N days" are worked out at render from `now`. */
  windows?: FarmingWindows;
  /** Releases exported before `windows`: the countdowns as they stood at that export. */
  countdowns?: Record<string, MaterialCountdown>;
  eventStoreCountdown?: MaterialCountdown | null;
  /** The request's clock (contentPageClock), shared by the server render and hydration. */
  now: number;
  sources?: FarmingSources;
}

export default function FarmingPage({ windows: globalWindows, countdowns: exportedCountdowns, eventStoreCountdown: exportedEventStoreCountdown, now: requestNow, sources = {} }: Props) {
  const t = useSiteText(FARMING_TEXT);
  const { server, schedule } = useRegionalTime();
  const now = useReaderClock(requestNow, { tickMs: 1000, onFocus: true });
  const windows = useMemo(() => {
    if (server === 'en' || !globalWindows) return globalWindows;
    // Global's rows one to one: the server's window where it has one, else Global's (lib/time/regional.ts).
    const project = (rows: FarmingWindows['eventStore'], shop: boolean) => rows.map(row => {
      const time = row.event ? schedule?.events?.[row.event] : undefined;
      return time ? { ...row, start: Date.parse(time.startAt), end: Date.parse(shop ? time.shopEndAt ?? time.endAt : time.endAt) } : row;
    });
    return { eventStore: project(globalWindows.eventStore, true), materials: Object.fromEntries(Object.entries(globalWindows.materials).map(([key, rows]) => [key, project(rows, false)])) } as FarmingWindows;
  }, [globalWindows, server, schedule]);
  /* Each tier opens and closes on its own, and Tier 3 -- the one worth reading -- is
     open in the server's HTML. This was one exclusive accordion opened by a 650ms
     timer: the timer moved everything under Tier 3 down 450-1350px after the page had
     painted, and opening Tier 2 closed Tier 3 above it, which moved Tier 2's header
     412px up the screen under the reader's finger (GE-01). */
  const [openTiers, setOpenTiers] = useState<ReadonlySet<1 | 2 | 3>>(() => new Set([3]));
  const toggleTier = (n: 1 | 2 | 3) => setOpenTiers((current) => {
    const next = new Set(current);
    if (next.has(n)) next.delete(n); else next.add(n);
    return next;
  });
  /* Closing Tier 3 while reading Tier 1 at the bottom still shortens the page, so the
     accordion holds the reader's place through a collapse (the Anti-Page Jump rule). */
  const floor = useHeightFloor('farming');
  const countdownText = (countdown: MaterialCountdown) => countdown.span
    ? t(`countdown.${countdown.status === 'now' ? 'left' : 'in'}.${countdown.span.unit}`, { count: countdown.span.count })
    : countdown.text;
  const countdowns = useMemo(() => windows ? resolveMaterialCountdowns(windows, now) : exportedCountdowns ?? {}, [windows, exportedCountdowns, now]);
  const eventStoreCountdown = useMemo(() => windows ? resolveEventStoreCountdown(windows, now) : exportedEventStoreCountdown ?? null, [windows, exportedEventStoreCountdown, now]);

  // The guide itself is a game record: the release's data/farming-tiers.json, in props.
  const [tier1, tier2, tier3] = useReleaseTable<FarmingTier[]>('farming-tiers');
  const tiers = [
    { n: 3 as const, tier: tier3 },
    { n: 2 as const, tier: tier2 },
    { n: 1 as const, tier: tier1 },
  ];

  // The Azure Dream melding shops give randomized rewards.
  const hasRandomizedStore = eventStoreCountdown?.event === '[Side Story – Crossover] Thunder in the Azure Dream';

  function displayStagesFor(material: FarmingMaterial): FarmingStage[] {
    const stages = hasRandomizedStore ? material.stages.filter((s) => s.label !== 'Event Store') : material.stages;
    if (stages.some((s) => s.label === 'Event Store')) {
      if (!eventStoreCountdown) return stages;
      return stages.map((s) =>
        s.label === 'Event Store' ? { ...s, countdown: countdownText(eventStoreCountdown), active: eventStoreCountdown.status === 'now', event: eventStoreCountdown.event } : s
      );
    }
    const countdown = countdowns[material.name];
    if (countdown?.stageCode) {
      const extraStage: FarmingStage = { label: countdown.stageCode, kind: 'eventActive', countdown: countdownText(countdown), active: countdown.status === 'now', event: countdown.event };
      return [extraStage, ...stages];
    }
    return stages;
  }

  return (
    <>
      <PageMeta title={t('page.title')} description={t('page.description')} path="/farming" />

      <PageHeader title={t('page.title')} />

      <main>
        <div className="farming-legend farming-legend-top">
          <div className="farming-legend-grid">
            {LEGEND.map((kind) => (
              <p key={kind} className="farming-legend-item">
                {withSlots(t(`legend.${kind}`, { label: slot('label') }), { label: <span className={`farming-legend-label farming-kind-${kind}`}>{t(`legend.${kind}.label`)}</span> })}
              </p>
            ))}
          </div>
          <p className="hint farming-legend-credit">{withSlots(t('dropReports', { source: slot('source') }), { source: <a href="https://penguin-stats.io/" target="_blank" rel="noreferrer">{t('penguin')}</a> })}</p>
        </div>

        <div className="farming-accordion farming-table-enter" ref={floor.ref}>
          {tiers.map(({ n, tier }) => {
            const isOpen = openTiers.has(n);
            const materials = tier.materials.map(material => {
              const stages = displayStagesFor(material);
              const active = stages.find(stage => stage.active);
              return { material, stages, active };
            });
            const activeCount = materials.filter(row => row.active).length;
            const events = [...new Set(materials.map(row => row.active?.event).filter(Boolean))];
            const tile = ({ material, stages }: typeof materials[number]) => (
              <MaterialTile key={material.name} material={material} stages={stages} sources={sources} />
            );
            return (
              <section key={n} className={`farming-accordion-section${isOpen ? ' open' : ''}`}>
                <h2 className="section-title farming-accordion-title">
                  <button
                    type="button"
                    className="btn-bare farming-accordion-header"
                    aria-expanded={isOpen}
                    aria-controls={`farming-tier-${n}`}
                    onClick={() => toggleTier(n)}
                  >
                    <span>{t('tier', { n })}</span>
                    <span className="farming-accordion-meta" aria-hidden="true">
                      {activeCount > 0 && <span className="farming-tier-active">{t('tierActive', { count: activeCount })}</span>}
                      <span className="farming-tier-count">{t('tierMaterials', { count: tier.materials.length })}</span>
                      <span className="farming-accordion-arrow">{isOpen ? '▾' : '▸'}</span>
                    </span>
                  </button>
                </h2>

                <div id={`farming-tier-${n}`} inert={!isOpen} className={`farming-accordion-body-wrap${isOpen ? ' open' : ''}`}>
                  <div className="farming-accordion-body">
                    {events.map(event => {
                      if (!event) return null;
                      const source = sources[event];
                      return <div key={event} className="farming-event">
                        <div className="farming-event-source">
                          {source?.art && <Image src={source.art} alt="" width={640} height={205} sizes="(max-width: 900px) 100vw, 480px" />}
                          <strong>{source?.name ?? event}</strong>
                        </div>
                        <div className="farming-tile-grid farming-tile-grid-open">
                          {materials.filter(row => row.active?.event === event).map(tile)}
                        </div>
                      </div>;
                    })}
                    <div className={`farming-tile-grid farming-tile-grid-open${n === 3 ? ' farming-tile-grid-t3' : ''}`}>
                      {materials.filter(row => !row.active?.event).map(tile)}
                    </div>
                    {n <= 2 && <div className="farming-footnote">{t('footnote')}</div>}
                  </div>
                </div>
              </section>
            );
          })}
          {floor.spacer}
        </div>
      </main>
    </>
  );
}

function MaterialTile({ material, stages, sources }: { material: FarmingMaterial; stages: FarmingStage[]; sources: FarmingSources }) {
  const hasActive = stages.some((s) => s.active);
  const shown = useOfficialRecordNames().itemName(material.name);
  return (
    <div className={`farming-tile farming-tile-open${hasActive ? ' farming-tile-active' : ''}`} title={shown}>
      <Image src={material.icon} alt={shown} className="farming-material-icon farming-material-icon-open" width={96} height={96} quality={85} />
      <p className="farming-material-name-open"><ItemName name={material.name} /></p>
      <div className="farming-stage-chips">
        {stages.map((s, i) => (
          <span key={i} className="farming-stage-wrap">
            {s.countdown && (
              <span className={s.active ? 'farming-countdown farming-countdown-now' : 'farming-countdown'}>
                {s.countdown}
              </span>
            )}
            <FarmingSourceChip stage={s} source={sources[s.event || s.label]} />
          </span>
        ))}
      </div>
    </div>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/farming", async () => {
  return {
    props: {
      windows: getFarmingWindows((await import('@/data/event_materials.json')).default),
    },
  };
}, {
  finalize: async (props) => (await import('@/lib/farming/farmingSources')).finalizeFarmingSources(props),
  tables: {
    'farming-tiers': async () => (await import('@/data/farming-tiers.json')).default,
  },
});
