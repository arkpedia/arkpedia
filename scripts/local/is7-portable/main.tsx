import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/core/shared.css';
import '@/styles/core/arkpedia-theme.css';
import './portable.css';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import FloorMap from '@/components/is-planner/FloorMap';
import type { FloorDraft } from '@/lib/is-planner/floorDraft';
import { floorData, floorName, readFloorMaps, storedFloorMaps, routeStatus, stepKeys, type FieldGuide, type FloorMaps } from '@/lib/is-planner/guide';
import type { Ending } from '@/lib/is-planner/runTypes';

const { guide, endings, licenses, artifacts, icons }: {
  artifacts: { id: string; name: string; icon: string }[]; icons: Record<string, string>;
  guide: FieldGuide; endings: Ending[]; licenses: string;
} = JSON.parse(document.getElementById('data')!.textContent!);
for (const item of artifacts) item.icon = icons[item.icon];
type Checklist = Record<string, string[]>;
const key = 'is7.portable.floors.v3';
const floors = [1, 2, 3, 4, 5, 6];

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    const owned = artifacts.filter(item => Array.isArray(saved?.owned) && saved.owned.includes(item.id)).map(item => item.id);
    const checkedSteps: Checklist = {};
    for (const target of endings) {
      const checked = saved?.checkedSteps?.[target.id];
      if (Array.isArray(checked)) checkedSteps[target.id] = stepKeys(target).filter(step => checked.includes(step));
    }
    return { owned, checkedSteps, maps: readFloorMaps(saved?.maps), floor: floors.find(f => f === saved?.floor) ?? 1,
      ending: endings.find(entry => entry.id === saved?.ending)?.id ?? '' };
  } catch {
    return { owned: [], checkedSteps: {}, maps: {}, floor: 1, ending: '' };
  }
}

function Portable() {
  const [saved] = useState(restore);
  const [maps, setMaps] = useState<FloorMaps>(saved.maps);
  const [floor, setFloor] = useState(saved.floor);
  const [example, setExample] = useState(false);
  const [ending, setEnding] = useState(saved.ending);
  const [owned, setOwned] = useState<string[]>(saved.owned);
  const [checkedSteps, setCheckedSteps] = useState<Checklist>(saved.checkedSteps);
  const toggleStep = (step: string) => setCheckedSteps(previous => {
    const checked = previous[ending] ?? [];
    return { ...previous, [ending]: checked.includes(step) ? checked.filter(item => item !== step) : [...checked, step] };
  });
  const [blocked, setBlocked] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [run, setRun] = useState(0);
  const route = useMemo(() => {
    const target = endings.find(entry => entry.id === ending);
    return target && routeStatus(target, checkedSteps[ending] ?? [], owned);
  }, [ending, checkedSteps, owned]);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ maps: storedFloorMaps(maps), floor, ending, owned, checkedSteps }));
    } catch { setBlocked(true); }
  }, [maps, floor, ending, owned, checkedSteps]);
  const change = useCallback((next: number, draft?: FloorDraft) => {
    setFloor(next);
    setMaps(previous => ({ ...previous, [next]: draft }));
  }, []);
  const reset = () => {
    // Remount the tracker only on full reset. Progression must keep its window.
    setRun(value => value + 1);
    setMaps({});
    setOwned([]);
    setCheckedSteps({});
    setFloor(1);
    setEnding('');
    setExample(false);
    setResetting(false);
  };

  return <>
    <header className="portable-head page-header page-header-slim">
      <div><div className="eyebrow">Arkpedia · Offline test v5</div><h1>IS7 · Floor maps</h1></div>
      <div className="portable-selectors">
        <label>Floor
          <select value={floor} onChange={event => { setExample(false); setFloor(Number(event.target.value)); }}>
            {floors.map(f => <option key={f} value={f}>{f === 6 ? '6 · ' + floorName(guide, f) : f}</option>)}
          </select>
        </label>
        <label>Ending
          <select value={ending} onChange={event => setEnding(event.target.value)}>
            <option value="">Any</option>
            {endings.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
      </div>
      <button className="btn ghost btn-sm" onClick={() => setResetting(true)}>Reset run</button>
    </header>
    <main>
      {blocked && <p role="status">Tab storage is disabled. Reloading will clear your maps.</p>}
      <FloorMap key={run} guide={guide} data={floorData(guide, floor)!} floor={floor} maps={maps} change={change}
        inventory={{ artifacts, owned, setOwned, toggleStep }}
        example={example} setExample={setExample} route={route} stages={[]} />
      <details className="portable-credits">
        <summary>Game credits and software licenses</summary>
        <p>Arknights artwork and game content © Hypergryph / Yostar. Unofficial fan tool.</p>
        <pre className="selectable">{licenses}</pre>
      </details>
      {resetting && <BattleplanDialog label="Reset run" onClose={() => setResetting(false)}>
        <p>This stops window sharing and clears all six maps, your inventory and ending progress.</p>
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
