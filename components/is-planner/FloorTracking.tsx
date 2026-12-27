import { useCallback, useEffect, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { floorData, type FieldGuide, type FloorMaps } from '@/lib/is-planner/guide';
import type { FloorDraft } from '@/lib/is-planner/floorDraft';
import { applyObservation, cameraReference, scanBoard, stableBoard } from '@/lib/is-planner/liveFloor';
import { verifyRoads, type Road, type RoadEvidence } from '@/lib/is-planner/roadEvidence';
import { readMapCollectibles, readMapEquipment, type InventoryHit } from '@/lib/is-planner/visionInventory';
import { gameWindow, drawFrame } from '@/lib/is-planner/liveWindow';
import type { FloorObservation } from '@/lib/is-planner/mapCapture';
import { ObservationSummary } from './FloorCapture';
import css from './FloorCapture.module.css';
import { FloorPosition, type Position } from './FloorPosition';
import { FLOOR as F, coord, layoutText } from './floorStrings';

const T = {
  open: 'Track window', confirm: 'Start tracking', pause: 'Pause', resume: 'Resume', stop: 'Stop',
  setup: 'Start on the first tile. Already moving? Set your position below.',
  recovery: 'Showing the last confirmed map. Show your marker and a known tile, or set your position.',
  following: 'The next floor opens automatically when its map is clear. Switching floors by hand pauses tracking.',
  detected: 'Floor', unclear: 'in view. Show your marker and the boss or exit, or select that floor by hand.',
  saved: 'already has a saved map. Select that floor to resume or start over.',
  finding: 'Hold your player marker still on this tile. Keep all four white corners visible.',
  align: 'Confirm position', automatic: 'Automatic',
  privacy: 'Only the selected window is read on this device. No audio, image uploads or recordings.',
  check: 'Check the match. Tracking updates position, readable Energy and revealed tiles. Repeated clear views can correct connections for this run.',
  local: 'Tracking window', waiting: 'Waiting for map', reading: 'Looking for the map…',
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
  owned?: string[];
  enabled: boolean;
  change: (floor: number, draft: FloorDraft) => void;
};

export function useFloorTracking({ guide, floor, maps, owned, enabled, change }: Options) {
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
  const offered = useRef(new Set<string>());
  const lastStrip = useRef<{ at: number; hits: InventoryHit[] } | undefined>(undefined);
  const [roads, setRoads] = useState<Road[]>([]);
  const manual = useRef(new Map<number, Set<number>>());
  const accepted = useRef(floor);
  const template = layouts.find(layout => layout.id === draft?.layout);
  const allowed = enabled && (!draft || !!template);
  const live = phase === 'live';
  const resetEvidence = useCallback(() => {
    evidence.current = undefined;
    lastStrip.current = undefined;
    setRoads(current => current.length ? [] : current);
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
    suggest([]);
    resetEvidence();
    anchor.current = undefined;
    // A manual floor selection is for review or correction. Let the user
    // decide when the camera should be allowed to write to this map.
    if (live) pause();
  }, [draft, floor, live, pause, resetEvidence]);

  useEffect(() => {
    if (shared.current) owned?.forEach(id => offered.current.add(id));
  }, [owned, live]);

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
    let previous: ReturnType<typeof scanBoard> | undefined;
    let older: typeof previous;
    let misses = 0;
    // Offer repeated HUD icons only while the map itself is recognized.
    // Explicitly dismissed or edited items stay quiet for this session.
    function checkStrip(frame: ImageData) {
      if (!owned) return;
      const now = performance.now();
      const prior = lastStrip.current;
      if (prior && now - prior.at < 2000) return;
      const found = readMapCollectibles(frame);
      const item = readMapEquipment(frame);
      if (item) found.push(item);
      lastStrip.current = { at: now, hits: found };
      if (!prior || now - prior.at > 4200) return;
      const confirmedItem = item && prior.hits.some(p => p.id === item.id && p.charges === item.charges) ? item : undefined;
      const review = found.filter(hit => {
        if (!prior.hits.some(p => hit.id === p.id && hit.charges === p.charges)) return false;
        if (hit.kind === 'movement') {
          const key = [floor, hit.id, hit.charges ?? '?'].join('/');
          if (offered.current.has(key)) return false;
          // An unreadable badge must not erase a clear pending suggestion.
          if (hit.charges !== undefined) offered.current.add([floor, hit.id, '?'].join('/'));
          offered.current.add(key);
          const known = maps[floor]?.uses[hit.id];
          return hit.charges === undefined ? known === undefined && !maps[floor]?.unknownUses?.includes(hit.id)
            : hit.charges !== known;
        }
        if ((hit.variants ?? [hit.id]).some(id => offered.current.has(id) || owned.includes(id))) return false;
        offered.current.add(hit.id);
        return true;
      });
      if (review.length || confirmedItem?.charges !== undefined) suggest(items => {
        const remaining = items.filter(hit => !confirmedItem || hit.id !== confirmedItem.id || hit.charges === confirmedItem.charges);
        if (review.length) return [...remaining, ...review];
        return remaining.length === items.length ? items : remaining;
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
        resetEvidence();
        setMessage(T.waiting);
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
          current = scanBoard(image, guide, floor, position?.layout ?? template, position?.current ?? anchor.current);
        }
      } catch {
        // Resizing a window or switching scenes can temporarily hide the map.
      } finally {
        canvas.width = 0;
      }
      // Count each raw sample once. Requiring a confirmed layout keeps
      // provisional floor matches and re-anchoring out of the saved graph.
      const draft = maps[floor];
      const checked = live && draft && template && (current?.found?.layout.floor ?? 2) === floor &&
        current?.found?.layout.id === template.id
        ? verifyRoads(evidence.current, draft, current.found, performance.now()) : undefined;
      evidence.current = checked?.evidence;
      if (live) {
        const verified = checked?.roads ?? [];
        setRoads(last => last.length === verified.length && last.every((road, i) =>
          road.a === verified[i].a && road.b === verified[i].b && road.connected === verified[i].connected) ? last : verified);
      }
      const stable = stableBoard(floor, live, current, previous, older);
      if (live && stable && image && (stable.layout.floor ?? 2) === floor && stable.layout.id === template?.id) {
        checkStrip(image);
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
        expectFrame();
        anchor.current = cameraReference(stable, anchor.current);
        accepted.current = number;
        if (number !== floor) { resetEvidence(); suggest([]); }
        const next = applyObservation(stable, checked?.draft ?? saved, manual.current.get(number));
        if (next !== saved) change(number, next);
        setMessage(stable.energy === undefined ? T.energy : '');
      } else if (indicated && indicated !== floor) {
        setMessage([T.detected, indicated, maps[indicated] ? T.saved : T.unclear].join(' '));
      } else if (live && ++misses >= 3) setMessage(T.waiting);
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
  }, [allowed, live, phase, position, result, floor, guide, maps, owned, template, change, resetEvidence, stop, inventory]);

  function openInventory() {
    resetEvidence();
    const session = shared.current;
    if (session) session.track.enabled = false;
    setInventory(live && session ? session : null);
  }
  function closeInventory() {
    suggest([]);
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

  const waiting = live && (message === T.waiting || message.startsWith(T.detected));
  const note = live && <p role="status" className={css.status} data-lost={waiting || undefined}>
    {message === T.waiting ? T.recovery : message || T.following}
  </p>;
  const controls = !allowed ? null : live || phase === 'paused' ? <div className={css.tracking}>
    <strong>{waiting ? T.waiting : live ? T.local : T.paused}</strong>
    {live && <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => locate()}>{F.setPosition}</button>}
    <button type="button" className="btn btn-sm" onClick={live ? pause : resume}>{live ? T.pause : T.resume}</button>
    <button type="button" className="btn btn-sm" onClick={() => stop()}>{T.stop}</button>
  </div> : <>
    <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={start}>{T.open}</button>
    {phase === 'off' && message && <span role="status" className="hint">{message}</span>}
    {phase !== 'off' && <ImportDialog title={phase === 'align' ? F.setPosition : T.open} onClose={() => stop()}>
      <div className={css.capture}>
        <p>{T.privacy}</p>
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
          {result && <button type="button" className="btn primary" onClick={() => {
            anchor.current = result;
            const number = result.layout.floor ?? 2;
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
  return { controls, note, candidates, inventory, openInventory, closeInventory, roads, live, sharing: phase !== 'off', edit, stop, hint: T.move };
}
