import { useEffect, useRef, useState } from 'react';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ContentImg } from '@/components/content/ContentImage';
import type { RunItem } from '@/lib/is-planner/runTypes';
import type { RouteStatus } from '@/lib/is-planner/guide';
import { setCharges, type FloorDraft, type FloorTwoData } from '@/lib/is-planner/floorDraft';
import { collectHits } from '@/lib/is-planner/inventory';
import { drawFrame } from '@/lib/is-planner/liveWindow';
import { readInventory, type InventoryHit } from '@/lib/is-planner/visionInventory';
import type { Sharing } from './FloorTracking';
import { FLOOR as F } from './floorStrings';
import css from './FloorMap.module.css';

const T = {
  kind: 'Inventory screen', movement: 'Movement', relics: 'Collectibles', start: 'Scan window', finish: 'Review',
  cancel: 'Cancel', apply: 'Apply inventory', again: 'Clear scan', file: 'Choose screenshot', stop: 'Stop sharing',
  invalid: 'Choose a PNG, JPEG or WebP screenshot under 20 MB.', scanning: 'Scanning… Hold still after each scroll.',
  ready: 'Show owned items, away from shops or rewards.',
  local: 'Local only. Unseen items stay unchanged.',
  paused: 'Map updates pause during review.',
  empty: 'No clear match. Enlarge the icons or try another screenshot.',
  detected: 'detected', select: 'Review before applying. Skip any false matches.',
  suggestions: 'Spotted on the map. Select only items you own.',
  pendingSummary: 'Pending', additions: 'add', removals: 'remove', both: 'Apply saves changes from both tabs.',
  protected: 'Previously entered uses stay unchanged unless you choose Include.',
  counts: 'Choose the uses left. Unknown counts cannot be used for routing.',
  variants: 'Shared icon · select the exact variant', held: 'Owned', new: 'New', removed: 'Remove',
  search: 'Search all collectibles', before: 'Previously', used: 'Uses left', ignore: 'Skip', keep: 'Include',
  noMatch: 'No matching collectibles.', missing: 'Unknown', pending: 'Check your remaining uses in Movement items after applying.',
  skipped: 'Random destination · excluded from routes', conflict: 'Conflicts with', for: 'For', optional: 'Optional for',
};

export interface Inventory {
  artifacts: Pick<RunItem, 'id' | 'name' | 'icon'>[];
  owned: string[];
  setOwned: (ids: string[]) => void;
  toggleStep?: (key: string) => void;
}

interface Props {
  inventory: Inventory;
  draft: FloorDraft;
  route?: RouteStatus;
  data: FloorTwoData;
  session: Sharing | null;
  candidates: InventoryHit[];
  close: () => void;
  stop: () => void;
  save: (next: FloorDraft) => void;
}

type Kind = InventoryHit['kind'];
const modes = [{ value: 'movement', label: T.movement }, { value: 'collectible', label: T.relics }] as const;

function routeNote(route: RouteStatus | undefined, id: string) {
  const match = route?.steps.flatMap(step => step.items).find(item => item.id === id);
  if (!route || !match) return;
  return <span className={match.kind === 'avoid' ? css.warning : css.relevant}>
    {match.kind === 'avoid' ? T.conflict : match.kind === 'optional' ? T.optional : T.for} {route.ending.name}
  </span>;
}

