import { useCallback, useRef, useState, type RefObject } from 'react';
import { TERRA_LANDMARKS, tileTransform } from '@/lib/story/terraAtlas';
import { constructionFrame, constructionLift, constructionStep, constructionTiming, returnDuration, type ConstructionLift } from '@/lib/story/terraConstruction';
import preview from '@/lib/story/terraPreviews.json';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useTerraCue } from './useTerraSounds';

type Source = { image: HTMLImageElement; kind: 'tile' | 'cell'; lift: ConstructionLift };
type Scan = { id: string; source: Source; opening: boolean; waiting: boolean };
type Selection = { id?: string; source?: Source; pending: boolean };
const empty: Scan[] = [];

// Retain only the last decoded selection for its exit. A→B→A reuses both
// keyed scans, while an unrelated third selection retires the oldest one.
export function useStoryConstruction(enabled: boolean, id: string | undefined, ready: boolean,
  carry: string | undefined, grid: RefObject<HTMLImageElement | null>, arrived: boolean) {
  const tile = useRef<HTMLImageElement>(null);
  const previous = useRef<Selection | null>(null);
  const [scans, setScans] = useState(empty);
  const finish = useCallback((scan: Scan) => {
    setScans(current => current.includes(scan) ? current.filter(item => item !== scan) : current);
  }, []);
  useClientLayoutEffect(() => {
    if (!enabled) {
      previous.current = null;
      setScans(empty);
      return;
    }
    const old = previous.current;
    const changed = !!old && old.id !== id;
    const incoming = changed || !!old?.pending;
    const source: Source | undefined = id && ready && tile.current
      ? { image: tile.current, kind: 'tile', lift: constructionLift(id) }
      : id && carry && grid.current ? { image: grid.current, kind: 'cell', lift: constructionLift(id) } : undefined;
    previous.current = { id, source, pending: incoming && !!id && !source };
    if (!incoming) return;
    setScans(current => {
      const next: Scan[] = [];
      if (changed && old.id) {
        const prior = current.find(scan => scan.id === old.id);
        // A pending entrance has no pixels to unwind.
        const exiting = prior ? prior.waiting ? undefined : prior.source : old.source;
        if (exiting) next.push({ id: old.id, source: exiting, opening: false, waiting: !prior && !arrived });
      }
      if (!next.length) next.push(...current.filter(scan => !scan.opening && scan.id !== id));
      const existing = current.find(scan => scan.id === id);
      const entering = existing?.source ?? source;
      if (existing?.waiting && !existing.opening) {
        // Returned before departure. Keep the full image parked until
        // its replacement tile has decoded, then hand off with no scan.
        if (!source) next.push(existing);
      } else if (id && entering) {
        next.push(existing?.opening ? existing : { id, source: entering, opening: true, waiting: !existing && !arrived });
      }
      return next;
    });
  }, [enabled, id, ready, carry, grid, arrived]);
  useClientLayoutEffect(() => {
    if (!arrived) return;
    const waiting = (scan: Scan) => scan.waiting && (scan.opening || scan.id !== id);
    setScans(current => current.some(waiting)
      ? current.map(scan => waiting(scan) ? { ...scan, waiting: false } : scan) : current);
  }, [arrived, id]);
  // Paired exits and entrances share one voice. A fast reversal changes
  // the foreground clock without starting another sound. If the incoming
  // tile is still decoding, wait for its own painted frames.
  const front = scans.find(scan => !scan.waiting && (scan.opening || !id));
  const sound = useTerraCue('scan', enabled && !!front);
  const foreground = useRef(front);
  useClientLayoutEffect(() => { foreground.current = front; }, [front]);
  const listen = useCallback((scan: Scan, canvas: HTMLCanvasElement, phase: number, returning: number) => {
    if (scan !== foreground.current || !sound.current) return;
    const box = canvas.getBoundingClientRect();
    const shown = box.left < innerWidth && box.right > 0 && box.top < innerHeight && box.bottom > 0;
    sound.current(shown ? phase : null, returning);
  }, [sound]);
  return { tile, scans: enabled ? scans : empty, finish, listen };
}

function prepare(canvas: HTMLCanvasElement, { id, source: { image, kind, lift } }: Scan) {
  const grid = preview.localGrid;
  const pixels = kind === 'cell' ? grid.tilePixels : 384;
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No construction canvas');
  if (kind === 'cell') {
    const index = grid.keys.indexOf(id);
    ctx.drawImage(image, index % grid.columns * pixels, Math.floor(index / grid.columns) * pixels, pixels, pixels, 0, 0, pixels, pixels);
  } else ctx.drawImage(image, 0, 0, pixels, pixels);
  const source = ctx.getImageData(0, 0, pixels, pixels);
  const paint = constructionFrame(source.data, pixels);
  const frame = ctx.createImageData(pixels, pixels);
  return (phase: number) => {
    paint(frame.data, phase);
    ctx.putImageData(frame, 0, 0);
    canvas.dataset.progress = phase.toFixed(4);
    lift.update(phase);
  };
}

export function TerraStoryConstruction({ scan, finish, listen }: {
  scan: Scan; finish: (scan: Scan) => void; listen: ReturnType<typeof useStoryConstruction>['listen'];
}) {
  const { id, opening, source, waiting } = scan;
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(scan);
  const painter = useRef<ReturnType<typeof prepare> | null>(null);
  // Stagger the regional sheet only. A single selection starts with the flight tail.
  const { span } = constructionTiming(id);
  useClientLayoutEffect(() => { current.current = scan; }, [scan]);
  // Read the decoded art and compute the silhouette while the camera is
  // travelling. Keep the prepared pixels local to this keyed canvas.
  useClientLayoutEffect(() => {
    try { painter.current = prepare(canvas.current!, current.current); }
    catch { finish(current.current); return; }
    return () => { painter.current = null; };
  }, [source, finish]);
  useClientLayoutEffect(() => {
    const draw = painter.current;
    if (!draw || waiting) return;
    // Paint the first row and its matching cursor on the arrival frame,
    // without waiting for another animation frame on a busy device.
    let phase = current.current.opening ? 1 / canvas.current!.height : 1;
    let last = performance.now();
    draw(phase);
    let returning = 0;
    const tick = (now: number) => {
      const active = current.current;
      const elapsed = Math.max(0, Math.min(64, now - last));
      last = now;
      const next = constructionStep(phase, active.opening, elapsed, span);
      if (next !== phase) draw(phase = next);
      if (active.opening && phase === 1) {
        // Hold the fully painted model while the same cursor glides back
        // down. Only the SVG changes during this part of the clock.
        returning = Math.min(1, returning + elapsed / returnDuration);
        source.lift.update(1, returning);
      } else returning = 0;
      listen(active, canvas.current!, phase, returning);
      if (returning === 1 || (!active.opening && phase === 0)) { finish(active); return; }
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [source, span, finish, waiting, listen]);

  const model = TERRA_LANDMARKS[id];
  return <canvas ref={canvas} aria-hidden="true" data-story-build={waiting ? undefined : opening ? 'in' : 'out'} data-hologram={waiting ? undefined : id}
    data-delay-ms={0} data-duration-ms={span}
    style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: opening ? 6 : 3,
      visibility: waiting && opening ? 'hidden' : undefined,
      width: model.size, height: model.size, transform: tileTransform(model) }} />;
}
