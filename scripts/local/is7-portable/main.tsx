import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/core/shared.css';
import '@/styles/core/arkpedia-theme.css';
import './portable.css';
import { changes, History, readEvents, recap, saveRun } from './history';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import MapIcon from '@/components/is-planner/MapIcon';
import FloorMap from '@/components/is-planner/FloorMap';
import type { FloorDraft } from '@/lib/is-planner/floorDraft';
import { floorData, floorName, readFloorMaps, storedFloorMaps, routeStatus, stepKeys, type FieldGuide, type FloorMaps } from '@/lib/is-planner/guide';
import type { Ending } from '@/lib/is-planner/runTypes';

import type { AdviceBook } from '@/lib/is-planner/advice';
import type { SquadOperator } from '@/lib/is-planner/squad';
const { guide, endings, licenses, artifacts, icons, operators = [], parts = [], squads, operations }: AdviceBook & {
  operators: SquadOperator[];
  parts: { id: string; name: string; icon: string }[];
  artifacts: { id: string; name: string; icon: string; description: string }[]; icons: Record<string, string>;
  guide: FieldGuide; endings: Ending[]; licenses: string;
} = JSON.parse(document.getElementById('data')!.textContent!);
for (const item of artifacts) item.icon = icons[item.icon];
type Checklist = Record<string, string[]>;
const key = 'is7.portable.floors.v3';
const names = new Map([...operators, ...artifacts, ...parts, ...guide.floor2?.artifacts ?? []].map(item => [item.id, item.name]));
const floors = [1, 2, 3, 4, 5, 6];

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    const owned = artifacts.filter(item => Array.isArray(saved?.owned) && saved.owned.includes(item.id)).map(item => item.id);
    const recruited = operators.filter(op => Array.isArray(saved?.recruited) && saved.recruited.includes(op.id)).map(op => op.id);
    const materials: Record<string, number> = {};
    for (const { id } of parts) {
      const n = saved?.materials?.[id];
      if (Number.isInteger(n) && n > 0 && n <= 10) materials[id] = n;
    }
    const checkedSteps: Checklist = {};
    for (const target of endings) {
      const checked = saved?.checkedSteps?.[target.id];
      if (Array.isArray(checked)) checkedSteps[target.id] = stepKeys(target).filter(step => checked.includes(step));
    }
    const difficulty = saved?.difficulty;
    return { difficulty: Number.isInteger(difficulty) && difficulty >= 0 && difficulty <= 15 ? difficulty as number : undefined,
      events: readEvents(saved?.events), squad: squads.find(item => item.id === saved?.squad)?.id ?? '', owned, recruited, materials, checkedSteps, maps: readFloorMaps(saved?.maps), floor: floors.find(f => f === saved?.floor) ?? 1,
      ending: endings.find(entry => entry.id === saved?.ending)?.id ?? '' };
  } catch {
    return { difficulty: undefined, events: [], squad: '', owned: [], recruited: [], materials: {}, checkedSteps: {}, maps: {}, floor: 1, ending: '' };
  }
}

