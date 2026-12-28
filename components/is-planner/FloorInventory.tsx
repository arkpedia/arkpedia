import { useEffect, useRef, useState } from 'react';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ContentImg } from '@/components/content/ContentImage';
import type { RunItem } from '@/lib/is-planner/runTypes';
import type { RouteStatus } from '@/lib/is-planner/guide';
import { SquadPicker } from './SquadGuide';
import type { SquadOperator } from '@/lib/is-planner/squad';
import { operatorDrawer, readOperators } from '@/lib/is-planner/visionSquad';
import { chargeLimit, setCharges, type FloorDraft, type FloorTwoData } from '@/lib/is-planner/floorDraft';
import { collectHits, confirmedHits, syncInventory } from '@/lib/is-planner/inventory';
import { drawFrame } from '@/lib/is-planner/liveWindow';
import { heldParts, operatorCount, reconcileView, scanRoster, type RosterPage } from '@/lib/is-planner/ownedView';
import { ownedPanel, readDrawer, readInventory, readMapCollectibles, type InventoryHit } from '@/lib/is-planner/visionInventory';
import type { Sharing } from './FloorTracking';
import { FLOOR as F } from './floorStrings';
import css from './FloorMap.module.css';

const T = {
  kind: 'Inventory screen', movement: 'Movement', relics: 'Collectibles', start: 'Scan window', finish: 'Review',
  cancel: 'Cancel', apply: 'Apply inventory', again: 'Clear scan', file: 'Choose screenshot', stop: 'Stop sharing',
  invalid: 'Choose a PNG, JPEG or WebP screenshot under 20 MB.', scanning: 'Scanning… Hold still after each scroll.',
  ready: 'Show owned items, away from shops or rewards.',
  local: 'Local only. Review changes and removals before applying.',
  paused: 'Map updates pause during review.',
  empty: 'No clear match. Enlarge the icons or try another screenshot.',
  detected: 'detected', select: 'Review before applying. Skip any false matches.',
  suggestions: 'Spotted while tracking. Select only what you own.',
  pendingSummary: 'Pending', additions: 'add', removals: 'remove', both: 'Apply saves changes from all tabs.',
  protected: 'Check changed counts against the Receptacle. Skip to keep a previous count.',
  counts: 'Choose the uses left. Unknown counts cannot be used for routing.',
  variants: 'Shared icon · select the exact variant', held: 'Owned', new: 'New', removed: 'Remove',
  search: 'Search all collectibles', before: 'Previously', used: 'Uses left', ignore: 'Skip', keep: 'Include',
  noMatch: 'No matching collectibles.', missing: 'Unknown', pending: 'Check your remaining uses in Movement items after applying.',
  skipped: 'Random destination · excluded from routes', conflict: 'Conflicts with', for: 'For', optional: 'Optional for',
};

