import type { FloorDraft, Road } from '@/lib/is-planner/floorDraft';
import { automaticRoads, undoRoad } from '@/lib/is-planner/roadEvidence';
import { coord, FLOOR as F } from './floorStrings';
import css from './FloorMap.module.css';

const T = {
  manual: 'manual',
  added: 'Added', removed: 'Removed', connected: 'Connected', disconnected: 'No link', undo: 'Undo',
  changed: 'Automatic changes', protected: 'Manual choices', matches: 'Matches the template',
  help: 'Solid connections are saved for this map. Dashed connections are unconfirmed. Teal shows your route.',
  restore: 'Undo restores the template link setting. Tracking keeps your manual choices until you start a new map.',
  override: 'Use Edit tile to change a connection by hand.',
};

type Props = { draft: FloorDraft; live: boolean; save: (draft: FloorDraft) => void };

export function FloorRoads({ draft, live, save }: Props) {
  const automatic = automaticRoads(draft);
  const protectedLinks = draft.manualRoads ?? [];
  if (!draft.layout || (!live && !automatic.length && !protectedLinks.length)) return null;
  const pair = (road: Road) => coord(road.a, draft.width) + '–' + coord(road.b, draft.width);
  const matches = draft.checkedRoads ?? [];
  const changeText = (road: Road) => (road.connected ? T.added : T.removed) + ' ' + pair(road);
  const summary = [F.links,
    automatic.length > 0 && automatic.length + ' updated',
    protectedLinks.length > 0 && protectedLinks.length + ' ' + T.manual].filter(Boolean).join(' · ');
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
        </p>)}
      </div>}
      {matches.length > 0 && <p>{T.matches} · {matches.map(road =>
        pair(road) + (road.connected ? '' : ' (' + T.disconnected + ')')).join(', ')}</p>}
      <p className="hint">{T.help} {T.override}</p>
    </div>
  </details>;
}
