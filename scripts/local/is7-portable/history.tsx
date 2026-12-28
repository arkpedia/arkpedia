import { useState } from 'react';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import { coord } from '@/components/is-planner/floorStrings';
import type { FloorMaps } from '@/lib/is-planner/guide';
import type { SquadOperator } from '@/lib/is-planner/squad';
import { missingRoles } from '@/lib/is-planner/squad';

interface State {
  maps: FloorMaps;
  floor: number;
  recruited: string[];
  owned: string[];
  materials: Record<string, number>;
}
type Entry = { time: number; floor: number; text: string };
type RecordOfRun = { date: number; title: string; outcome: string; note: string; last: string;
  operators: string; items: string; review: string; events: Entry[] };
const archive = 'is7.portable.history.v1';

function location(state: State) {
  const board = state.maps[state.floor];
  return board?.current == null ? '' : coord(board.current, board.width) + ' · ' + board.energy + ' Energy';
}

// Only the committed run state reaches this log. Scanning offers without
// acquiring anything never writes an operator or an item into history.
export function changes(before: State, next: State, names: Map<string, string>): Entry[] {
  const rows: string[] = [];
  const place = location(next);
  if (place && (before.floor !== next.floor || location(before) !== place)) rows.push(place);
  const name = (key: string) => names.get(key) ?? key;
  for (const key of ['recruited', 'owned'] as const) {
    const added = next[key].filter(id => !before[key].includes(id));
    const gone = before[key].filter(id => !next[key].includes(id));
    if (added.length) rows.push((key === 'owned' ? 'Collected · ' : 'Roster + ') + added.map(name).join(', '));
    if (gone.length) rows.push('Removed · ' + gone.map(name).join(', '));
  }
  const counts = (state: State) => ({ ...state.materials, ...state.maps[state.floor]?.uses });
  const old = counts(before), current = counts(next);
  for (const key of Object.keys({ ...old, ...current })) {
    if (old[key] !== current[key] && (before.floor === next.floor || key in next.materials))
      rows.push(name(key) + ' ×' + (current[key] ?? 0));
  }
  return rows.map(text => ({ time: Date.now(), floor: next.floor, text }));
}

export function readEvents(input: unknown): Entry[] {
  return Array.isArray(input) ? input.filter(e => Number.isFinite(e?.time) && Number.isInteger(e.floor) &&
    typeof e.text === 'string').slice(-240) : [];
}

function runs(): RecordOfRun[] {
  try {
    const value = JSON.parse(localStorage.getItem(archive) ?? '[]');
    return Array.isArray(value) ? value.filter(row => Number.isFinite(row?.date) &&
      ['title', 'outcome', 'note', 'last', 'operators', 'items', 'review'].every(key => typeof row[key] === 'string'))
      .slice(0, 20).map(row => ({ ...row, events: readEvents(row.events) })) : [];
  } catch { return []; }
}

export function recap(state: State, roster: SquadOperator[], names: Map<string, string>, goal: string, pending?: string) {
  const reached = Math.max(1, ...Object.keys(state.maps).filter(n => state.maps[Number(n)]).map(Number));
  const gaps = missingRoles(roster, state.recruited).map(row => row.need).slice(0, 3);
  const list = (ids: string[]) => ids.map(id => names.get(id)).filter(Boolean).join(', ');
  return { title: goal + ' · Floor ' + reached,
    last: ['F' + state.floor, location(state)].filter(Boolean).join(' · '),
    operators: list(state.recruited), items: list(state.owned),
    review: [pending && 'Next unchecked step · ' + pending,
      gaps.length && 'Possible gaps · ' + gaps.join(', ')].filter(Boolean).join(' / ') };
}

export function saveRun(summary: ReturnType<typeof recap>, outcome: string, note: string, events: Entry[]) {
  const row = { ...summary, date: Date.now(), outcome, note, events };
  localStorage.setItem(archive, JSON.stringify([row, ...runs()].slice(0, 20)));
}

function Report({ row, events }: { row: ReturnType<typeof recap>; events: Entry[] }) {
  return <div className="report">
    <strong>Last view · {row.last}</strong>
    {row.review && <p>{row.review}</p>}
    <p><b>Roster</b> · {row.operators || 'None tracked'}</p>
    <p><b>Collectibles</b> · {row.items || 'None tracked'}</p>
    {events.length > 0 && <ol>{events.slice().reverse().map((event, i) =>
      <li key={i}><time>{new Date(event.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · F{event.floor}</time>
        <span>{event.text}</span></li>)}</ol>}
  </div>;
}

export function History({ close, current, events }: { close: () => void; current: ReturnType<typeof recap>; events: Entry[] }) {
  const [saved, setSaved] = useState(runs);
  const [error, setError] = useState(false);
  return <BattleplanDialog label="Run history" onClose={close}>
    <div className="history">
      <p>Last 20 runs on this device. Each timeline includes up to 240 tracked changes, including corrections. No images are stored.</p>
      <details><summary>Current · {current.title}</summary><Report row={current} events={events} /></details>
      {!saved.length && <p>Finish a run with Reset run to save a review.</p>}
      {saved.map(row => <details key={row.date}>
        <summary>{row.outcome} · {row.title} · {new Date(row.date).toLocaleDateString()}</summary>
        {row.note && <p>{row.note}</p>}
        <Report row={row} events={row.events} />
        <button className="btn danger btn-sm" onClick={() => {
          try {
            const next = runs().filter(other => other.date !== row.date);
            localStorage.setItem(archive, JSON.stringify(next));
            setSaved(next);
          } catch { setError(true); }
        }}>Delete this run</button>
      </details>)}
      {error && <p role="alert">Could not update local history.</p>}
    </div>
  </BattleplanDialog>;
}