export interface Inventory {
  advice?: import('@/lib/is-planner/advice').AdviceBook & {
    squad: string;
    difficulty?: number;
    setSquad: (id: string) => void;
    setEnding: (id: string) => void;
  };
  artifacts: (Pick<RunItem, 'id' | 'name' | 'icon'> & { description?: string })[];
  parts?: { id: string; name: string; icon: string }[];
  materials?: Record<string, number>;
  setMaterials?: (items: Record<string, number>) => void;
  operators?: SquadOperator[];
  recruited?: string[];
  setRecruited?: (ids: string[]) => void;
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
  auto?: boolean;
  candidates: InventoryHit[];
  close: (applied?: boolean) => void;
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

export function FloorInventory({ auto, inventory, route, draft, data, session, candidates, close, save, stop }: Props) {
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
  const rosterPage = useRef<(RosterPage & { at: number }) | undefined>(undefined);
  const { artifacts, owned, operators, recruited = [], materials, parts: catalog = [] } = inventory;
  const screens: { value: Kind; label: string }[] = [...modes];
  if (operators?.length) screens.push({ value: 'operator', label: 'Operators' });
  const reviewedTeam = new Map([...candidates, ...hits].filter(hit => hit.kind === 'operator').map(hit => [hit.id, hit]));
  const detected = [...reviewedTeam.values()].filter(hit => !hit.removed).map(hit => hit.id);
  const roster = (operators ?? []).filter(op => selection[op.id] ?? (reviewedTeam.has(op.id)
    ? !reviewedTeam.get(op.id)?.removed : recruited.includes(op.id))).map(op => op.id);
  const rosterChanges = roster.filter(id => !recruited.includes(id)).length + recruited.filter(id => !roster.includes(id)).length;
  const passive = candidates.filter(hit => hit.kind === 'movement' && !hits.some(item => item.id === hit.id));
  const materialRows = catalog.flatMap(item => {
    const hit = [...passive, ...hits].find(row => row.material && row.id === item.id);
    const before = materials?.[item.id] ?? 0;
    if (!before && !hit && counts[item.id] === undefined) return [];
    const quantity = counts[item.id] ?? (hit?.partial ? Math.max(before, hit.copies ?? 1) : hit?.copies ?? before);
    return [{ item, before, quantity: included[item.id] === false ? before : quantity }];
  });
  const materialChanges = materialRows.filter(row => row.before !== row.quantity);
  const parts = [...passive, ...hits].filter(hit => hit.kind === 'movement' && data.artifacts.some(item => item.id === hit.id));
  const absent = heldParts(draft).filter(id => !parts.some(item => item.id === id) && data.artifacts.some(item => item.id === id));
  for (const id of absent) parts.push({ id, kind: 'movement', charges: draft.uses[id] });
  const found = hits.filter(hit => hit.kind === 'collectible');
  const suggestions = candidates.filter(hit => hit.kind === 'collectible' && !found.some(item => item.id === hit.id));
  const groups = [...suggestions, ...found].filter(hit => hit.variants?.length);
  const reviewed = [...found, ...suggestions.filter(hit => hit.ownedView)];
  const picked = (id: string) => selection[id] ?? (owned.includes(id) ? !reviewed.some(hit => hit.id === id && hit.removed) : reviewed.some(hit =>
    hit.suggested === id ? !hit.variants?.some(key => owned.includes(key)) : !hit.removed && !hit.variants?.length && hit.id === id));
  const selected = artifacts.filter(item => picked(item.id)).map(item => item.id);
  const added = selected.filter(id => !owned.includes(id)).length;
  const removed = owned.filter(id => !selected.includes(id)).length;
  const existing = (hit: InventoryHit) => draft.uses[hit.id] !== undefined || draft.unknownUses?.includes(hit.id);
  const participating = (hit: InventoryHit) => included[hit.id] ?? (hit.ownedView && hit.charges !== undefined
    ? (hit.partial ? (draft.uses[hit.id] ?? 0) < hit.charges : draft.uses[hit.id] !== hit.charges) : (!!hit.ownedView || !passive.includes(hit)) && !existing(hit));
  const changing = parts.filter(participating).length;
  const changed = added + removed > 0;
  const dirty = materialChanges.length > 0 || changed || changing > 0 || rosterChanges > 0;
  const options = artifacts.filter(item => search.trim() ? item.name.toLowerCase().includes(search.trim().toLowerCase()) :
    !groups.some(hit => hit.variants?.includes(item.id)) && (owned.includes(item.id) || selection[item.id] !== undefined ||
      [...suggestions, ...found].some(hit => hit.id === item.id)));
  const onScreen = hits.filter(hit => hit.kind === kind && !hit.removed);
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
      if (item && participating(hit)) next = setCharges(next, item.id, amount(hit, chargeLimit(item)));
    }
    if (next !== draft) save(next);
    if (changed) inventory.setOwned(selected);
    if (rosterChanges) inventory.setRecruited?.(roster);
    if (materialChanges.length) {
      const nextMaterials = { ...materials };
      for (const { item, quantity } of materialChanges) {
        if (quantity) nextMaterials[item.id] = quantity;
        else delete nextMaterials[item.id];
      }
      inventory.setMaterials?.(nextMaterials);
    }
    close(true);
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
          const image = drawFrame(canvas, video, video.videoWidth, video.videoHeight);
          const panel = ownedPanel(image);
          if (kind === 'operator') {
            if (operatorDrawer(image)) {
              const prior = rosterPage.current, at = performance.now();
              const scan = scanRoster(operatorCount(image), readOperators(image, operators ?? []), inventory.recruited ?? [],
                prior && at - prior.at < 2500 ? prior : undefined);
              rosterPage.current = { ...scan.page, at };
              frame = scan.hits;
            } else {
              rosterPage.current = undefined;
              frame = readOperators(image, operators ?? [], true);
            }
          } else if (kind === 'collectible' && panel === kind) {
            frame = readDrawer(image, inventory.artifacts).map(hit => ({ ...hit, ownedView: true }));
          } else frame = readInventory(image, kind);
          if (kind === 'movement' && panel === kind) {
            frame = [...reconcileView(image, kind, frame, heldParts(draft, materials)),
              ...reconcileView(image, 'collectible', readMapCollectibles(image), owned)];
          }
        }
      } catch { /* Resizing the shared window can hide the inventory. */ }
      finally { canvas.width = 0; }
      const now = performance.now();
      const prior = now - lastRead < 2500 ? previous : [];
      if (prior.length && frame.length) {
        const stable = confirmedHits(frame, prior);
        if (auto && stable.length) {
          const next = syncInventory(inventory, draft, data.artifacts, stable);
          if (next.owned !== owned) inventory.setOwned(next.owned);
          if (next.recruited && next.recruited !== inventory.recruited) inventory.setRecruited?.(next.recruited);
          if (next.materials && next.materials !== materials) inventory.setMaterials?.(next.materials);
          if (next.draft !== draft) save(next.draft);
        }
        update(seen => collectHits(seen, frame, prior));
      }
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
  }, [kind, operators, scanning, session, stop, draft, materials, owned, auto, data, inventory, save]);

  async function screenshot(file: File) {
    read(true);
    const canvas = document.createElement('canvas');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size >= 20_000_000) throw new Error();
      const bitmap = await createImageBitmap(file);
      try {
        if (!active.current) return;
        const image = drawFrame(canvas, bitmap, bitmap.width, bitmap.height);
        let frame = kind === 'operator' ? readOperators(image, operators ?? [], true) :
          kind === 'collectible' && ownedPanel(image) === kind ? readDrawer(image, artifacts) : readInventory(image, kind);
        if (kind === 'movement' && ownedPanel(image) === kind) {
          frame = [...reconcileView(image, kind, frame, heldParts(draft, materials)),
            ...reconcileView(image, 'collectible', readMapCollectibles(image), owned)];
        }
        if (!frame.length && kind !== 'operator') {
          frame = readInventory(drawFrame(canvas, bitmap, bitmap.width, bitmap.height, 168), kind);
        }
        update(seen => collectHits(seen, frame));
        message(frame.length ? '' : T.empty);
      } finally { bitmap.close(); }
    } catch { message(T.invalid); }
    finally { canvas.width = 0; read(false); }
  }

  const collectible = (item: Inventory['artifacts'][number]) => {
    const ownedBefore = owned.includes(item.id);
    return <button key={item.id} className={`btn-bare ${css.pick} ${css.collectible}`} aria-pressed={picked(item.id)}
      disabled={scanning || reading} onClick={() => {
        const next = { ...selection, [item.id]: !picked(item.id) };
        const family = groups.find(hit => hit.variants?.includes(item.id));
        // Correcting a suggested variant must not add both versions.
        if (next[item.id]) for (const id of family?.variants ?? []) {
          if (!family?.similar && id !== item.id && !owned.includes(id)) next[id] = false;
        }
        choose(next);
      }}>
      {item.icon && <ContentImg src={item.icon} width={36} height={36} alt="" />}
      <span>{item.name} {routeNote(route, item.id)}
        {groups.some(hit => hit.suggested === item.id) && <span className={css.relevant}>Title match · verify effect</span>}
        {item.description && <span className={css.effect}>{item.description}</span>}
      </span>
      <b>{ownedBefore ? picked(item.id) ? T.held : T.removed : picked(item.id) ? '✓ ' + T.new : '+'}</b>
    </button>;
  };
  return <BattleplanDialog className={css.inventory} label={F.scan} onClose={() => close()} headerAction={session &&
    <button className="btn ghost btn-sm" onClick={() => stop()}>{T.stop}</button>}>
    <div className={css.stack}>
      <p>{T.ready} {auto && session ? 'Clear matches save automatically. Review uncertain matches below.' : T.local} {session && T.paused}</p>
      <SegmentedControl label={T.kind} className={css.scanModes} value={kind}
        options={screens.map(mode => ({ ...mode, disabled: scanning || reading,
          ariaLabel: mode.label, label: mode.label + ((mode.value === 'movement' ? passive : mode.value === 'operator' ? detected : suggestions).length ? ' •' : '') }))} onChange={value => { select(value); message(''); filter(''); }} />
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
      <p role="status">{scanning ? T.scanning : notice} {onScreen.length > 0 && <>{onScreen.reduce((n, hit) => n + (hit.copies ?? 1), 0)} {T.detected}. {!scanning && T.select}</>}</p>
      {!scanning && !dirty && hits.length > 0 && <p role="status" className={css.explain}>
        {hits.every(hit => hit.material ? materials?.[hit.id] === hit.copies : hit.kind === 'movement' ?
          existing(hit) && draft.uses[hit.id] === hit.charges : recruited.includes(hit.id) ||
          (hit.variants ?? [hit.id]).some(id => owned.includes(id))) ? 'Already in applied inventory.' : 'No changes selected. Check the matching items and variants below.'}
      </p>}
      {!scanning && dirty && <p className={css.explain}>
        {T.pendingSummary} · {T.movement} {changing} · Other parts {materialChanges.length} · {T.relics} {added} {T.additions}, {removed} {T.removals}. {rosterChanges > 0 && <>Operators · {rosterChanges} changed. </>}{T.both}
      </p>}
      {!scanning && <div className={css.row}>
        <button className="btn primary" disabled={!dirty || reading} onClick={apply}>{T.apply}</button>
        <button className="btn ghost" onClick={() => close()}>{T.cancel}</button>
      </div>}
      {!scanning && kind === 'collectible' && found.length > 0 && owned.some(id => picked(id) &&
        !found.some(item => item.id === id || item.variants?.includes(id))) &&
        <button className="btn ghost" onClick={() => {
          const next = { ...selection };
          for (const id of owned) if (!found.some(item => item.id === id || item.variants?.includes(id))) next[id] = false;
          choose(next);
        }}>Mark unscanned collectibles for removal</button>}
      {kind === 'movement' && catalog.length > 0 && <>
        <p>Open Receptacle to scan parts and the visible collectible bar. Check quantities across scrolls.</p>
        {[...passive, ...hits].some(hit => hit.partial) && <p className={css.warning}>Partial view. Check duplicates and adjust quantities below.</p>}
        {!scanning && <>
          <SearchInput label="Find missing parts" placeholder="Find missing parts" value={search} onChange={filter} />
          {search.trim() && catalog.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()) &&
            !materialRows.some(row => row.item.id === item.id)).map(item =>
            <button key={item.id} className="btn" onClick={() => {
              count({ ...counts, [item.id]: 1 });
              filter('');
            }}>+ {item.name}</button>)}
        </>}
      </>}
      {kind === 'movement' && parts.length > 0 && <>
        {passive.length > 0 && <p>{T.suggestions}</p>}
        <p className="hint">{T.counts} {parts.some(existing) && T.protected} {draft.checkCharges && T.pending}</p>
        {parts.map(hit => {
          const item = data.artifacts.find(item => item.id === hit.id)!;
          const n = amount(hit, chargeLimit(item));
          const ignore = !participating(hit);
          return <div key={item.id} className={css.scanItem}>
            {item.icon && <ContentImg src={item.icon} width={40} height={40} alt="" />}
            <div>
              <strong>{item.name}</strong>
              {hit.removed && <p className={css.warning}>No longer in Receptacle · set to zero</p>}
              {absent.includes(hit.id) && <button className="btn ghost btn-sm" disabled={scanning || reading} onClick={() => {
                include({ ...included, [hit.id]: true });
                count({ ...counts, [hit.id]: 0 });
              }}>Mark spent</button>}
              {hit.copies && <p>{hit.copies} cards visible · {n === undefined ? 'check total uses' : n + ' uses total'}</p>}
              {existing(hit) && <p>{T.before} · {draft.uses[item.id] ?? T.missing}</p>}
              {item.random && <p className="hint">{T.skipped}</p>}
              <div className={css.row}>
                <span>{T.used}</span>
                <SegmentedControl className={css.scanModes} label={item.name + ' · ' + T.used} value={n ?? -1}
                  options={Array.from({ length: chargeLimit(item) + 2 }, (_, i) => ({ value: i - 1, label: i ? String(i - 1) : '?',
                    ariaLabel: i ? String(i - 1) : T.missing, disabled: ignore || scanning || reading }))}
                  onChange={v => count({ ...counts, [item.id]: v === -1 ? undefined : v })} />
                <button className="btn ghost btn-sm" disabled={scanning || reading}
                  onClick={() => include({ ...included, [item.id]: ignore })}>{ignore ? T.keep : T.ignore}</button>
              </div>
            </div>
          </div>;
        })}
      </>}
      {kind === 'movement' && materialRows.length > 0 && <>
        <strong>Other parts</strong>
        {materialRows.map(({ item, before, quantity }) => <div key={item.id} className={css.item}>
          <ContentImg src={item.icon} width={36} height={36} alt="" />
          <div><strong>{item.name}</strong>
            {quantity !== before && <p>{T.before} · {before}</p>}
          </div>
          <div className={css.row}>
            {[-1, 0, 1].map(delta => delta ? <button key={delta} className="btn btn-sm"
              aria-label={(delta > 0 ? 'Add ' : 'Remove ') + item.name}
              disabled={scanning || reading || quantity + delta < 0 || quantity + delta > 10}
              onClick={() => count({ ...counts, [item.id]: quantity + delta })}>{delta > 0 ? '+' : '−'}</button>
              : <strong key={delta}>×{quantity}</strong>)}
          </div>
        </div>)}
      </>}
      {kind === 'operator' && operators && <>
        <p>Open Operator on the map for automatic sync. Scroll slowly through every column to check the full roster. Battle and squad scans need review.</p>
        {!scanning && <SquadPicker operators={operators} selected={roster} detected={detected}
          toggle={id => choose({ ...selection, [id]: !roster.includes(id) })} />}
      </>}
      {kind === 'collectible' && <>
        {!scanning && <SearchInput label={T.search} placeholder={T.search} value={search} onChange={filter} />}
        {suggestions.length > 0 && <p>{T.suggestions}</p>}
        {!search.trim() && groups.map(hit => <div key={hit.id} className={css.stack}>
          <strong>{hit.similar ? 'Similar icons · choose the item you own' : T.variants}</strong>
          {!hit.suggested && <p>Compare the effect below, or scan the expanded collectible card.</p>}
          {artifacts.filter(item => hit.variants?.includes(item.id)).map(collectible)}
        </div>)}
        {options.map(collectible)}
        {search.trim() && !options.length && <p>{T.noMatch}</p>}
      </>}
    </div>
  </BattleplanDialog>;
}
