import type { RefObject } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import RosterPlate from '@/components/ui/RosterPlate';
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
          <RosterPlate name={op.name} word={op.profession}
            glyph={hasGameIcon('profession', op.profession) ? <GameIcon kind="profession" value={op.profession} /> : undefined}
            note={(sortStat || match) && <>
              {sortStat && <p className="hint">{statNames[sortStat]} {formatStat(op.stats[sortStat])}</p>}
              {match && <p className="hint">{match.name}</p>}
            </>}>
            <p className="hint roster-class-branch"><Rarity n={rarityLevel(op.rarity)} />
              <span className={styles.fact}><GameIcon kind="element" value={op.element} />{op.element}</span>
            </p>
          </RosterPlate>
        </div>
      </CatalogueLink>;
    })}
  </div>;
}
