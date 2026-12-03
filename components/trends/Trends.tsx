import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import type { Profile } from '@/lib/dps/calculator';
import type { EnemyContent } from '@/lib/enemies/enemyTypes';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import type { TrendsOperator } from '@/lib/trends/metrics';
import EnemyTrends from './EnemyTrends';
import OperatorTrends from './OperatorTrends';
import css from './Trends.module.css';

const views = [{ value: 'operators', label: 'Operators' }, { value: 'enemies', label: 'Enemies' }] as const;
type View = typeof views[number]['value'];
// An address without a view is the Operators view, so links shared before Enemies still open it.
const defaultQuery = { view: 'operators' };

export default function Trends({ operators, reviewed, now, enemyContents }: {
  operators: TrendsOperator[]; reviewed: Profile[]; now: number; enemyContents: EnemyContent[];
}) {
  const [query, update] = useQueryRecord(defaultQuery);
  const view: View = query.view === 'enemies' ? 'enemies' : 'operators';
  return <main>
    {/* Part of the tool's own controls: switching views keeps each view's selection. */}
    <div data-trends-selection>
      <Tabs className={css.views} label="Trends view" id="trends-view" value={view} onChange={view => update({ view })} options={views} />
    </div>
    {/* Keyed by view so the panel's entrance plays on each switch (styles/core/motion.css). */}
    <div key={view} data-trends-view {...tabPanelProps('trends-view', view)}>
      {view === 'operators' ? <OperatorTrends operators={operators} reviewed={reviewed} now={now} />
        : <EnemyTrends contents={enemyContents} />}
    </div>
  </main>;
}
