import { useState } from 'react';
import type { OperatorAttackRange as RangeChoice } from '@/lib/operators/operatorAttackRanges';
import OperatorGameIcon from './OperatorGameIcon';
import styles from './OperatorAttackRange.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

export default function OperatorAttackRange({ ranges }: { ranges: RangeChoice[] }) {
  const text = useSiteText(OPERATOR_TEXT);
  const [selectedIndex, setSelectedIndex] = useState(ranges.length - 1);
  const selected = ranges[selectedIndex];
  if (!selected) return null;

  // Share a bounding box and origin so neither the grid nor nearby prose moves.
  const originRow = Math.max(...ranges.map(({ range }) => range.opCell[0]));
  const originCol = Math.max(...ranges.map(({ range }) => range.opCell[1]));
  const rows = originRow + Math.max(...ranges.map(({ range }) => range.rows - range.opCell[0]));
  const cols = originCol + Math.max(...ranges.map(({ range }) => range.cols - range.opCell[1]));
  const rowOffset = originRow - selected.range.opCell[0];
  const colOffset = originCol - selected.range.opCell[1];
  const label = selected.talent ? text('range.labelTalent', { elite: selected.elite, talent: selected.talent }) : text('range.label', { elite: selected.elite });

  return <div className={styles.range} role="group" aria-label={text('range.group')}>
    <div className="op-range-grid-wrap" role="img" aria-label={label} title={label}>
      <div className="op-range-grid" style={{ gridTemplateColumns: `repeat(${cols}, 16px)`, gridTemplateRows: `repeat(${rows}, 16px)` }}>
        <div className="op-range-cell op-range-cell-self" style={{ gridColumn: originCol, gridRow: originRow }} />
        {selected.range.rangeCells.map(([row, col]) => <div key={`${row},${col}`} className="op-range-cell"
          style={{ gridColumn: col + colOffset, gridRow: row + rowOffset }} />)}
      </div>
    </div>
    <div className={styles.elites}>
      {ranges.map((choice, index) => ranges.length === 1
        ? <OperatorGameIcon essential={`Elite ${choice.elite}`} key={choice.elite} label={text('statsPanel.elite', { elite: choice.elite })} size={22} />
        : <button key={choice.elite} type="button" className={`filter-chip ${styles.elite}`}
          aria-label={text('range.show', { elite: choice.elite })} aria-pressed={index === selectedIndex}
          title={`${text('statsPanel.elite', { elite: choice.elite })}${choice.talent ? ` · ${choice.talent}` : ''}`}
          onClick={() => setSelectedIndex(index)}>
          <OperatorGameIcon essential={`Elite ${choice.elite}`} label={text('statsPanel.elite', { elite: choice.elite })} size={22} />
        </button>)}
    </div>
  </div>;
}
