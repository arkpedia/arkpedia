import type { FloorDraft, Road } from '@/lib/is-planner/floorDraft';
import { automaticRoads, undoRoad } from '@/lib/is-planner/roadEvidence';
import { coord, FLOOR as F } from './floorStrings';
import css from './FloorMap.module.css';

const T = {
  verifying: 'Checking visible links', checked: 'checked', manual: 'manual', conflict: 'camera differs',
  added: 'Added', removed: 'Removed', connected: 'Connected', disconnected: 'No link', undo: 'Undo',
  changed: 'Automatic changes', protected: 'Manual choices', matches: 'Matches the template',
  help: 'Live checks need repeated clear views. Hidden or unclear links stay as drawn. A dashed line is unverified. Teal shows your route.',
  restore: 'Undo restores the template link setting. Tracking keeps your manual choices until you start a new map.',
  override: 'Use Edit tile to change a connection by hand.',
};

type Props = { draft: FloorDraft; live: boolean; checked: Road[]; save: (draft: FloorDraft) => void };

export function FloorRoads({ draft, live, checked, save }: Props) {
  const automatic = automaticRoads(draft);
  const protectedLinks = draft.manualRoads ?? [];
  if (!draft.layout || (!live && !automatic.length && !protectedLinks.length)) return null;
  const pair = (road: Road) => coord(road.a, draft.width) + '–' + coord(road.b, draft.width);
  const same = (a: Road, b: Road) => a.a === b.a && a.b === b.b;
  const conflicts = (road: Road) => checked.some(other => same(other, road) && other.connected !== road.connected);
  const conflict = protectedLinks.some(conflicts);
  const matches = checked.filter(road => ![...automatic, ...protectedLinks].some(edit => same(edit, road)));
  const changeText = (road: Road) => (road.connected ? T.added : T.removed) + ' ' + pair(road);
  const summary = [F.links, live && (checked.length ? checked.length + ' ' + T.checked : T.verifying),
    automatic.length > 0 && changeText(automatic[0]) + (automatic.length > 1 ? ' +' + (automatic.length - 1) : ''),
    protectedLinks.length > 0 && protectedLinks.length + ' ' + T.manual, conflict && T.conflict].filter(Boolean).join(' · ');
  return <details className={css.verification}>
    <summary>{summary}</summary>
    <div className={css.stack}>
      {automatic.length > 0 && <>
        <strong>{T.changed}</strong>
        {automatic.map(road => <div key={pair(road)} className={css.row}>
          {changeText(road)}
          <button type="button" className="btn ghost btn-sm" aria-label={T.undo + ' ' + pair(road)}
            onClick={() => save(undoRoad(draft, road.a, road.b))}>{T.undo}</button>
        </div>)}
        <p className="hint">{T.restore}</p>
      </>}
      {protectedLinks.length > 0 && <div>
        <strong>{T.protected}</strong>
        {protectedLinks.map(road => <p key={pair(road)}>{pair(road)} · {road.connected ? T.connected : T.disconnected}
          {conflicts(road) && <span className={css.warning}> · {T.conflict}</span>}
        </p>)}
      </div>}
      {matches.length > 0 && <p>{T.matches} · {matches.map(road =>
        pair(road) + (road.connected ? '' : ' (' + T.disconnected + ')')).join(', ')}</p>}
      <p className="hint">{T.help} {T.override}</p>
    </div>
  </details>;
}
