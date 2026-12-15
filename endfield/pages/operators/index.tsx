import Head from 'next/head';
import Link from 'next/link';
import { useRef } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import GameIcon, { hasGameIcon } from '../../components/GameIcon';
import RecordFilters from '../../components/RecordFilters';
import CatalogueLink from '@/components/ui/CatalogueLink';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useGridFlip } from '@/lib/ui/useGridFlip';
import { gridArrows } from '@/lib/ui/gridArrows';
import { readOperators } from '../../lib/catalogue';
import { readReference } from '../../lib/reference';
import {
  defaults, formatStat, matchedSkill, operatorPath, roster, statNames, stats, summary, type OperatorSummary,
} from '../../lib/operators';
import styles from '../../components/Operators.module.css';

export function getStaticProps() {
  const reference = readReference();
  return { props: { operators: readOperators().map(op => summary(op, reference?.operators[op.id])) } };
}

const sorts = [
  { value: 'rarity', label: 'Rarity' }, { value: 'name', label: 'Name' },
  ...stats.map(value => ({ value, label: statNames[value] })),
];

export default function Operators({ operators }: { operators: OperatorSummary[] }) {
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('endfield-roster');
  const filtered = roster(operators, filters);
  const sortStat = stats.find(key => key === filters.sort);
  /* A filter or sort the reader picks slides the cards that stay on screen to their new places
     (lib/ui/useGridFlip): the roster is short enough that most stay. Not the search, which
     reorders on every key. */
  const grid = useRef<HTMLDivElement>(null);
  useGridFlip(grid, JSON.stringify({ ...filters, q: '' }));
  return <>
    <Head><title>Operators | Endfield | Arkpedia</title></Head>
    {/* The lede: the live count, and under it the catalogue's other pages. The count's box is
        held at its widest (styles/operators/roster.css), so filtering never rewraps the lede. */}
    <PageHeader slim eyebrow="Endfield Industries // Personnel" title="Operators" sub={<>
      <span className="roster-lede-count">
        <span role="status">{filtered.length} {filtered.length === 1 ? 'operator' : 'operators'}</span>
        <span aria-hidden="true">{operators.length} operators</span>
      </span>
      <span className="roster-lede-links">
        {process.env.NEXT_PUBLIC_ENDFIELD_REFERENCE && <span><Link prefetch={false} href="/weapons">Weapons</Link></span>}
        <span><Link prefetch={false} href="/archive">Archive</Link></span>
      </span>
    </>} stickyActions actions={
      <RecordFilters subject="Operator" hold={hold} filters={filters} update={update} sorts={sorts} groups={[
        { key: 'rarity', label: 'Rarity', values: [...new Set(operators.map(op => String(op.rarity)))].sort().reverse() },
        { key: 'class', label: 'Class', values: [...new Set(operators.map(op => op.profession))].sort() },
        { key: 'element', label: 'Element', values: [...new Set(operators.map(op => op.element))].sort() },
        { key: 'type', label: 'Weapon type', values: [...new Set(operators.map(op => op.type).filter(Boolean))].sort(), dropdown: true },
        { key: 'role', label: 'Role', values: [...new Set(operators.flatMap(op => op.tags))].sort(), dropdown: true },
      ]} />
    } />
    <main id="main">
      <div ref={hold.ref} style={hold.style}>
        {!filtered.length ? <div className="waiting-box">
          <h2>No matching operators</h2>
          <button className="ghost" type="button" onClick={() => update(defaults)}>Clear search and filters</button>
        </div> : <div className="grid roster-grid" ref={grid}>
          {filtered.map((op, index) => {
            const match = matchedSkill(op, filters.q);
            const href = operatorPath(op.name) + (match ? `?skill=${match.kind}` : '');
            return <CatalogueLink key={op.id} href={href} className={`card roster-card ${styles.tile}`} onKeyDown={event => gridArrows(event, index)}>
              <div className={`avatar tier-${op.rarity}`}>
                <ContentImg alreadyPinned src={op.image} alt="" width={200} height={200} />
                {/* The class mark (styles/operators/roster.css), only where the class has a glyph:
                    an empty plate would say nothing. The facts row keeps the class in words. */}
                {hasGameIcon('profession', op.profession) && <span className="roster-class-mark">
                  <GameIcon kind="profession" value={op.profession} />
                  <span className="roster-class-mark-label" aria-hidden="true">{op.profession}</span>
                </span>}
              </div>
              <p className={`op-name ${styles.title}`}>{op.name}<Rarity n={rarityLevel(op.rarity)} /></p>
              <p className={`hint ${styles.facts}`}>
                <span className={styles.fact}><GameIcon kind="profession" value={op.profession} />{op.profession}</span>
                <span className={styles.fact}><GameIcon kind="element" value={op.element} />{op.element}</span>
              </p>
              {sortStat && <p className="hint">{statNames[sortStat]} {formatStat(op.stats[sortStat])}</p>}
              {match && <p className="hint">{match.name}</p>}
            </CatalogueLink>;
          })}
        </div>}
      </div>
    </main>
  </>;
}
