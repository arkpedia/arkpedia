import { moveButtonFocus } from '@/lib/ui/moveButtonFocus';
import PollGate from '@/components/community/PollGate';
import { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import { withContentPage } from '@/lib/content/server';
import Image from '@/components/content/ContentImage';
import { useDeferredValue, useMemo, useState } from 'react';
import { getAllOperators } from '@/lib/operators/operators';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { StatsRow, POWER_VALUES } from '@/lib/results/types';
import { FINAL_STATS_ROWS, FINAL_HISTOGRAMS, FINAL_SUBMISSION_COUNT } from '@/lib/results/finalPollResults';
import PowerBoxPlot from '@/components/survey/PowerBoxPlot';
import PowerDistributionCurve from '@/components/survey/PowerDistributionCurve';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import ModalDialog from '@/components/ui/ModalDialog';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { POLLS_TEXT } from '@/components/community/strings';

interface Props {
  iconMap: Record<string, string>;
}

type ViewMode = 'compact' | 'detailed';
type SortKey = 'mean' | 'median' | 'range' | 'n';

/** The Detailed table's columns, in order. A sortable one is a real button in its
 *  header cell, so it is reached with Tab and pressed with Enter or Space, and the
 *  header states the order with aria-sort (GE-11: they were bare <th onClick>). */
const COLUMNS: { id: 'operator' | 'mean' | 'median' | 'quartiles' | 'range' | 'distribution' | 'n'; sort?: SortKey }[] = [
  { id: 'operator' },
  { id: 'mean', sort: 'mean' },
  { id: 'median', sort: 'median' },
  { id: 'quartiles' },
  { id: 'range', sort: 'range' },
  { id: 'distribution' },
  { id: 'n', sort: 'n' },
];

export default function PowerScale(props: Props) {
  return <PollGate id="power-scale">{() => <Results {...props}/>}</PollGate>;
}

function Results({ iconMap }: Props) {
  const officialNames = useOfficialRecordNames(), text = useSiteText(POLLS_TEXT);
  const rows = FINAL_STATS_ROWS;
  const histograms = FINAL_HISTOGRAMS;
  const submissionCount = FINAL_SUBMISSION_COUNT;
  const [mode, setMode] = useState<ViewMode>('compact');
  /* The control shows the press at once; the rows follow (a 430 ms press at 4x CPU, 2026-10-27). */
  const shownMode = useDeferredValue(mode);
  const [zoomedRow, setZoomedRow] = useState<StatsRow | null>(null);
  const [sortBy, setSortBy] = useState<SortKey | null>(null);

  const sortedRows = useMemo(() => {
    if (!sortBy) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const aVal = sortBy === 'range' ? a.q3 - a.q1 : sortBy === 'n' ? a.n : sortBy === 'median' ? a.median : a.mean;
      const bVal = sortBy === 'range' ? b.q3 - b.q1 : sortBy === 'n' ? b.n : sortBy === 'median' ? b.median : b.mean;
      return bVal - aVal; // highest to lowest
    });
    return copy;
  }, [rows, sortBy]);

  // Group operators into tier rows by their average, rounded to the nearest
  // 0.1. Rows with no operators are skipped entirely (read-only view, no
  // "add row" affordance needed here).
  const compactGroups = useMemo(() => {
    const groups: Record<string, StatsRow[]> = {};
    rows.forEach((r) => {
      const rounded = (Math.round(r.mean * 10) / 10).toFixed(1);
      const clamped = POWER_VALUES.includes(rounded)
        ? rounded
        : r.mean >= parseFloat(POWER_VALUES[0])
        ? POWER_VALUES[0]
        : POWER_VALUES[POWER_VALUES.length - 1];
      if (!groups[clamped]) groups[clamped] = [];
      groups[clamped].push(r);
    });
    return groups;
  }, [rows]);

  return (
    <>
      <PageMeta title={text('power.metaTitle')} description={text('power.metaDescription')} path="/results" />

      <PageHeader slim back={{href:'/polls',label:text('gate.back')}} title={text('power.title')} />

      <main className="results-page">
        <div className="results-toolbar">
          <p className="hint results-count">{text('power.submissions', { count: submissionCount })}</p>
          <SegmentedControl<ViewMode>
            label={text('power.view')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'compact', label: text('power.compact') },
              { value: 'detailed', label: text('page.detailed') },
            ]}
          />
        </div>

        {shownMode === 'compact' && (
          <div onKeyDown={moveButtonFocus}>
            {POWER_VALUES.map((value) => {
              const group = compactGroups[value];
              if (!group || group.length === 0) return null;
              return (
                <div key={value} className="tier-row">
                  <div className="tier-label">{value}</div>
                  <div className="tier-drop">
                    {group.map((r) => (
                      <button
                        key={r.operator_name}
                        type="button"
                        className="chip results-chip"
                        title={text('power.chip', { name: officialNames.operatorName(r.operator_name), mean: r.mean })}
                        onClick={() => setZoomedRow(r)}
                      >
                        <Image src={iconMap[r.operator_name]} alt="" width={72} height={72} />
                        <span>{officialNames.operatorName(r.operator_name)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {shownMode === 'detailed' && (
          /* The table is wider than a phone (543px of columns in a 342px frame),
             so it scrolls inside its own box under the site's drawn bar instead of
             widening the whole page to 567px (GE-02). */
          <div className="sidescroll stats-table-scroll" role="region" aria-label={text('power.table')} tabIndex={0}>
            <table className="stats-table">
              <thead>
                <tr>
                  {COLUMNS.map((column) => column.sort ? (
                    <th key={column.id} aria-sort={sortBy === column.sort ? 'descending' : 'none'}>
                      <button type="button" className="btn-bare stats-table-sort" onClick={() => setSortBy(column.sort ?? null)}>
                        {text(`power.column.${column.id}`)}
                        <span className="stats-table-sort-mark" aria-hidden="true">{sortBy === column.sort ? '▾' : '↕'}</span>
                      </button>
                    </th>
                  ) : (
                    <th key={column.id}>{text(`power.column.${column.id}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((r) => (
                  <tr key={r.operator_name}>
                    <td>
                      <Image src={iconMap[r.operator_name]} alt={officialNames.operatorName(r.operator_name)} width={28} height={28} />
                      {officialNames.operatorName(r.operator_name)}
                    </td>
                    <td>{r.mean}</td>
                    <td>{r.median}</td>
                    <td>{r.q1} - {r.q3}</td>
                    <td>{(r.q3 - r.q1).toFixed(1)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-bare stats-table-boxplot-btn"
                        onClick={() => setZoomedRow(r)}
                        title={text('power.zoom')}
                        aria-label={text('power.showDistribution', { name: officialNames.operatorName(r.operator_name) })}
                      >
                        <PowerBoxPlot row={r} width={130} height={34} showScaleEnds />
                      </button>
                    </td>
                    <td>{r.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {zoomedRow && (
        <ModalDialog className="boxplot-zoom-modal" ariaLabel={officialNames.operatorName(zoomedRow.operator_name)} onClose={() => setZoomedRow(null)}>
          <button type="button" className="back-btn" onClick={() => setZoomedRow(null)}>
            {text('power.back')}
          </button>
          <div className="boxplot-zoom-header">
            <Image src={iconMap[zoomedRow.operator_name]} alt={officialNames.operatorName(zoomedRow.operator_name)} width={48} height={48} />
            <div>
              <h2 style={{ margin: 0 }}>{officialNames.operatorName(zoomedRow.operator_name)}</h2>
              <p className="hint" style={{ margin: 0 }}>
                {text('power.summary', { count: zoomedRow.n, mean: zoomedRow.mean, median: zoomedRow.median })}
              </p>
            </div>
          </div>
          <h3 style={{ marginTop: 18, marginBottom: 6 }}>{text('power.boxPlot')}</h3>
          <PowerBoxPlot row={zoomedRow} width={560} height={86} showLabel={false} showGridlines />
          <h3 style={{ marginTop: 18, marginBottom: 6 }}>{text('power.distribution')}</h3>
          <PowerDistributionCurve histogram={histograms[zoomedRow.operator_name] || {}} width={560} height={176} showGridlines />
          <div className="boxplot-zoom-stats">
            <div>
              <span className="boxplot-zoom-stat-label">{text('power.stat.p5')}</span>
              <span className="boxplot-zoom-stat-value">{zoomedRow.p5}</span>
            </div>
            <div>
              <span className="boxplot-zoom-stat-label">{text('power.stat.q1')}</span>
              <span className="boxplot-zoom-stat-value">{zoomedRow.q1}</span>
            </div>
            <div>
              <span className="boxplot-zoom-stat-label">{text('power.stat.median')}</span>
              <span className="boxplot-zoom-stat-value">{zoomedRow.median}</span>
            </div>
            <div>
              <span className="boxplot-zoom-stat-label">{text('power.stat.q3')}</span>
              <span className="boxplot-zoom-stat-value">{zoomedRow.q3}</span>
            </div>
            <div>
              <span className="boxplot-zoom-stat-label">{text('power.stat.p95')}</span>
              <span className="boxplot-zoom-stat-value">{zoomedRow.p95}</span>
            </div>
          </div>
        </ModalDialog>
      )}
    </>
  );
}

/* From the content release like every other page with game data: the operator icons resolve
   against the release's asset pin, not the one this deploy's revisions.json carried. The poll
   results themselves are a closed survey, bundled on purpose (lib/results/finalPollResults.ts). */
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/results', async () => {
  const iconMap: Record<string, string> = {};
  for (const op of getAllOperators()) {
    iconMap[op.name] = getOperatorIconPath(op);
  }
  return { props: { iconMap } };
});
