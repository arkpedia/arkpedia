import { useState, type CSSProperties } from 'react';
import { useFresh } from '@/lib/ui/useFresh';
import type { OperatorAttackRange as RangeChoice } from '@/lib/operators/operatorAttackRanges';
import OperatorGameIcon from './OperatorGameIcon';
import styles from './OperatorAttackRange.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

export default function OperatorAttackRange({ ranges }: { ranges: RangeChoice[] }) {
  const text = useSiteText(OPERATOR_TEXT);
  const [selectedIndex, setSelectedIndex] = useState(ranges.length - 1);
  const selected = ranges[selectedIndex] as RangeChoice | undefined;

  // Share a bounding box and origin so neither the grid nor nearby prose moves.
  const originRow = Math.max(...ranges.map(({ range }) => range.opCell[0]));
  const originCol = Math.max(...ranges.map(({ range }) => range.opCell[1]));
  const rows = originRow + Math.max(...ranges.map(({ range }) => range.rows - range.opCell[0]));
  const cols = originCol + Math.max(...ranges.map(({ range }) => range.cols - range.opCell[1]));
  const rowOffset = originRow - (selected?.range.opCell[0] ?? 0);
  const colOffset = originCol - (selected?.range.opCell[1] ?? 0);
  /* Each tile by its place from the operator's, the same tile whichever Elite drew it, so an
     Elite chip lights only the tiles it adds, nearest first (motion.css, the U4 block). */
  const cells = (selected?.range.rangeCells ?? []).map(([row, col]) => {
    const dr = row + rowOffset - originRow, dc = col + colOffset - originCol;
    return { key: `${dr},${dc}`, row: row + rowOffset, col: col + colOffset, distance: Math.abs(dr) + Math.abs(dc) };
  });
  const fresh = useFresh(Object.fromEntries(cells.map(cell => [cell.key, 1])), true);
  if (!selected) return null;
  const label = selected.talent ? text('range.labelTalent', { elite: selected.elite, talent: selected.talent }) : text('range.label', { elite: selected.elite });

  return <div className={styles.range} role="group" aria-label={text('range.group')}>
    <div className="op-range-grid-wrap" role="img" aria-label={label} title={label}>
      <div className="op-range-grid" style={{ gridTemplateColumns: `repeat(${cols}, 16px)`, gridTemplateRows: `repeat(${rows}, 16px)` }}>
        <div className="op-range-cell op-range-cell-self" style={{ gridColumn: originCol, gridRow: originRow }} />
        {cells.map(({ key, row, col, distance }) => <div key={key} className="op-range-cell" data-fresh={fresh.mark(key)}
          style={{ gridColumn: col, gridRow: row, '--d': distance } as CSSProperties} />)}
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
