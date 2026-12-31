import { memo, useRef } from 'react';
import { TERRA_LANDMARKS } from '@/lib/story/terraAtlas';
import type { TerraBudget } from '@/lib/story/terraSettings';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import type { Scenery } from './terraEnvironmentPaint';
import { city } from './terraLungmen';
import { coast, eye, tides } from './terraIberia';
import { scroll, yan } from './terraYan';
import { north } from './terraNorth';
import { atmosphere } from './terraAtmosphere';

interface Props {
  moving: boolean;
  motion: boolean;
  budget: TerraBudget;
  ready: string[];
  scanning?: string[];
  regional: boolean;
  world: boolean;
  subject?: string;
}

export const patches = [city, yan, scroll, coast, tides, eye, ...north, ...atmosphere];
const canvasStyle = { position: 'absolute', inset: 0, width: '100%', height: '100%', maxWidth: 'none' } as const;

function project(canvas: HTMLCanvasElement, patch: Scenery, scale: number) {
  const [left, top, width, height] = patch.bounds;
  const resize = canvas.width !== width * scale || canvas.height !== height * scale;
  if (resize) {
    canvas.width = width * scale;
    canvas.height = height * scale;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  return ctx;
}

function prepare(canvas: HTMLCanvasElement, density: number) {
  const patch = patches[Number(canvas.dataset.index)];
  const ultra = density === 8;
  const ctx = project(canvas, patch, Math.min(6, density));
  if (!ctx) return;
  return (seconds: number) => {
    ctx.clearRect(...patch.bounds);
    patch.light(ctx, ultra, seconds);
  };
}

// Allocate a still canvas only while in view.
function paintStill(host: HTMLElement, density: number, seconds: number) {
  if (host.firstChild) return;
  const patch = patches[Number(host.dataset.still)];
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, canvasStyle);
  canvas.dataset.terraEnvironment = patch.name;
  if (patch.anchor) canvas.dataset.anchor = patch.anchor;
  const ctx = project(canvas, patch, density);
  if (!ctx) return;
  patch.light(ctx, false, seconds);
  host.append(canvas);
}

// All patches ride the same transform as the atlas. One clock, no React
// updates per frame, and no sampling of layout or the live camera.
const Environment = memo(function Environment({ visible, density, fps, moving, subject }: {
  subject?: string;
  visible: string; density: number; fps: number; moving: boolean;
}) {
  const still = !fps && density === 3;
  const host = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const paused = useRef(moving);
  const updatePatches = useRef<(() => void) | null>(null);
  const changeMotion = useRef<(() => void) | null>(null);
  useClientLayoutEffect(() => {
    paused.current = moving;
    changeMotion.current?.();
  }, [moving]);

  useClientLayoutEffect(() => {
    const draws = new Map<HTMLCanvasElement, (time: number) => void>();
    const pending = new Set<HTMLElement>();
    let timer = 0, last = 0;
    const tick = () => {
      const now = performance.now();
      elapsed.current += Math.min(.2, (now - last) / 1000);
      last = now;
      draws.forEach(draw => draw(elapsed.current));
      timer = window.setTimeout(tick, Math.ceil(1000 / fps));
    };
    const sync = () => {
      const active = !paused.current && !document.hidden;
      if (active && pending.size) {
        for (const canvas of pending) {
          if (!(canvas instanceof HTMLCanvasElement)) {
            paintStill(canvas, density, elapsed.current);
            continue;
          }
          const draw = prepare(canvas, density);
          if (!draw) continue;
          draw(elapsed.current);
          draws.set(canvas, draw);
        }
        pending.clear();
      }
      const run = active && fps && draws.size && !document.querySelector('dialog[open], [aria-modal="true"]');
      if (run && !timer) {
        last = performance.now();
        timer = window.setTimeout(tick, Math.ceil(1000 / fps));
      } else if (!run && timer) {
        clearTimeout(timer);
        timer = 0;
      }
    };
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        const canvas = target as HTMLElement;
        if (isIntersecting) pending.add(canvas);
        else {
          pending.delete(canvas);
          if (!(canvas instanceof HTMLCanvasElement)) {
            canvas.replaceChildren();
            continue;
          }
          draws.delete(canvas);
          if (canvas.width > 1) canvas.width = canvas.height = 1;
        }
      }
      sync();
    });
    // Panning changes the visible set incrementally. Leave the current
    // canvases and clock running while new neighbours enter the frame.
    const observed = new Set<HTMLElement>();
    updatePatches.current = () => {
      for (const el of observed) if (!el.isConnected) {
        observer.unobserve(el);
        pending.delete(el);
        observed.delete(el);
        if (el instanceof HTMLCanvasElement) draws.delete(el);
      }
      host.current!.querySelectorAll<HTMLElement>(still ? '[data-still]' : 'canvas[data-terra-environment]').forEach(el => {
        if (observed.has(el)) return;
        observed.add(el);
        observer.observe(el);
      });
      sync();
    };
    updatePatches.current();
    changeMotion.current = sync;
    const dialogs = new MutationObserver(sync);
    document.addEventListener('visibilitychange', sync);
    if (fps) dialogs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal'] });
    return () => {
      changeMotion.current = updatePatches.current = null;
      observer.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', sync);
      clearTimeout(timer);
    };
  }, [density, fps, still]);
  useClientLayoutEffect(() => { updatePatches.current?.(); }, [visible]);

  return <div ref={host} aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    {patches.map(({ name, anchor, bounds: [left, top, width, height] }, i) => visible[i] === '1' &&
      <span key={still ? 'still-' + name : name} data-still={still ? i : undefined} style={{ position: 'absolute', left: 0, top: 0,
        width, height, zIndex: subject && subject === anchor ? 7 : 3, transform: `translate(${left}px, ${top}px)` }}>
        {!still && <canvas width={1} height={1} style={canvasStyle} data-index={i} data-anchor={anchor} data-terra-environment={name} />}
      </span>)}
  </div>;
});

export function TerraEnvironment({ motion, budget, ready, scanning, regional, world, moving, subject }: Props) {
  if (world && !regional) return null;
  const fps = motion && budget.meshes ? budget.all ? 18 : 12 : 0;
  const density = budget.limited ? 3 : budget.quality === 'ultra' ? 8 : budget.quality === 'high' ? 6 : 4;
  // Regular cities are part of the base relief. Only local paintings
  // must wait for a decoded tile, especially on entering a focused story.
  const visible = patches.map(({ anchor }) =>
    !anchor || (!scanning?.includes(anchor) && (!TERRA_LANDMARKS[anchor].localOnly || ready.includes(anchor))) ? '1' : '0').join('');
  return <Environment subject={subject} visible={visible} density={density} fps={fps} moving={moving} />;
}
