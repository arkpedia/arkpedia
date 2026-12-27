import { ReactNode, useState } from 'react';
import type { Talent, TalentRow } from '@/lib/operators/operatorTypes';
import { talentDisplayName } from '@/lib/operators/operatorIconPaths';
import OperatorGameIcon from './OperatorGameIcon';
import { MeleeRedeploymentArea } from './OperatorRangeComparison';
import CombatText from './CombatText';
import { highlightStats } from '../ui/HighlightedText';
import styles from './OperatorPage.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

const eliteOf = (row: TalentRow) => Number(row.stage?.match(/\d+/)?.[0] ?? 0);
const potentialOf = (row: TalentRow) => Number(row.potential?.match(/\d+/)?.[0] ?? 1);

export default function OperatorTalents({ talents, elites, renderDetails, note, temporary }: {
  temporary?: boolean;
  talents: Talent[];
  note?: ReactNode;
  elites: number[];
  renderDetails: (talent: Talent, unlocked: boolean, index: number) => ReactNode;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  const hasBaseTalent = talents.some(talent => talent.rows.some(row => eliteOf(row) === 0));
  const promotions = [...new Set(elites.length ? elites : [0, ...talents.flatMap(t => t.rows.map(eliteOf))])]
    .filter(level => level !== 0 || hasBaseTalent)
    .sort((a, b) => a - b);
  const potentials = [...new Set([1, ...talents.flatMap(t => t.rows.map(potentialOf))])].sort((a, b) => a - b);
  const [elite, setElite] = useState(() => promotions[promotions.length - 1]);
  const [potential, setPotential] = useState(1);

  return <>
    <div className={styles.talentControls}>
      <h2>{text('section.talents')}</h2>
      <div className={styles.talentSelectors}>
        <div className={styles.talentOptions} role="group" aria-label={text('talents.promotion')}>
          {promotions.map(level => <button type="button" className="filter-chip" key={level} title={text('statsPanel.elite', { elite: level })} aria-label={text('statsPanel.elite', { elite: level })} aria-pressed={elite === level} onClick={() => setElite(level)}>
            <OperatorGameIcon essential={`Elite ${level}`} label={text('statsPanel.elite', { elite: level })} size={28} />
          </button>)}
        </div>
        {!temporary && <div className={styles.talentOptions} role="group" aria-label={text('talents.potential')}
          style={potentials.length > 3 ? { display: 'grid', gridTemplateColumns: `repeat(${Math.ceil(potentials.length / 2)}, 44px)` } : undefined}>
          {potentials.map(rank => <button type="button" className="filter-chip" key={rank} title={text('potential.level', { level: rank })} aria-label={text('potential.level', { level: rank })} aria-pressed={potential === rank} onClick={() => setPotential(rank)}>
            <OperatorGameIcon essential={`Potential ${rank}`} label={text('potential.level', { level: rank })} size={32} color />
          </button>)}
        </div>}
      </div>
    </div>
    {note}
    {talents.map((talent, index) => {
      const selected = talent.rows
        .filter(row => eliteOf(row) <= elite && potentialOf(row) <= potential)
        .sort((a, b) => eliteOf(b) - eliteOf(a) || potentialOf(b) - potentialOf(a))[0];
      const unlock = Math.min(...talent.rows.map(eliteOf));
      return <article key={index} className={styles.talentCard}>
        <div className={styles.talentHeading}>
          <h3>{talentDisplayName(selected?.name ?? talent.name) || text('talents.fallback', { number: index + 1 })}</h3>
          <span className={styles.talentBadges}>
            <OperatorGameIcon essential={`Elite ${selected ? eliteOf(selected) : unlock}`} label={text('statsPanel.elite', { elite: selected ? eliteOf(selected) : unlock })} size={25} />
            <span className={styles.talentPotentialBadge}>
              {selected?.potential && <OperatorGameIcon essential={selected.potential} label={selected.potential} size={25} color />}
            </span>
          </span>
        </div>
        <div className={styles.talentDescriptions}>
          {talent.rows.map((row, rowIndex) => <p key={rowIndex} aria-hidden={row !== selected}
            style={{ visibility: row === selected ? 'visible' : 'hidden' }}>{row === selected ? <CombatText text={row.description} /> : highlightStats(row.description)}</p>)}
          {!selected && <p>{text('talents.unlocks', { elite: unlock })}</p>}
        </div>
        {selected?.redeploymentRange && <MeleeRedeploymentArea range={selected.redeploymentRange} />}
        {renderDetails(talent, Boolean(selected), index)}
      </article>;
    })}
  </>;
}
