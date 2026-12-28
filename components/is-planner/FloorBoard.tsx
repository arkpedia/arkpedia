import { useState, type CSSProperties, type ReactNode } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { chooseLayout, defaultFloorDraft, projectCell, type Floor2Layout, type FloorDraft, type Road, type FloorTwoData } from '@/lib/is-planner/floorDraft';
import type { FieldGuide, FloorMaps } from '@/lib/is-planner/guide';
import { FLOOR as F, cells, coord, startCell, targets } from './floorStrings';
import css from './FloorMap.module.css';
import { applyObservation } from '@/lib/is-planner/liveFloor';
import MapIcon from './MapIcon';
import FloorCapture from './FloorCapture';

export { coord };
const connected = (edges: FloorDraft['edges'], a: number, b: number) =>
  edges.some(([from, to]) => (a === from && b === to) || (b === from && a === to));

type Nodes = FieldGuide['nodes'];
export function tile(draft: FloorDraft, nodes: Nodes, id: number) {
  const exit = draft.exits.includes(id);
  const node = nodes.find(n => n.id === (exit && !draft.nodes[id] ? 'FINAL' : draft.nodes[id]));
  const label = node?.id === 'BATTLE_BOSS' ? F.boss : exit && node?.id !== 'EVACUATE' ? F.exit : node?.name.en ?? (draft.start === id ? F.start : F.unknown);
  return { node, label };
}

export function FloorBoard({ draft, nodes, path, selected, select, starts, checked }: {
  draft: FloorDraft; nodes: Nodes; path: number[]; selected?: number;
  select: (id: number) => void; starts?: number[]; checked?: Road[];
}) {
  const { width, height } = draft;
  const x = (id: number) => (id % width + .5) / width * 100 + '%';
  const y = (id: number) => (height - .5 - Math.floor(id / width)) / height * 100 + '%';
  const grid = cells(width, height);
  const present = new Set([...draft.edges.flat(), ...draft.exits, ...draft.resolved, draft.current, draft.start]);
  const line = (a: number, b: number, i: number, verified?: boolean) =>
    <line key={i} data-checked={verified || undefined} x1={x(a)} x2={x(b)} y1={y(a)} y2={y(b)} />;
  return <div className={css.board} role="group" aria-label={F.floor + ' ' + draft.floor + ' ' + F.cells}
    data-wide={width > 6 || undefined} style={{ '--cols': width, '--rows': height } as CSSProperties}>
    <svg width="100%" height="100%" aria-hidden="true">
      <g className={css.roads}>{draft.edges.map(([a, b], i) => line(a, b, i,
        checked?.some(road => road.connected && road.a === Math.min(a, b) && road.b === Math.max(a, b))))}</g>
      <g className={css.path}>{path.slice(1).map((b, i) => line(path[i], b, i))}</g>
    </svg>
    {grid.map(id => {
      const { node, label } = tile(draft, nodes, id);
      const here = draft.current === id;
      const next = path[1] === id;
      const resolved = draft.resolved.includes(id);
      const active = starts ? starts.includes(id) : present.has(id) || !!node;
      const name = starts ? F.startAt + ' ' + coord(id, width) : [coord(id, width), label, here && F.position, next && F.next, resolved && F.resolved].filter(Boolean).join(' · ');
      const text = here ? F.position : draft.exits.includes(id) ? node?.id === 'BATTLE_BOSS' ? F.boss : F.exit : next ? F.next : coord(id, width);
      return <button key={id} type="button" className={`btn-bare ${css.tile}`} title={name} aria-label={name}
        aria-pressed={id === selected} data-start={!!starts || undefined} data-present={active || undefined}
        data-here={here || undefined} data-next={next || undefined} data-path={path.includes(id) || undefined}
        disabled={!!starts && !active} onClick={() => select(id)}>
        <span>{!starts && node?.icon ? <ContentImg src={node.icon} width={52} height={52} alt="" /> :
          starts ? <b>{coord(id, width)}</b> : node?.id === 'BATTLE_BOSS' ? <b>◆</b> :
          here ? <MapIcon name="position" /> : resolved ? <MapIcon name="done" /> :
          active ? <b>?</b> : <MapIcon name="add" size={15} />}
          {starts && draft.exits.includes(id) && <small>{node?.id === 'BATTLE_BOSS' ? F.boss : F.exit}</small>}
          {!starts && active && <small>{resolved && !here ? '✓ ' : ''}{text}</small>}
        </span>
      </button>;
    })}
  </div>;
}

export function Setup({ data, guide, maps, save, demo, tracking, active }: {
  data: FloorTwoData; guide: FieldGuide; maps: FloorMaps; save: (floor: number, draft: FloorDraft) => void; demo?: () => void; tracking: ReactNode; active: boolean;
}) {
  const [start, setStart] = useState<number | null>(null);
  const { width, height, floor = 2, layouts } = data;
  const blank = defaultFloorDraft(floor, width, height);
  const candidates = layouts.filter(row => startCell(row, width) === start);
  const only = candidates.length === 1 ? candidates[0] : undefined;
  const projection = only ? chooseLayout(blank, only) : blank;
  const widen = (id: number) => projectCell(id, projection.width, width);
  const preview: FloorDraft = projection.width === width ? projection : {
    ...blank, start, exits: projection.exits.map(widen), edges: projection.edges.map(([a, b]) => [widen(a), widen(b)]),
    nodes: Object.fromEntries(Object.entries(projection.nodes).map(([key, kind]) => [widen(Number(key)), kind])),
  };
  const choose = (layout: Floor2Layout) => save(layout.floor ?? 2, chooseLayout(defaultFloorDraft(layout.floor), layout));
  return <div className={css.columns}>
    <FloorBoard draft={preview} nodes={guide.nodes} select={setStart}
      starts={layouts.map(row => startCell(row, preview.width))} selected={start ?? undefined} path={[]} />
    <div className={css.stack}>
      <div className={css.setupControls}>
        {tracking}
        {active && <FloorCapture floor={floor} guide={guide} maps={maps}
          choose={(layout, reading) => reading ? save(layout.floor ?? 2, applyObservation(reading)) : choose(layout)} />}
      </div>
      <h2 className="section-title">{F.setup}</h2>
      <p>{F.select}</p>
      {start !== null && <div className={css.stack}>
        <strong>{F.start} {coord(start, width)} · {only ? F.layout + ' ' + only.id : candidates[0]?.bosses?.length ? F.bossMatch : F.match}</strong>
        {candidates.map(layout => <button key={layout.id} className="btn primary" onClick={() => choose(layout)}>
          {only ? F.use : F.layout + ' ' + layout.id} · {targets(layout)}
        </button>)}
      </div>}
      <div className={css.row}>
        {demo && <button className="btn" onClick={demo}>{F.example}</button>}
        <button className="btn ghost" onClick={() => save(floor, { ...blank, start, current: start, resolved: start === null ? [] : [start] })}>{F.draw}</button>
      </div>
      <details className={css.notes}><summary>About layouts</summary><p>{F.layoutHint} {F.setupHint}</p></details>
    </div>
  </div>;
}

export function Connections({ draft, id, change }: { draft: FloorDraft; id: number; change: (other: number) => void }) {
  const { width, height } = draft;
  return <div className={css.row}>
    <strong>{F.links}</strong>
    {[id + width, id - width, id - 1, id + 1].filter(other => other >= 0 && other < width * height && Math.abs(id % width - other % width) <= 1)
      .map(other => <button key={other} className="filter-chip" aria-pressed={connected(draft.edges, id, other)}
        onClick={() => change(other)}>{coord(other, width)}</button>)}
  </div>;
}
