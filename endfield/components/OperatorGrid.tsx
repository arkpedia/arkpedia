import type { RefObject } from 'react';
import GameArt from './GameArt';
import CatalogueLink from '@/components/ui/CatalogueLink';
import { gridArrows } from '@/lib/ui/gridArrows';
import { formatStat, matchedSkill, operatorPath, statNames, stats, type OperatorSummary } from '../lib/operators';
import { siteHref } from '../lib/siteHref';
import GameCard from './GameCard';
import styles from './Operators.module.css';

/** The operators' tiles, on the roster and beside a weapon (pages/weapons/operators.tsx). */
export default function OperatorGrid({ operators, q, sort, grid, className = '' }: {
  operators: OperatorSummary[];
  /** The search, so a tile found by a skill's name opens on that skill. */
  q: string;
  sort: string;
  grid?: RefObject<HTMLDivElement | null>;
  className?: string;
}) {
  const sortStat = stats.find(key => key === sort);
  return <div className={`grid roster-grid ${className}`} ref={grid}>
    {operators.map((op, index) => {
      const match = matchedSkill(op, q);
      const href = siteHref(operatorPath(op.name) + (match ? `?skill=${match.kind}` : ''));
      return <CatalogueLink key={op.id} href={href} className={`card roster-card rise-in ${styles.tile}`} onKeyDown={event => gridArrows(event, index)}>
        <GameCard name={op.name} rarity={op.rarity} kind="profession" word={op.profession} element={op.element}>
          <GameArt src={op.image} alt="" width={150} height={210} />
        </GameCard>
        {sortStat && <p className="hint">{statNames[sortStat]} {formatStat(op.stats[sortStat])}</p>}
        {match && <p className="hint">{match.name}</p>}
      </CatalogueLink>;
    })}
  </div>;
}
