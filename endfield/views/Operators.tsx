import { useRef } from 'react';
import OperatorGrid from '../components/OperatorGrid';
import RecordFilters from '../components/RecordFilters';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useGridFlip } from '@/lib/ui/useGridFlip';
import type { OperatorsProps } from '../lib/pageData';
import { defaults, operatorSorts, roster } from '../lib/operators';

export default function Operators({ operators }: OperatorsProps) {
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('endfield-roster');
  const filtered = roster(operators, filters);
  /* A filter or sort the reader picks slides the cards that stay on screen to their new places
     (lib/ui/useGridFlip): the roster is short enough that most stay. Not the search, which
     reorders on every key. */
  const grid = useRef<HTMLDivElement>(null);
  useGridFlip(grid, JSON.stringify({ ...filters, q: '' }));
  return <>
    <PageMeta title="Operators" path="/endfield/operators"
      description="Every Arknights: Endfield operator by rarity, class, element, weapon and role, with their stats at level 90." />
    <PageHeader slim eyebrow="Endfield Industries // Personnel" title="Operators" stickyActions actions={
      <RecordFilters subject="Operator" hold={hold} filters={filters} update={update} sorts={operatorSorts} groups={[
        { key: 'rarity', label: 'Rarity', values: [...new Set(operators.map(op => String(op.rarity)))].sort().reverse() },
        { key: 'class', label: 'Class', values: [...new Set(operators.map(op => op.profession))].sort() },
        { key: 'element', label: 'Element', values: [...new Set(operators.map(op => op.element))].sort() },
        { key: 'type', label: 'Weapon type', values: [...new Set(operators.map(op => op.type).filter(Boolean))].sort(), dropdown: true },
        { key: 'role', label: 'Role', values: [...new Set(operators.flatMap(op => op.tags))].sort(), dropdown: true },
      ]} />
    } />
    <main id="main">
      <div ref={hold.ref} style={hold.style}>
        <span className="visually-hidden" role="status">{filtered.length} matching operators</span>
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching operators</h2>
          <button className="ghost" type="button" onClick={() => update(defaults)}>Clear search and filters</button>
        </div> : <OperatorGrid operators={filtered} q={filters.q} sort={filters.sort} grid={grid} />}
      </div>
    </main>
  </>;
}
