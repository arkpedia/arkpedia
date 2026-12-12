import type { CroppedRange } from '@/lib/operators/operatorAttackRanges';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

function RangeGridBox({ range, label }: { range: CroppedRange; label: string }) {
  const CELL_PX = 16;
  return (
    <div className="op-range-grid-wrap" role="img" aria-label={label} title={label}>
      <div
        className="op-range-grid"
        style={{
          gridTemplateColumns: `repeat(${range.cols}, ${CELL_PX}px)`,
          gridTemplateRows: `repeat(${range.rows}, ${CELL_PX}px)`,
        }}
      >
        <div
          className="op-range-cell op-range-cell-self"
          style={{ gridColumn: range.opCell[1], gridRow: range.opCell[0] }}
        />
        {range.rangeCells.map((c, i) => (
          <div key={i} className="op-range-cell" style={{ gridColumn: c[1], gridRow: c[0] }} />
        ))}
      </div>
    </div>
  );
}

export default function RangeComparison({ label, before, after, afterLabel, note }: {
  label: string;
  before?: CroppedRange | null;
  after: CroppedRange;
  afterLabel: string;
  note?: string;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  return (
    <div className="op-skill-range">
      <span className="op-skill-range-label">{label}</span>
      <div className="op-skill-range-pair">
        {before && (
          <>
            <RangeGridBox range={before} label={text('range.normal')} />
            <span className="op-skill-range-arrow" aria-hidden="true">→</span>
          </>
        )}
        <RangeGridBox range={after} label={afterLabel} />
      </div>
      {note && <span className="op-skill-range-note">{note}</span>}
    </div>
  );
}

export function MeleeRedeploymentArea({ range }: { range: CroppedRange }) {
  const text = useSiteText(OPERATOR_TEXT);
  const area = text('range.redeployArea');
  return <RangeComparison label={area} after={range} afterLabel={area} note={text('range.redeployNote')} />;
}
