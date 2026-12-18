import dynamic from 'next/dynamic';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import type { Profile } from '@/lib/dps/calculator';
import type { EnemyContent } from '@/lib/enemies/enemyTypes';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { TrendsOperator } from '@/lib/trends/metrics';
import EnemyTrends from './EnemyTrends';
import { TRENDS_TEXT } from './strings';
import css from './Trends.module.css';

function OperatorLoading({ error, retry }: { error?: Error | null; retry?: () => void }) {
  const t = useSiteText(TRENDS_TEXT);
  return <p role="status">{error
    ? <button type="button" className="ghost btn-sm" onClick={retry}>{t('operators.error.retryProfiles')}</button>
    : t('operators.status.loadingProfiles')}</p>;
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
      {view === 'operators' ? <OperatorTrends operators={operators} reviewed={reviewed} now={now} />
        : <EnemyTrends contents={enemyContents} />}
    </div>
  </main>;
}
