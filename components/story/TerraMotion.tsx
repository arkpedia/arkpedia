import { loadAssetImage } from '@/lib/assets/assetRetry';
import { memo, useRef, useState } from 'react';
import { TERRA_LANDMARKS, tileTransform } from '@/lib/story/terraAtlas';
import { requiresMapBacking, unpackMapMotion } from '@/lib/story/terraMotion';
import { homeOrbit } from '@/lib/story/terraOrbit';
import { LOCAL_STORY } from '@/lib/story/storyRelease';
import { terraGeometry } from '@/lib/story/terraGeometry';
import { canShowTerraReview } from '@/lib/story/terraReview';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { createMotionAtlas } from './terraMotionAtlas';
import { createRenderer } from './terraRenderer';

type Atlas = ReturnType<typeof createMotionAtlas>;
interface Props {
  id: string;
  pixels: number;
  moving?: boolean;
  selected?: boolean;
  onRunning: (id: string, effects: string) => void;
  atlas?: Atlas;
}

function allowed() {
  if (LOCAL_STORY && !canShowTerraReview()) return false;
  const connection = (navigator as Navigator & {
    connection?: EventTarget & { effectiveType?: string; saveData?: boolean };
  }).connection;
  return !connection?.saveData && !/2g|3g/.test(connection?.effectiveType ?? '');
}

/** Auto and High retain their own canvas and per-model animation cadence. */
function playSingle(el: HTMLCanvasElement, mesh: ArrayBuffer, projection: number[],
  resize: () => void, painted: (effects: string) => void) {
  const renderer = createRenderer(el, mesh, projection);
  let timer = 0, last = 0, seconds = 0, visible = false, moving = false;
  const tick = () => {
    if (document.hidden || !visible) return;
    const now = performance.now();
    seconds += Math.min(.25, (now - last) / 1000);
    last = now;
    resize();
    renderer.draw(homeOrbit, seconds);
    painted(renderer.effects);
    timer = window.setTimeout(tick, Math.ceil(1000 / renderer.fps));
  };
  const sync = () => {
    const run = visible && !moving && !document.hidden && !document.querySelector('dialog[open], [aria-modal="true"]');
    if (run === !!timer) return;
    el.dataset.motion = run ? 'running' : 'paused';
    if (run) {
      last = performance.now();
      tick();
    } else {
      clearTimeout(timer);
      timer = 0;
    }
  };
  const dialogs = new MutationObserver(sync);
  const viewport = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  document.addEventListener('visibilitychange', sync);
  dialogs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal'] });
  viewport.observe(el);
  return {
    effects: renderer.effects, fps: renderer.fps,
    setMoving(value: boolean) { moving = value; sync(); },
    dispose() {
      clearTimeout(timer);
      viewport.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', sync);
      renderer.dispose();
    },
  };
}

export const TerraMotion = memo(function TerraMotion({ id, pixels, onRunning, atlas, selected, moving = false }: Props) {
  const { size, x, y } = TERRA_LANDMARKS[id];
  const holder = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // Pause the draw clock without discarding the decoded mesh or its
  // last painted frame. The fetch may finish halfway through a gesture.
  const paused = useRef(moving);
  const single = useRef<ReturnType<typeof playSingle> | null>(null);
  useClientLayoutEffect(() => {
    paused.current = moving;
    single.current?.setMoving(moving);
  }, [moving]);
  const resolution = useRef(pixels);
  useClientLayoutEffect(() => { resolution.current = pixels; }, [pixels]);
  useClientLayoutEffect(() => {
    if (!allowed()) return;
    const tile = holder.current!, el = canvas.current!;
    const abort = new AbortController();
    let layer: ReturnType<Atlas['add']> | undefined;
    let dequeue: (() => void) | undefined;
    let painted = false, backing = '';
    const show = (effects: string) => {
      if (painted) return;
      painted = true;
      tile.style.visibility = 'visible';
      el.dataset.terraMotion = id;
      el.dataset.effects = effects;
      onRunning(id, effects);
    };
    const stop = () => {
      if (abort.signal.aborted) return;
      abort.abort();
      dequeue?.();
      el.removeEventListener('webglcontextlost', stop);
      el.removeEventListener('contextlost', stop);
      single.current = null;
      layer?.dispose();
      tile.style.visibility = 'hidden';
      tile.style.backgroundImage = '';
      if (backing) URL.revokeObjectURL(backing);
      delete el.dataset.terraMotion;
      delete el.dataset.motion;
      if (painted) onRunning(id, '');
    };
    const load = async () => {
      const crop = unpackMapMotion(await terraGeometry('map-motion-v17', id, abort.signal), size);
      if (abort.signal.aborted) return;
      if (crop.backing) {
        backing = URL.createObjectURL(new Blob([crop.backing], { type: 'image/webp' }));
        const image = await loadAssetImage(backing, { signal: abort.signal });
        if (abort.signal.aborted) return;
        if (image.naturalWidth !== 1152 || image.naturalHeight !== 1152) throw new Error('Invalid map backing');
        tile.style.backgroundImage = 'url("' + backing + '")';
      }
      const { width, height, mesh, projection } = crop;
      Object.assign(el.style, { left: crop.left + 'px', top: crop.top + 'px', width: width + 'px', height: height + 'px' });
      const resize = () => {
        const scale = Math.min(resolution.current / size, (atlas ? 2048 : 768) / Math.max(width, height));
        const w = Math.ceil(width * scale), h = Math.ceil(height * scale);
        if (el.width !== w) el.width = w;
        if (el.height !== h) el.height = h;
      };
      if (atlas) layer = atlas.add(el, mesh, projection, resize, show);
      else {
        single.current = playSingle(el, mesh, projection, resize, show);
        single.current.setMoving(paused.current);
        layer = single.current;
      }
      if (!layer.fps || requiresMapBacking(layer.effects) !== !!backing) throw new Error('Invalid motion layer');
      el.addEventListener('webglcontextlost', stop);
      el.addEventListener('contextlost', stop);
    };
    const start = () => load().catch(stop);
    if (atlas) dequeue = atlas.enqueue(start);
    else void start();
    return stop;
  }, [id, size, onRunning, atlas]);

  return <span ref={holder} aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none', zIndex: selected ? 7 : 3,
    visibility: 'hidden', width: size, height: size,
    left: 0, top: 0, transform: tileTransform({ x, y, size }), backgroundSize: '100% 100%' }}>
    <canvas ref={canvas} data-renderer={atlas ? 'shared' : undefined} width={1} height={1}
      style={{ display: 'block', position: 'absolute', maxWidth: 'none' }} />
  </span>;
});

export const TerraMotionAtlas = memo(function TerraMotionAtlas({ sites, onRunning, moving, panning, subject }: {
  subject?: string;
  panning: boolean;
  moving: boolean;
  sites: readonly { id: string; pixels: number }[];
  onRunning: Props['onRunning'];
}) {
  const [atlas, setAtlas] = useState<Atlas>();
  useClientLayoutEffect(() => {
    if (!allowed()) return;
    try {
      const shared = createMotionAtlas(() => setAtlas(undefined));
      setAtlas(shared);
      return shared.dispose;
    } catch { /* Keep the full relief and fallback accents without WebGL. */ }
  }, []);
  useClientLayoutEffect(() => { atlas?.setMoving(moving, panning); }, [atlas, moving, panning]);
  return atlas && sites.map(site => <TerraMotion key={site.id} selected={site.id === subject} {...site} atlas={atlas} onRunning={onRunning} />);
});
