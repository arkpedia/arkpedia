import { useState } from 'react';
import type { Floor2Layout } from '@/lib/is-planner/floorDraft';
import { FLOOR as F, cells, coord, layoutText, startCell, targets } from './floorStrings';
import css from './FloorCapture.module.css';

export interface Position { layout: Floor2Layout; current: number }


// Match coordinates to the game board, with A1 in the bottom-left corner.
// Never infer a starting layout from a player's present location.
export function FloorPosition({ layouts, active, last, pick }: {
  layouts: Floor2Layout[]; active?: Floor2Layout; last?: number | null; pick: (value: Position) => void;
}) {
  const [start, setStart] = useState<number>();
  const [selected, setSelected] = useState<Floor2Layout>();
  const columns = Math.max(...layouts.map(row => row.width ?? 5));
  const options = layouts.filter(row => startCell(row, columns) === start);
  const layout = active ?? selected ?? (options.length === 1 ? options[0] : undefined);
  const width = layout?.width ?? columns;
  const grid = cells(width, layouts[0].height ?? 4);
  return <div className={css.capture}>
    {layout && <div className={css.controls}>
      <strong>{layoutText(layout)}</strong>
      {!active && <button className="btn btn-sm ghost" onClick={() => { setSelected(undefined); setStart(undefined); }}>{F.changeStart}</button>}
    </div>}
    <p>{layout ? F.locate : F.original}</p>
    <div className={css.coords} style={{ gridTemplateColumns: 'repeat(' + width + ', minmax(0, 48px))' }} role="group" aria-label={layout ? F.setPosition : F.start}>
      {grid.map(id => <button type="button" key={id} className="filter-chip"
        disabled={layout ? !layout.nodes.includes(id) : !layouts.some(row => startCell(row, columns) === id)}
        aria-label={(layout ? F.currentTile : F.startAt) + ' ' + coord(id, width)}
        aria-pressed={layout ? last === id : start === id}
        onClick={() => layout ? pick({ layout, current: id }) : setStart(id)}>{coord(id, width)}</button>)}
    </div>
    {!layout && options.length > 1 && <>
      <strong>{options[0].bosses?.length ? F.bossMatch : F.match}</strong>
      {options.map(row => <button type="button" key={row.id} className="btn" onClick={() => setSelected(row)}>
        {F.layout} {row.id} · {targets(row)}
      </button>)}
    </>}
  </div>;
}