function Portable() {
  const [saved] = useState(restore);
  const [maps, setMaps] = useState<FloorMaps>(saved.maps);
  const [floor, setFloor] = useState(saved.floor);
  const [example, setExample] = useState(false);
  const [difficulty, setDifficulty] = useState(saved.difficulty);
  const [squad, setSquad] = useState(saved.squad);
  const [ending, setEnding] = useState(saved.ending);
  const [materials, setMaterials] = useState<Record<string, number>>(saved.materials);
  const [recruited, setRecruited] = useState<string[]>(saved.recruited);
  const [owned, setOwned] = useState<string[]>(saved.owned);
  const [checkedSteps, setCheckedSteps] = useState<Checklist>(saved.checkedSteps);
  const toggleStep = (step: string) => setCheckedSteps(previous => {
    const checked = previous[ending] ?? [];
    return { ...previous, [ending]: checked.includes(step) ? checked.filter(item => item !== step) : [...checked, step] };
  });
  const [blocked, setBlocked] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [history, setHistory] = useState(false);
  const [outcome, setOutcome] = useState('Unrated');
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const previous = useRef({ maps, floor, recruited, owned, materials });
  const log = useRef(saved.events);
  const [run, setRun] = useState(0);
  const route = useMemo(() => {
    const target = endings.find(entry => entry.id === ending);
    return target && routeStatus(target, checkedSteps[ending] ?? [], owned);
  }, [ending, checkedSteps, owned]);
  const summary = () => recap({ maps, floor, recruited, owned, materials }, operators, names,
    route?.ending.name ?? 'Any ending', route?.next?.title);
  const [timeline, setTimeline] = useState(saved.events);
  useEffect(() => {
    const state = { maps, floor, recruited, owned, materials };
    const delta = changes(previous.current, state, names);
    if (delta.length) log.current = [...log.current, ...delta].slice(-240);
    previous.current = state;
    try {
      sessionStorage.setItem(key, JSON.stringify({ events: log.current, maps: storedFloorMaps(maps), floor, ending, squad, difficulty, owned, recruited, materials, checkedSteps }));
    } catch { setBlocked(true); }
  }, [maps, floor, ending, squad, difficulty, owned, recruited, materials, checkedSteps]);
  const change = useCallback((next: number, draft?: FloorDraft) => {
    setFloor(next);
    setMaps(previous => ({ ...previous, [next]: draft }));
  }, []);
  const reset = () => {
    if (outcome !== 'Discard' && (log.current.length || recruited.length || owned.length || Object.values(maps).some(Boolean))) {
      try { saveRun(summary(), outcome, note, log.current); }
      catch { setFailed(true); return; }
    }
    log.current = [];
    previous.current = { maps: {}, floor: 1, recruited: [], owned: [], materials: {} };
    setFailed(false);
    setNote('');
    setOutcome('Unrated');
    // Remount the tracker only on full reset. Progression must keep its window.
    setRun(value => value + 1);
    setMaps({});
    setOwned([]);
    setRecruited([]);
    setMaterials({});
    setCheckedSteps({});
    setFloor(1);
    setEnding('');
    setSquad('');
    setDifficulty(undefined);
    setExample(false);
    setResetting(false);
  };

  return <>
    <header className="portable-head page-header page-header-slim">
      <h1><MapIcon name="map" size={26} />IS7 <span>Floor maps</span></h1>
      <div className="portable-selectors">
        <label>Floor
          <select value={floor} onChange={event => { setExample(false); setFloor(Number(event.target.value)); }}>
            {floors.map(f => <option key={f} value={f}>{f === 6 ? '6 · ' + floorName(guide, f) : f}</option>)}
          </select>
        </label>
        <label>Difficulty
          <select value={difficulty ?? ''} onChange={event => setDifficulty(event.target.value === '' ? undefined : Number(event.target.value))}>
            <option value="">Any</option>
            {Array.from({ length: 16 }, (_, level) => <option key={level} value={level}>D{level}</option>)}
          </select>
        </label>
        <label>Ending
          <select value={ending} onChange={event => setEnding(event.target.value)}>
            <option value="">Any</option>
            {endings.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
      </div>
      <button className="btn ghost btn-sm" onClick={() => { setTimeline(log.current); setHistory(true); }}>History</button>
      <button className="btn ghost btn-sm" onClick={() => setResetting(true)}><MapIcon name="reset" size={15} />Reset run</button>
    </header>
    <main>
      {floor === 1 && !example && floors.some(n => n > 1 && maps[n]) &&
        <p className="hint">Later floors are saved. Changing floors keeps your inventory and squad. Use Reset run for a new expedition.</p>}
      {blocked && <p role="status">Tab storage is disabled. Reloading will clear your maps.</p>}
      <FloorMap key={run} autoInventory guide={guide} data={floorData(guide, floor)!} floor={floor} maps={maps} change={change}
        inventory={{ advice: { squads, operations, endings, squad, difficulty, setSquad, setEnding }, artifacts, owned, setOwned, toggleStep, operators, recruited, setRecruited, parts, materials, setMaterials }}
        example={example} setExample={setExample} route={route} stages={[]} />
      <details className="portable-credits">
        <summary>Game credits and software licenses</summary>
        <p>Arkpedia · Offline test v5</p>
        <p>Arknights artwork and game content © Hypergryph / Yostar. Unofficial fan tool.</p>
        <pre className="selectable">{licenses}</pre>
      </details>
      {history && <History close={() => setHistory(false)} current={summary()} events={timeline} />}
      {resetting && <BattleplanDialog label="Reset run" onClose={() => setResetting(false)}>
        <p>This stops window sharing and clears all six maps, your inventory and ending progress.</p>
        <div className="run-end">
          <label>Save to local history<select value={outcome} onChange={e => setOutcome(e.target.value)}>
            <option>Unrated</option><option>Cleared</option><option>Defeated</option><option>Abandoned</option>
            <option value="Discard">Reset without saving</option>
          </select></label>
          {outcome !== 'Discard' && <label>Run notes<input value={note} maxLength={300} placeholder="What worked or went wrong?" onChange={e => setNote(e.target.value)} /></label>}
          {failed && <p role="alert">History storage unavailable. Free space or select Reset without saving.</p>}
        </div>
        <button className="btn danger" onClick={reset}>Reset</button>
      </BattleplanDialog>}
    </main>
  </>;
}

const theme = matchMedia('(prefers-color-scheme: light)');
const syncTheme = () => { document.documentElement.dataset.theme = theme.matches ? 'light' : 'dark'; };
syncTheme();
theme.addEventListener('change', syncTheme);
createRoot(document.getElementById('root')!).render(<Portable />);
