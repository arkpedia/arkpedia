import dynamic from 'next/dynamic';
import { createContext, useContext } from 'react';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { operatorRelease } from '@/lib/operators/operatorAvailability';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { effectiveRosterStat } from '@/lib/operators/rosterSort';
import { formatShortDate } from '@/lib/i18n/dateFormat';
import { SERVER_TIME } from '@/lib/time/servers.mjs';
import TrendChart from './TrendChart';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import type { Profile } from '@/lib/dps/calculator';
import type { EnemyContent } from '@/lib/enemies/enemyTypes';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import type { TrendsOperator } from '@/lib/trends/metrics';
import EnemyTrends from './EnemyTrends';
import { TRENDS_TEXT } from './strings';
import css from './Trends.module.css';

// Keep a real default plot in the HTML even if the calculator code never loads.
// The catalogue provides unmodified HP and release dates before builds arrive.
const Roster = createContext<{ operators: TrendsOperator[]; now: number }>({ operators: [], now: 0 });

function OperatorLoading({ error, retry }: { error?: Error | null; retry?: () => void }) {
  const t = useSiteText(TRENDS_TEXT);
  const labels = useSiteText(OPERATOR_TEXT);
  const { operators, now } = useContext(Roster);
  const locale = useSiteLocale();
  const month = (value: number) => formatShortDate(value, locale, { timeZone: SERVER_TIME.en.timeZone, precision: 'monthYear' });
  const points = operators.flatMap(operator => {
    const release = operatorRelease(operator);
    const hp = effectiveRosterStat(operator, 'hp');
    if (!release || release.estimated || release.at > now || hp === undefined) return [];
    return [{
      id: operator.name, name: operator.name, icon: getOperatorIconPath(operator),
      color: operator.rarity ? `var(--rarity-${operator.rarity})` : 'var(--text-dim)',
      x: release.dayStart, y: hp,
    }];
  });
  return <>
    <p role="status">{error
      ? <button type="button" className="ghost btn-sm" onClick={retry}>{t('operators.error.retryProfiles')}</button>
      : t('operators.status.loadingProfiles')}</p>
    {points.length > 0 && <div inert>
      {/* HP starts on a log scale, as the loaded chart plots it, so nothing jumps when it arrives. */}
      <TrendChart resetKey="roster" points={points} noun="operator" fittingBuilds dotsOnly={false} trend="off"
        x={{ label: labels('sort.releaseDate'), kind: 'date', format: month }}
        y={{ label: labels('sort.hp'), scale: 'log', format: value => value.toLocaleString('en-US') }}
        pinned={new Set()} fullscreen={false} fullscreenControl={null} onSelect={() => {}} onClear={() => {}} />
    </div>}
  </>;
}

// The operator charts use the same browser-only calculations as the DPS workspace.
const OperatorTrends = dynamic(() => import('@/components/trends/OperatorTrends'), {
  ssr: false, loading: OperatorLoading,
});

const views = ['operators', 'enemies'] as const;
type View = typeof views[number];
// An address without a view is the Operators view, so links shared before Enemies still open it.
const defaultQuery = { view: 'operators' };

export default function Trends({ operators, reviewed, now, enemyContents }: {
  operators: TrendsOperator[]; reviewed: Profile[]; now: number; enemyContents: EnemyContent[];
}) {
  const t = useSiteText(TRENDS_TEXT);
  const [query, update] = useQueryRecord(defaultQuery);
  const view: View = query.view === 'enemies' ? 'enemies' : 'operators';
  return <main>
    {/* Part of the tool's own controls: switching views keeps each view's selection. */}
    <div data-trends-selection>
      <Tabs className={css.views} label={t('view.label')} id="trends-view" value={view} onChange={view => update({ view })}
        options={views.map(value => ({ value, label: t(`view.${value}`) }))} />
    </div>
    {/* Keyed by view so the panel's entrance plays on each switch (styles/core/motion.css). */}
    <div key={view} data-trends-view {...tabPanelProps('trends-view', view)}>
      {view === 'operators' ? <Roster.Provider value={{ operators, now }}>
        <OperatorTrends operators={operators} reviewed={reviewed} now={now} />
      </Roster.Provider>
        : <EnemyTrends contents={enemyContents} />}
    </div>
  </main>;
}
