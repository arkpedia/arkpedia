import MapIcon from './MapIcon';
import { findMarker } from '@/lib/is-planner/visionGrid';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { floorData, type FieldGuide, type FloorMaps } from '@/lib/is-planner/guide';
import type { FloorDraft } from '@/lib/is-planner/floorDraft';
import { applyObservation, cameraReference, scanBoard, stableBoard } from '@/lib/is-planner/liveFloor';
import { verifyRoads, settledRoads, type RoadEvidence } from '@/lib/is-planner/roadEvidence';
import { heldParts, operatorCount, reconcileView, scanRoster, type RosterPage } from '@/lib/is-planner/ownedView';
import { rewardCatalogue } from '@/lib/is-planner/advice';
import { rewardSlots } from '@/lib/is-planner/visionTitle';
import { offerKey, readLiveOffers, type LiveOffers } from '@/lib/is-planner/liveOffers';
import { operatorDrawer, readOperators } from '@/lib/is-planner/visionSquad';
import type { Inventory } from './FloorInventory';
import { confirmedHits, syncInventory } from '@/lib/is-planner/inventory';
import { ownedPanel, readDrawer, readMapCollectibles, readMapEquipment, type InventoryHit } from '@/lib/is-planner/visionInventory';
import { gameWindow, drawFrame } from '@/lib/is-planner/liveWindow';
import type { FloorObservation } from '@/lib/is-planner/mapCapture';
import { ObservationSummary } from './FloorCapture';
import css from './FloorCapture.module.css';
import { FloorPosition, type Position } from './FloorPosition';
import { FLOOR as F, coord, layoutText } from './floorStrings';

const T = {
  open: 'Track window', confirm: 'Start tracking', pause: 'Pause', resume: 'Resume', stop: 'Stop',
  setup: 'Zoom out to show the exits or boss. If several layouts fit, use Set position.',
  recovery: 'Showing the last confirmed map. Show your marker and a known tile, or set your position.',
  detected: 'Floor', unclear: 'in view. Show your marker and the boss or exit, or select that floor by hand.',
  saved: 'already has a saved map. Select that floor to resume or start over.',
  finding: 'Hold your player marker still on this tile. Keep all four white corners visible.',
  align: 'Confirm position', automatic: 'Automatic',
  privacy: 'Only the selected window is read on this device. No audio, image uploads or recordings.',
  check: 'Check the match. Tracking updates position, readable Energy and revealed tiles. Confirmed connections stay saved for this map.',
  held: 'Map hidden · last confirmed position', local: 'Tracking window', waiting: 'Checking marker', reading: 'Looking for the map…',
  energy: 'Energy unread · check manually', paused: 'Paused · window still shared',
  stopped: 'Window sharing ended.', failed: 'Choose a game window. Tabs and entire screens are excluded.',
  unavailable: 'Use a supported desktop browser on a secure page, or choose a screenshot with Read map.',
  move: 'Move in the game. Pause tracking to enter a move by hand.',
  confirmLayout: 'Confirmed layout', cancel: 'Cancel',
};

export type Sharing = Awaited<ReturnType<typeof gameWindow>>;
type Phase = 'off' | 'starting' | 'review' | 'live' | 'paused' | 'align';
type Options = {
  guide: FieldGuide;
  floor: number;
  maps: FloorMaps;
  run?: Inventory;
  autoInventory?: boolean;
  enabled: boolean;
  change: (floor: number, draft: FloorDraft) => void;
};

