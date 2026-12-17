import type { RefObject } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { gridArrows } from '@/lib/ui/gridArrows';
import { formatStat, matchedSkill, operatorPath, statNames, stats, type OperatorSummary } from '../lib/operators';
import GameIcon, { hasGameIcon } from './GameIcon';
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
      const href = operatorPath(op.name) + (match ? `?skill=${match.kind}` : '');
      return <CatalogueLink key={op.id} href={href} className={`card roster-card rise-in ${styles.tile}`} onKeyDown={event => gridArrows(event, index)}>
        <div className={`avatar tier-${op.rarity}`}>
          <ContentImg alreadyPinned src={op.image} alt="" width={200} height={200} />
          {/* The class mark (styles/operators/roster.css), only where the class has a glyph:
              an empty plate would say nothing. The facts row keeps the class in words. */}
          {hasGameIcon('profession', op.profession) && <span className="roster-class-mark" aria-hidden="true">
            <GameIcon kind="profession" value={op.profession} />
            <span className="roster-class-mark-label">{op.profession}</span>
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
  </div>;
}