export function FloorInventory({ inventory, route, draft, data, session, candidates, close, save, stop }: Props) {
  const [kind, select] = useState<Kind>(candidates[0]?.kind ?? 'movement');
  const [scanning, scan] = useState(false);
  const [reading, read] = useState(false);
  const [notice, message] = useState('');
  const [hits, update] = useState<InventoryHit[]>([]);
  const [counts, count] = useState<Record<string, number | undefined>>({});
  const [included, include] = useState<Record<string, boolean>>({});
  const [selection, choose] = useState<Record<string, boolean>>({});
  const [search, filter] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const { artifacts, owned } = inventory;
  const passive = candidates.filter(hit => hit.kind === 'movement' && !hits.some(item => item.id === hit.id));
  const parts = [...passive, ...hits].filter(hit => hit.kind === 'movement' && data.artifacts.some(item => item.id === hit.id));
  const found = hits.filter(hit => hit.kind === 'collectible');
  const suggestions = candidates.filter(hit => hit.kind === 'collectible' && !found.some(item => item.id === hit.id));
  const groups = [...suggestions, ...found].filter(hit => hit.variants?.length);
  const picked = (id: string) => selection[id] ?? (owned.includes(id) || found.some(hit => !hit.variants?.length && hit.id === id));
  const selected = artifacts.filter(item => picked(item.id)).map(item => item.id);
  const added = selected.filter(id => !owned.includes(id)).length;
  const removed = owned.filter(id => !selected.includes(id)).length;
  const existing = (hit: InventoryHit) => draft.uses[hit.id] !== undefined || draft.unknownUses?.includes(hit.id);
  const participating = (hit: InventoryHit) => included[hit.id] ?? (!passive.includes(hit) && !existing(hit));
  const changing = parts.filter(participating).length;
  const changed = added + removed > 0;
  const dirty = changed || changing > 0;
  const options = artifacts.filter(item => search.trim() ? item.name.toLowerCase().includes(search.trim().toLowerCase()) :
    !groups.some(hit => hit.variants?.includes(item.id)) && (owned.includes(item.id) || selection[item.id] !== undefined ||
      [...suggestions, ...found].some(hit => hit.id === item.id)));
  const onScreen = hits.filter(hit => hit.kind === kind);
  const clear = () => {
    update([]); count({}); include({}); choose({}); filter(''); message('');
  };
  const amount = (hit: InventoryHit, max: number) => {
    const n = hit.id in counts ? counts[hit.id] : hit.charges;
    return n !== undefined && Number.isInteger(n) && n >= 0 && n <= max ? n : undefined;
  };
  const apply = () => {
    let next = draft;
    for (const hit of parts) {
      const item = data.artifacts.find(item => item.id === hit.id);
      if (item && participating(hit)) next = setCharges(next, item.id, amount(hit, item.uses));
    }
    if (next !== draft) save(next);
    if (changed) inventory.setOwned(selected);
    close();
  };

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (!session || !scanning) return;
    const { video, track } = session;
    const canvas = document.createElement('canvas');
    let previous: InventoryHit[] = [];
    let timer = 0, callback = 0, lastTime = -1, lastRead = 0;
    track.enabled = true;
    function sample() {
      if (video.requestVideoFrameCallback) callback = video.requestVideoFrameCallback(inspect);
      else inspect();
    }
    function inspect() {
      if (track.readyState !== 'live' || track.getSettings().displaySurface !== 'window') return stop();
      let frame: InventoryHit[] = [];
      try {
        if (!track.muted && track.enabled && video.readyState >= 2 && (typeof video.requestVideoFrameCallback === 'function' || lastTime !== video.currentTime)) {
          frame = readInventory(drawFrame(canvas, video, video.videoWidth, video.videoHeight), kind);
        }
      } catch { /* Resizing the shared window can hide the inventory. */ }
      finally { canvas.width = 0; }
      const now = performance.now();
      const prior = now - lastRead < 2500 ? previous : [];
      if (prior.length && frame.length) update(seen => collectHits(seen, frame, prior));
      previous = frame;
      lastRead = now;
      lastTime = video.currentTime;
      timer = window.setTimeout(sample, 500);
    }
    sample();
    return () => {
      window.clearTimeout(timer);
      if (callback) video.cancelVideoFrameCallback(callback);
      canvas.width = 0;
      track.enabled = false;
    };
  }, [kind, scanning, session, stop]);

  async function screenshot(file: File) {
    read(true);
    const canvas = document.createElement('canvas');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size >= 20_000_000) throw new Error();
      const bitmap = await createImageBitmap(file);
      try {
        if (!active.current) return;
        const frame = readInventory(drawFrame(canvas, bitmap, bitmap.width, bitmap.height), kind);
        update(seen => collectHits(seen, frame));
        message(frame.length ? '' : T.empty);
      } finally { bitmap.close(); }
    } catch { message(T.invalid); }
    finally { canvas.width = 0; read(false); }
  }

  const collectible = (item: Inventory['artifacts'][number]) => {
    const ownedBefore = owned.includes(item.id);
    return <button key={item.id} className={`btn-bare ${css.pick} ${css.collectible}`} aria-pressed={picked(item.id)}
      disabled={scanning || reading} onClick={() => choose({ ...selection, [item.id]: !picked(item.id) })}>
      {item.icon && <ContentImg src={item.icon} width={36} height={36} alt="" />}
      <span>{item.name} {routeNote(route, item.id)}</span>
      <b>{ownedBefore ? picked(item.id) ? T.held : T.removed : picked(item.id) ? '✓ ' + T.new : '+'}</b>
    </button>;
  };
  return <BattleplanDialog className={css.inventory} label={F.scan} onClose={close} headerAction={session &&
    <button className="btn ghost btn-sm" onClick={() => stop()}>{T.stop}</button>}>
    <div className={css.stack}>
      <p>{T.ready} {T.local} {session && T.paused}</p>
      <SegmentedControl label={T.kind} className={css.scanModes} value={kind}
        options={modes.map(mode => ({ ...mode, disabled: scanning || reading,
          ariaLabel: mode.label, label: mode.label + ((mode.value === 'movement' ? passive : suggestions).length ? ' •' : '') }))} onChange={value => { select(value); message(''); filter(''); }} />
      <div className={css.row}>
        {session && <button className="btn primary" disabled={reading} onClick={() => {
          scan(!scanning); message(scanning && !onScreen.length ? T.empty : ''); filter('');
        }}>{scanning ? T.finish : T.start}</button>}
        <input hidden type="file" ref={upload} accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void screenshot(file);
        }} />
        <button className="btn" disabled={scanning || reading} onClick={() => upload.current?.click()}>{T.file}</button>
        {(hits.length > 0 || dirty) && <button className="btn ghost" disabled={scanning || reading} onClick={clear}>{T.again}</button>}
      </div>
      <p role="status">{scanning ? T.scanning : notice} {onScreen.length > 0 && <>{onScreen.length} {T.detected}. {!scanning && T.select}</>}</p>
      {!scanning && dirty && <p className={css.explain}>
        {T.pendingSummary} · {T.movement} {changing} · {T.relics} {added} {T.additions}, {removed} {T.removals}. {T.both}
      </p>}
      {!scanning && <div className={css.row}>
        <button className="btn primary" disabled={!dirty || reading} onClick={apply}>{T.apply}</button>
        <button className="btn ghost" onClick={close}>{T.cancel}</button>
      </div>}
      {kind === 'movement' && parts.length > 0 && <>
        {passive.length > 0 && <p>{T.suggestions}</p>}
        <p className="hint">{T.counts} {parts.some(existing) && T.protected} {draft.checkCharges && T.pending}</p>
        {parts.map(hit => {
          const item = data.artifacts.find(item => item.id === hit.id)!;
          const n = amount(hit, item.uses);
          const ignore = !participating(hit);
          return <div key={item.id} className={css.scanItem}>
            {item.icon && <ContentImg src={item.icon} width={40} height={40} alt="" />}
            <div>
              <strong>{item.name}</strong>
              {existing(hit) && <p>{T.before} · {draft.uses[item.id] ?? T.missing}</p>}
              {item.random && <p className="hint">{T.skipped}</p>}
              <div className={css.row}>
                <span>{T.used}</span>
                <SegmentedControl className={css.scanModes} label={item.name + ' · ' + T.used} value={n ?? -1}
                  options={Array.from({ length: item.uses + 2 }, (_, i) => ({ value: i - 1, label: i ? String(i - 1) : '?',
                    ariaLabel: i ? String(i - 1) : T.missing, disabled: ignore || scanning || reading }))}
                  onChange={v => count({ ...counts, [item.id]: v === -1 ? undefined : v })} />
                <button className="btn ghost btn-sm" disabled={scanning || reading}
                  onClick={() => include({ ...included, [item.id]: ignore })}>{ignore ? T.keep : T.ignore}</button>
              </div>
            </div>
          </div>;
        })}
      </>}
      {kind === 'collectible' && <>
        {!scanning && <SearchInput label={T.search} placeholder={T.search} value={search} onChange={filter} />}
        {suggestions.length > 0 && <p>{T.suggestions}</p>}
        {!search.trim() && groups.map(hit => <div key={hit.id} className={css.stack}>
          <strong>{T.variants}</strong>
          {artifacts.filter(item => hit.variants?.includes(item.id)).map(collectible)}
        </div>)}
        {options.map(collectible)}
        {search.trim() && !options.length && <p>{T.noMatch}</p>}
      </>}
    </div>
  </BattleplanDialog>;
}