export function useFloorTracking({ guide, floor, maps, run, autoInventory = false, enabled, change }: Options) {
  const { owned, operators, recruited, materials, artifacts, parts } = run ?? {};
  const offerItems = useMemo(() => rewardCatalogue(artifacts, guide.floor2?.artifacts, parts), [artifacts, guide, parts]);
  const [auto, setAuto] = useState(autoInventory);
  const draft = maps[floor];
  const layouts = floorData(guide, floor)!.layouts;
  const [phase, setPhase] = useState<Phase>('off');
  const [inventory, setInventory] = useState<Sharing | null>();
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<FloorObservation>();
  const anchor = useRef<FloorObservation | undefined>(undefined);
  const [position, setPosition] = useState<Position>();
  const controller = useRef<AbortController | undefined>(undefined);
  const shared = useRef<Sharing | undefined>(undefined);
  const evidence = useRef<RoadEvidence | undefined>(undefined);
  const [candidates, suggest] = useState<InventoryHit[]>([]);
  const [offers, setOffers] = useState<LiveOffers>();
  const offered = useRef(new Set<string>());
  const [energyMissing, setEnergyMissing] = useState(false);
  const lastStrip = useRef<{ at: number; hits: InventoryHit[]; page?: RosterPage } | undefined>(undefined);
  const roads = settledRoads(draft);
  const manual = useRef(new Map<number, Set<number>>());
  const accepted = useRef(floor);
  const atTrader = draft?.current != null && ['BATTLE_SHOP', 'SCRAP_SHOP'].includes(draft.nodes[draft.current]);
  const template = layouts.find(layout => layout.id === draft?.layout);
  const allowed = enabled && (!draft || !!template);
  const live = phase === 'live';
  const resetEvidence = useCallback(() => {
    setOffers(undefined);
    evidence.current = undefined;
    lastStrip.current = undefined;
  }, []);
  const stop = useCallback((note = '') => {
    resetEvidence();
    controller.current?.abort();
    offered.current.clear();
    suggest([]);
    setInventory(undefined);
    shared.current = undefined;
    anchor.current = undefined;
    setPosition(undefined);
    setResult(undefined);
    setPhase('off');
    setMessage(note);
  }, [resetEvidence]);
  const pause = useCallback(() => {
    resetEvidence();
    if (!shared.current) return;
    shared.current.track.enabled = false;
    setMessage('');
    setPhase('paused');
  }, [resetEvidence]);
  useEffect(() => {
    if (!allowed) stop();
    const leave = () => stop();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      controller.current?.abort();
      shared.current = undefined;
      anchor.current = undefined;
      evidence.current = undefined;
    };
  }, [allowed, stop]);
  // Resume only after closing the inventory or returning to live mode.
  // A map render (e.g. changing floors by hand) must never re-enable a
  // track just paused to protect the destination from camera updates.
  useEffect(() => {
    if (live && inventory === undefined && shared.current) shared.current.track.enabled = true;
  }, [inventory, live]);
  useEffect(() => {
    if (!draft) manual.current.delete(floor);
    if (accepted.current === floor) return;
    accepted.current = floor;
    suggest(items => items.filter(hit => hit.kind !== 'movement'));
    resetEvidence();
    anchor.current = undefined;
    // A manual floor selection is for review or correction. Let the user
    // decide when the camera should be allowed to write to this map.
    if (live) pause();
  }, [draft, floor, live, pause, resetEvidence]);

  useEffect(() => {
    if (shared.current) {
      // Dropped items can be offered again after being reacquired.
      offered.current.clear();
    }
  }, [owned, recruited, materials, live]);

  // Use the latest draft after any map update from the same frame.
  useEffect(() => {
    if (!auto || !live || !allowed || !run || !draft || inventory !== undefined ||
        !candidates.length || accepted.current !== floor || draft.floor !== floor) return;
    const next = syncInventory(run, draft, floorData(guide, floor)!.artifacts, candidates);
    if (next.owned !== run.owned) run.setOwned(next.owned);
    if (next.recruited && next.recruited !== run.recruited) run.setRecruited?.(next.recruited);
    if (next.materials && next.materials !== run.materials) run.setMaterials?.(next.materials);
    if (next.draft !== draft) change(floor, next.draft);
    if (next.review.length < candidates.length) suggest(next.review);
  }, [auto, live, allowed, run, draft, inventory, candidates, floor, guide, change]);

  async function start() {
    if (!navigator.mediaDevices?.getDisplayMedia) return setMessage(T.unavailable);
    anchor.current = undefined;
    const request = new AbortController();
    controller.current = request;
    setMessage(T.reading);
    setPhase('starting');
    try {
      const capture = await gameWindow(request.signal, () => stop(T.stopped));
      if (request.signal.aborted) return;
      shared.current = capture;
      setPhase('review');
    } catch {
      if (!request.signal.aborted) stop(T.failed);
    }
  }

  // Discard pixels immediately. Only distinct video frames can count
  // towards a correction, including on browsers without frame callbacks.
  useEffect(() => {
    const session = shared.current;
    if (!allowed || !session || (!live && phase !== 'review' && !position)) return;
    const { video, track } = session;
    if (result || inventory !== undefined) return;
    const canvas = document.createElement('canvas');
    const survey = live && template ? { settled: settledRoads(maps[floor]) } : false;
    let previous: ReturnType<typeof scanBoard> | undefined;
    let older: typeof previous;
    let misses = 0;
    let priorOffers: string | undefined;
    // Inventory and Operator drawers have separate cues and must agree across
    // adjacent frames. The inventory pass never moves the player.
    // Explicitly dismissed or edited items stay quiet for this session.
    function checkStrip(frame: ImageData, map: boolean) {
      if (!owned || !map && rewardSlots(frame).length) return;
      const now = performance.now();
      const prior = lastStrip.current;
      // The map can be visible for less than two seconds between nodes.
      // Sample the footer on consecutive tracking frames for prompt additions.
      const panel = map ? undefined : ownedPanel(frame);
      const roster = !map && operatorDrawer(frame);
      const found: InventoryHit[] = [];
      let page: RosterPage | undefined;
      if (map || roster || panel === 'movement') {
        found.push(...reconcileView(frame, 'collectible', readMapCollectibles(frame, roster), owned));
      }
      if (panel) {
        const rows = readDrawer(frame, artifacts);
        if (panel === 'movement') found.push(...reconcileView(frame, panel, rows, maps[floor] ? heldParts(maps[floor], materials) : []));
        else found.push(...rows.map(row => ({ ...row, ownedView: true })));
      } else if (roster && operators?.length) {
        // Terrain and cooldown timers can resemble faces in empty deployment slots.
        const scan = scanRoster(operatorCount(frame), readOperators(frame, operators), recruited ?? [],
          prior && now - prior.at < 4200 ? prior.page : undefined);
        page = scan.page;
        found.push(...scan.hits);
      } else if (live && !map && operators?.length) {
        // Combat can confirm additions, never the absence of an operator.
        // Require a familiar face or two distinct matching deployment cards.
        const cards = readOperators(frame, operators, false, true);
        if (cards.length >= 2 || cards.some(card => recruited?.includes(card.id))) {
          found.push(...cards.map(card => ({ ...card, ownedView: true, partial: true })));
        }
      }
      const item = map ? readMapEquipment(frame) : undefined;
      // The equipped icon represents only one card, even if a second
      // copy of that item is present in the Receptacle.
      if (item) found.push({ ...item, ownedView: item.charges !== undefined, partial: true });
      lastStrip.current = { at: now, hits: found, page };
      if (!prior || now - prior.at > 4200) return;
      const consistent = confirmedHits(found, prior.hits);
      const confirmed = consistent.filter(hit => hit.kind === 'movement' && hit.charges !== undefined);
      const review = consistent.filter(hit => {
        if (hit.removed) {
          const key = 'remove/' + floor + '/' + hit.id;
          if (offered.current.has(key)) return false;
          offered.current.add(key);
          return true;
        }
        if (hit.material) {
          const key = [hit.id, hit.copies].join('/');
          if (!materials || (hit.partial && materials[hit.id] >= (hit.copies ?? 1)) || materials[hit.id] === hit.copies || offered.current.has(key)) return false;
          offered.current.add(key);
          return true;
        }
        if (hit.kind === 'movement') {
          const key = [floor, hit.id, hit.charges ?? '?'].join('/');
          if (offered.current.has(key) && !auto) return false;
          // An unreadable badge must not erase a clear pending suggestion.
          if (hit.charges !== undefined) offered.current.add([floor, hit.id, '?'].join('/'));
          offered.current.add(key);
          if (auto && maps[floor]?.checkCharges && hit.ownedView && !hit.partial && hit.charges !== undefined) return true;
          const known = maps[floor]?.uses[hit.id];
          return hit.charges === undefined ? known === undefined && !maps[floor]?.unknownUses?.includes(hit.id)
            : hit.charges !== known && !(hit.partial && known !== undefined && known > hit.charges);
        }
        if ((hit.variants ?? [hit.id]).some(id => owned.includes(id) || recruited?.includes(id))) return false;
        const key = hit.variants ? 'review/' + hit.id + '/' + (hit.suggested ?? '') : hit.ownedView ? 'owned/' + hit.id : hit.id;
        if (offered.current.has(key)) return false;
        offered.current.add(hit.id);
        offered.current.add(key);
        return true;
      });
      if (review.length || confirmed.length) suggest(items => {
        const keep = items.filter(hit => !review.some(row => row.id === hit.id || !row.variants && hit.variants?.includes(row.id)) &&
          !confirmed.some(row => row.id === hit.id && hit.charges !== row.charges));
        const merged = review.map(row => {
          const prior = items.find(item => item.id === row.id);
          return row.partial && prior && (prior.copies ?? 1) > (row.copies ?? 1) ? prior : row;
        });
        return review.length ? [...keep, ...merged] : keep.length === items.length ? items : keep;
      });
    }
    let timer = 0;
    let nextFrame = 0;
    let stalled = 0;
    let lastTime = -1;
    function expectFrame() {
      window.clearTimeout(stalled);
      if (live) stalled = window.setTimeout(() => {
        previous = older = undefined;
        evidence.current = undefined;
        lastStrip.current = undefined;
        priorOffers = undefined;
        setOffers(undefined);
        setMessage(T.held);
      }, 3000);
    }
    function read() {
      if (controller.current?.signal.aborted || session !== shared.current || !track.enabled) return;
      if (track.readyState !== 'live' || track.getSettings().displaySurface !== 'window') return stop(T.stopped);
      if (!video.requestVideoFrameCallback && video.currentTime === lastTime) {
        timer = window.setTimeout(sample, 650);
        return;
      }
      lastTime = video.currentTime;
      let current: typeof previous;
      let image: ImageData | undefined;
      try {
        if (video.readyState >= 2 && !track.muted) {
          image = drawFrame(canvas, video, video.videoWidth, video.videoHeight);
          // Never let a false footer match block the marker detector.
          // A covered board must still pass the independent layout checks.
          current = scanBoard(image, guide, floor, position?.layout ?? template, position?.current ?? anchor.current, phase === 'review' || !template, survey);
        }
      } catch {
        // Resizing a window or switching scenes can temporarily hide the map.
      } finally {
        canvas.width = 0;
      }
      // Count each raw sample once. Requiring a confirmed layout keeps
      // provisional floor matches and re-anchoring out of the saved graph.
      const draft = maps[floor];
      const checked = live && draft && template && current?.found?.roads?.length && (current.found.layout.floor ?? 2) === floor &&
        current?.found?.layout.id === template.id
        ? verifyRoads(evidence.current, draft, current.found, performance.now()) : undefined;
      evidence.current = checked?.evidence;
      const stable = stableBoard(floor, live, current, previous, older);
      let view: LiveOffers | undefined;
      if (live && operators) {
        // Reuse the same distinct samples as tracking, including before
        // the first map. Never capture again on a separate timer.
        view = image && !current?.found ? readLiveOffers(image, operators, offerItems, atTrader) : undefined;
        const key = offerKey(view);
        if (stable || key === priorOffers) setOffers(last => offerKey(last) === key ? last : view);
        priorOffers = key;
      }
      // The collectibles drawer leaves the marker visible on some boards.
      // Prefer the expanded card over a second icon-only HUD reading.
      // A fresh share can begin in combat or mid-inventory. Keep
      // proposals for review, without changing the run before confirmation.
      if (view) {
        // Never run deployment-card detection on a known offer screen.
        lastStrip.current = undefined;
      } else if (phase === 'review' && image && !current?.found) {
        checkStrip(image, false);
      } else if (live && image && ownedPanel(image)) {
        checkStrip(image, false);
      } else if (live && stable && image && (stable.layout.floor ?? 2) === floor && stable.layout.id === template?.id) {
        checkStrip(image, true);
      } else if (live && image && !current?.found) {
        checkStrip(image, false);
      } else if (!current?.found || current.found.layout.id !== template?.id || (current.found.layout.floor ?? 2) !== floor) {
        lastStrip.current = undefined;
      }
      const indicated = current?.hud && current.hud === previous?.hud ? current.hud : undefined;
      older = previous;
      previous = current;
      const number = stable?.layout.floor ?? 2;
      const saved = maps[number];
      if (stable && number !== floor && saved) {
        setMessage([T.detected, number, T.saved].join(' '));
      } else if (stable && (!saved || saved.layout === stable.layout.id) && (!position ||
          number === floor && stable.layout.id === position.layout.id && stable.current === position.current)) {
        if (!live) {
          track.enabled = false;
          setResult(stable);
          return;
        }
        misses = 0;
        setEnergyMissing(stable.energy === undefined);
        expectFrame();
        anchor.current = cameraReference(stable, anchor.current);
        accepted.current = number;
        if (number !== floor) { resetEvidence(); suggest(items => items.filter(hit => hit.kind !== 'movement')); }
        const next = applyObservation(stable, checked?.draft ?? saved, manual.current.get(number));
        if (next !== saved) change(number, next);
        setMessage(stable.energy === undefined ? T.energy : '');
      } else if (indicated && indicated !== floor) {
        setMessage([T.detected, indicated, maps[indicated] ? T.saved : T.unclear].join(' '));
      } else if (live && ++misses >= 2) setMessage(current?.hud && image && findMarker(image) ? T.waiting : T.held);
      timer = window.setTimeout(sample, 650);
    }
    function sample() {
      if (video.requestVideoFrameCallback) nextFrame = video.requestVideoFrameCallback(read);
      else read();
    }
    expectFrame();
    sample();
    return () => {
      window.clearTimeout(stalled);
      window.clearTimeout(timer);
      if (nextFrame) video.cancelVideoFrameCallback(nextFrame);
      canvas.width = 0;
    };
  }, [allowed, atTrader, live, phase, position, result, floor, guide, maps, owned, operators, recruited, materials, artifacts, offerItems, template, change, resetEvidence, stop, inventory, auto]);

  // Advice is a separate, read-only path. An offer is never evidence of
  // ownership, even if the same frame is read multiple times.
  const readOffers = useCallback((recruit: boolean) => {
    const session = shared.current;
    if (!live || !session || inventory !== undefined) return [];
    const { track, video } = session;
    if (!track.enabled || track.muted || track.readyState !== 'live' ||
        track.getSettings().displaySurface !== 'window' || video.readyState < 2) return [];
    const canvas = document.createElement('canvas');
    try {
      const frame = drawFrame(canvas, video, video.videoWidth, video.videoHeight);
      const view = readLiveOffers(frame, operators ?? [], offerItems, atTrader);
      return view && (view.mode === 'Recruit') === recruit ? view.ids : [];
    } catch { return []; }
    finally { canvas.width = 0; }
  }, [inventory, live, operators, offerItems, atTrader]);

  function openInventory() {
    resetEvidence();
    const session = shared.current;
    if (session) session.track.enabled = false;
    setInventory(live && session ? session : null);
  }
  function closeInventory(applied = false) {
    if (applied) suggest([]);
    setInventory(undefined);
  }
  function locate(selection?: Position) {
    resetEvidence();
    if (!shared.current) return;
    shared.current.track.enabled = !!selection;
    setPosition(selection);
    setResult(undefined);
    setPhase('align');
  }
  function automatic() {
    if (!shared.current) return;
    shared.current.track.enabled = true;
    setPosition(undefined);
    setResult(undefined);
    setMessage(T.reading);
    setPhase('review');
  }
  function resume() {
    if (!shared.current) return;
    shared.current.track.enabled = true;
    if (result) setEnergyMissing(result.energy === undefined);
    setMessage(result ? result.energy === undefined ? T.energy : '' : T.reading);
    setPhase('live');
  }
  function edit(next: FloorDraft) {
    resetEvidence();
    if (draft) {
      // A pending passive suggestion must never outlive a manual correction.
      if (draft.uses !== next.uses || draft.unknownUses !== next.unknownUses) {
        suggest(items => items.filter(hit => hit.kind !== 'movement' || (
          draft.uses[hit.id] === next.uses[hit.id] && draft.unknownUses?.includes(hit.id) === next.unknownUses?.includes(hit.id))));
      }
      for (const id of Object.keys(draft.nodes).map(Number)) {
        if (!next.nodes[id]) {
          if (!manual.current.has(floor)) manual.current.set(floor, new Set());
          manual.current.get(floor)!.add(id);
        }
      }
      if (draft.current !== next.current) anchor.current = undefined;
      if (live && (draft.energy !== next.energy || draft.current !== next.current)) pause();
    }
    change(floor, next);
  }

  const comparing = live && !!offers && inventory === undefined;
  const hidden = live && (message === T.held || comparing);
  const waiting = live && !comparing && (message === T.waiting || message.startsWith(T.detected));
  const note = live && message && !hidden && <p role="status" className={css.status} data-lost={waiting || undefined}>
    {message === T.waiting ? T.recovery : message}
  </p>;
  const syncControl = run && <label className="check">
    <input type="checkbox" checked={auto} onChange={event => setAuto(event.target.checked)} />
    Auto-apply inventory
  </label>;
  const controls = !allowed ? null : live || phase === 'paused' ? <div className={css.tracking}>
    <strong role="status" data-live={live && !waiting || undefined}>{comparing ? T.local : hidden ? draft ? T.held : 'Waiting for first map' : waiting ? T.waiting : live ? T.local : T.paused}</strong>
    {syncControl}
    {live && <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => locate()}>{F.setPosition}</button>}
    <button type="button" className="btn btn-sm" onClick={live ? pause : resume}>{live ? T.pause : T.resume}</button>
    <button type="button" className="btn btn-sm" onClick={() => stop()}>{T.stop}</button>
  </div> : <>
    <button type="button" className="btn primary btn-sm" aria-haspopup="dialog" onClick={start}><MapIcon name="capture" size={16} />{T.open}</button>
    {phase === 'off' && message && <span role="status" className="hint">{message}</span>}
    {phase !== 'off' && <ImportDialog title={phase === 'align' ? F.setPosition : T.open} onClose={() => stop()}>
      <div className={css.capture}>
        <p>{T.privacy}</p>
        {syncControl}
        {auto && <p>Clear matches from owned screens sync after you start tracking. Review uncertain matches in Scan inventory.</p>}
        {phase === 'review' && candidates.length > 0 &&
          <p role="status">{candidates.length} inventory matches pending. {auto ? 'Clear matches will apply when tracking starts.' : 'Review after confirming the map.'}</p>}
        {result ? <>
          <strong>{F.floor} {result.layout.floor ?? 2} · {layoutText(result.layout)}</strong>
          <ObservationSummary result={result} />
          <p>{T.check}</p>
        </> : phase === 'align' ? position ? <>
          <strong>{F.layout} {position.layout.id} · {F.currentTile} {coord(position.current, position.layout.width)}</strong>
          <p role="status">{T.finding}</p>
        </> : <FloorPosition layouts={layouts} active={template} last={draft?.current} pick={locate} /> : <>
          <p role="status">{message}</p>
          <p>{F.marker} {template ? T.confirmLayout + ' ' + template.id : T.setup}</p>
        </>}
        <div className={css.controls}>
          {phase === 'review' && !result && run && <button type="button" className="btn primary" onClick={resume}>
            {draft ? 'Resume saved map' : 'Track from recruitment'}
          </button>}
          {result && <button type="button" className="btn primary" onClick={() => {
            anchor.current = result;
            const number = result.layout.floor ?? 2;
            if (number !== floor) suggest(items => items.filter(hit => !hit.removed && (hit.kind !== 'movement' || !draft)));
            accepted.current = number;
            change(number, applyObservation(result, maps[number], manual.current.get(number), !!position));
            setPosition(undefined);
            setResult(undefined);
            resume();
          }}>{position && draft ? T.align : T.confirm}</button>}
          {phase !== 'starting' && (phase !== 'align' || position) &&
            <button type="button" className="btn" onClick={() => locate()}>{position ? F.retryPosition : F.setPosition}</button>}
          {phase === 'align' && !position && <button type="button" className="btn" onClick={automatic}>{T.automatic}</button>}
          <button type="button" className="btn ghost" onClick={() => stop()}>{phase === 'align' ? T.stop : T.cancel}</button>
        </div>
      </div>
    </ImportDialog>}
  </>;
  return { controls, offers: live && inventory === undefined ? offers : undefined, readOffers, note, hidden, waiting, auto, energyMissing: live && energyMissing, candidates, inventory, openInventory, closeInventory, roads, live, sharing: phase !== 'off', edit, stop, hint: T.move };
}
