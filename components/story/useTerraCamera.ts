import { useCallback, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import type { Camera } from '@/lib/story/terraDetail';
import type { Frame, Point } from '@/lib/story/terraLayout';

const identity = { x: 0, y: 0, scale: 1 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

export function useTerraFrame(focused: boolean, inspecting = false) {
  const surface = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame & { top: number }>({ width: 1100, height: 690, top: 0 });
  useClientLayoutEffect(() => {
    const el = surface.current!;
    // Opening the inspector changes the space reserved for the title
    // even when the story stays selected. Measure both changes before
    // paint so the first marker positions already fit the new frame.
    const size = () => {
      const width = el.clientWidth, height = el.clientHeight, top = el.getBoundingClientRect().top;
      setFrame(previous => previous.width === width && previous.height === height && previous.top === top ? previous : { width, height, top });
    };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(el);
    return () => observer.disconnect();
  }, [focused, inspecting]);
  return { frame, surface };
}

/** The atlas is fixed to the window, while its controls occupy only the
 * space between the toolbar and the story footer. Observe that strip
 * without reading layout on every pan. Keep pointer targets available
 * during flights, and let the picker reach stories outside this view. */
export function useTerraStops(frame: Frame & { top: number }) {
  const targets = useRef(new Set<HTMLButtonElement>());
  const observer = useRef<IntersectionObserver | null>(null);
  useClientLayoutEffect(() => {
    const bottom = Math.max(0, innerHeight - frame.top - frame.height);
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const button = entry.target as HTMLButtonElement;
        button.tabIndex = entry.intersectionRatio >= .6 ? 0 : -1;
      }
    }, { rootMargin: `-${frame.top}px 0px -${bottom}px 0px`, threshold: .6 });
    observer.current = io;
    for (const target of targets.current) io.observe(target);
    return () => { io.disconnect(); observer.current = null; };
  }, [frame]);
  return useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    targets.current.add(button);
    observer.current?.observe(button);
    return () => {
      targets.current.delete(button);
      observer.current?.unobserve(button);
    };
  }, []);
}

/** The visible territory or story covers in screen units relative to the
 * camera centre. Even a long fling must leave map content in reach. */
interface Extent { left: number; right: number; top: number; bottom: number }

/** Keep separate camera positions for the map, a route and its temporary
 * inspector. Only the current view responds to gestures. */
export function useTerraCamera(scene: string, surface: RefObject<HTMLDivElement | null>, frame: Frame,
  center: Point, magnification: number, bounds: Extent, pan: Extent, maxZoom = 2.8, suspended = false) {
  // A pan translates already painted layers without changing their pixel
  // density. Only zoom needs a pause while new resolutions settle.
  const [gesture, setGesture] = useState<'pan' | 'zoom' | null>(null);
  const currentGesture = useRef<typeof gesture>(null);
  const settle = useRef<number | undefined>(undefined);
  useClientLayoutEffect(() => () => window.clearTimeout(settle.current), []);
  const plane = useRef<HTMLDivElement>(null);
  const world = useRef(identity);
  const heldAtlas = useRef<Camera | null>(null);
  const holdAtlas = () => {
    const atlas = plane.current?.querySelector<HTMLElement>('[data-terra-motion="atlas"]');
    if (!atlas?.offsetWidth) return;
    // A story flight can still be halfway across the screen. Sample its
    // painted projection, not its destination or the original world view.
    const { left, top, width } = atlas.getBoundingClientRect();
    heldAtlas.current = { x: left, y: top, scale: width / atlas.offsetWidth };
  };
  const route = useRef(identity);
  const inspection = useRef(identity);
  const live = !scene ? world : scene === 'inspect' ? inspection : route;
  const origin = useRef<Point>({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const panEnd = useRef(-Infinity);
  const tap = useRef<{ button: HTMLButtonElement; start: number } | null>(null);
  const activation = useRef<number | undefined>(undefined);
  const cancelActivation = useCallback(() => {
    if (activation.current !== undefined) cancelAnimationFrame(activation.current);
    activation.current = undefined;
    tap.current = null;
  }, []);
  useClientLayoutEffect(() => cancelActivation, [cancelActivation, scene, suspended]);
  const previous = useRef<string | undefined>(undefined);
  const lastRoute = useRef('');
  const observe = useRef<((gesture?: 'pan' | 'end') => void) | null>(null);
  const updateStories = useRef<(() => void) | null>(null);
  const { left, right, top, bottom } = bounds;
  const fit = Math.min(1, (frame.width - 44) / (right - left), (frame.height - 44) / (bottom - top));
  const apply = useCallback((camera: Camera, instant = false) => {
    const el = plane.current;
    if (!el) return;
    const scale = camera.scale;
    const x = clamp(-frame.width * 0.1 - pan.right * scale, camera.x, frame.width * 0.1 - pan.left * scale);
    const y = clamp(-frame.height * 0.1 - pan.bottom * scale, camera.y, frame.height * 0.1 - pan.top * scale);
    const panOnly = pointers.current.size === 1 && moved.current && live.current.scale === scale;
    live.current = { x, y, scale };
    observe.current?.(panOnly ? 'pan' : undefined);
    updateStories.current?.();
    el.toggleAttribute('data-instant', instant);
    el.style.setProperty('--camera', `translate(${x}px,${y}px) scale(${scale})`);
    el.style.setProperty('--label-scale', String(Math.min(1, 1 / scale)));
    // Interpolate ONE projection. Animating the parent pan/zoom separately
    // from the child's map centre and scale multiplies their in-between
    // scales. A single matrix also absorbs the header/footer size change.
    const k = scale * magnification;
    el.style.setProperty('--junction-scale', String(Math.min(1, k / 2.08) / scale));
    const left = origin.current.x + x - center.x * k;
    const top = origin.current.y + y - center.y * k;
    el.style.setProperty('--atlas', `translate(${left}px,${top}px) scale(${k})`);
  }, [live, frame, center.x, center.y, magnification, pan.left, pan.right, pan.top, pan.bottom]);
  useClientLayoutEffect(() => {
    const view = surface.current!;
    // useTerraFrame measures the new panel geometry before paint. Never
    // clamp a restored camera against the previous view's dimensions.
    if (view.clientWidth !== frame.width || view.clientHeight !== frame.height) return;
    const rect = view.getBoundingClientRect();
    origin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const fresh = scene === 'inspect' ? previous.current !== scene : !!scene && lastRoute.current !== scene;
    if (scene !== 'inspect') lastRoute.current = scene;
    const held = !scene && heldAtlas.current;
    if (held) {
      // The story footer has gone. Rebase the same screen transform on
      // the new origin and overview before the first frame (or gesture).
      heldAtlas.current = null;
      apply({
        x: held.x - origin.current.x + center.x * held.scale,
        y: held.y - origin.current.y + center.y * held.scale,
        scale: held.scale / magnification,
      }, true);
    } else apply(fresh ? identity : live.current, previous.current === undefined);
    previous.current = scene;
  }, [apply, scene, frame, live, surface, center.x, center.y, magnification]);
  const zoom = useCallback((factor: number, at: Point = identity, target = at, instant = false) => {
    const next = factor === 1 && pointers.current.size < 2 ? 'pan' : 'zoom';
    if (currentGesture.current !== next) setGesture(currentGesture.current = next);
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      settle.current = undefined;
      currentGesture.current = null;
      setGesture(null);
    }, instant ? 200 : 440);
    const before = live.current;
    // An inherited close-up can exceed the world zoom range. Panning
    // must preserve it, and zooming out must ease back through the limit.
    const scale = clamp(Math.min(fit, before.scale), before.scale * factor, Math.max(maxZoom, before.scale));
    apply({ x: target.x + (before.x - at.x) * scale / before.scale,
      y: target.y + (before.y - at.y) * scale / before.scale, scale }, instant);
  }, [apply, fit, maxZoom, live]);
  const position = useCallback((event: { clientX: number; clientY: number }) => {
    return { x: event.clientX - origin.current.x, y: event.clientY - origin.current.y };
  }, []);
  useClientLayoutEffect(() => {
    if (suspended) return;
    const el = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = position(event);
      zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.012 : 0.002)), at, at, true);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [position, zoom, surface, suspended]);
  const finishDrag = useCallback(() => {
    if (surface.current?.hasAttribute('data-drag')) {
      surface.current.removeAttribute('data-drag');
      observe.current?.('end');
    }
  }, [surface]);
  const end = (event: PointerEvent) => {
    if (pointers.current.delete(event.pointerId) && !pointers.current.size) finishDrag();
  };
  // A delayed mesh can take over during a drag or after a wheel zoom on
  // the static lens. Restore only the inspector, leaving route and world
  // cameras untouched. Consume any click that ends the interrupted drag.
  useClientLayoutEffect(() => {
    if (!suspended) return;
    moved.current = !!pointers.current.size;
    pointers.current.clear();
    const { x, y, scale } = live.current;
    if (x || y || scale !== 1) apply(identity, true);
    finishDrag();
  }, [suspended, apply, finishDrag, live]);
  const reset = () => apply({ x: -(left + right) * fit / 2, y: -(top + bottom) * fit / 2, scale: fit });
  return { plane, holdAtlas, moving: gesture === 'zoom', panning: gesture === 'pan', zoom, reset,
    home: () => apply(identity), apply, observe, live, updateStories, events: {
    onPointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      cancelActivation();
      if (suspended) { moved.current = false; return; }
      moved.current = !!pointers.current.size || !!document.querySelector('[aria-expanded="true"][aria-haspopup], [aria-modal="true"]');
      // Chromium can consume the first tap after a swipe to stop a fling,
      // even though this canvas pans without inertia.
      if (event.pointerType === 'touch' && event.isPrimary && !moved.current && event.timeStamp - panEnd.current < 400) {
        const button = (event.target as Element).closest<HTMLButtonElement>('button[data-node]:not([aria-current])');
        if (button) tap.current = { button, start: event.timeStamp };
      }
      panEnd.current = -Infinity;
      pointers.current.set(event.pointerId, position(event));
      (event.target as Element).setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent) {
      const touches = pointers.current;
      const from = touches.get(event.pointerId);
      if (!from) return;
      const to = position(event);
      if (!moved.current && distance(from, to) < 5 && touches.size === 1) return;
      // A sampled landmark can leave the viewport and unmount mid-pan.
      // Keep its initial tap target until the gesture becomes a drag,
      // then hand capture to the persistent map surface.
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      moved.current = true;
      surface.current?.setAttribute('data-drag', '');
      touches.set(event.pointerId, to);
      const other = [...touches].find(([id]) => id !== event.pointerId)?.[1];
      if (other) zoom(distance(to, other) / Math.max(1, distance(from, other)), midpoint(from, other), midpoint(to, other), true);
      else zoom(1, from, to, true);
    },
    onPointerUp(event: PointerEvent) {
      const from = pointers.current.get(event.pointerId);
      if (from && event.pointerType === 'touch' && event.isPrimary && surface.current?.hasAttribute('data-drag')) {
        panEnd.current = event.timeStamp;
      }
      end(event);
      const target = tap.current;
      if (!from || !target || moved.current || event.defaultPrevented || event.timeStamp - target.start >= 400 ||
        distance(from, position(event)) >= 5 || !target.button.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
      // Give the native click first refusal. If it never arrives, select
      // the card once and consume a late compatibility click as for a drag.
      activation.current = requestAnimationFrame(() => {
        activation.current = undefined;
        if (!target.button.isConnected || target.button.hasAttribute('aria-current')) return;
        moved.current = true;
        target.button.click();
      });
    },
    onPointerCancel: end,
    onLostPointerCapture(event: PointerEvent) {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) end(event);
    },
    onClickCapture(event: React.MouseEvent) {
      cancelActivation();
      if (event.detail && moved.current) { event.preventDefault(); event.stopPropagation(); }
    },
    onKeyDown(event: React.KeyboardEvent) {
      if (suspended || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || document.querySelector('dialog[open]')) return;
      const by = { ArrowUp: [0, 80], ArrowDown: [0, -80], ArrowLeft: [80, 0], ArrowRight: [-80, 0] }[event.key];
      if (by) zoom(1, identity, { x: by[0], y: by[1] });
      else if (event.key === '+' || event.key === '=') zoom(1.25);
      else if (event.key === '-') zoom(0.8);
      else if (event.key === 'Home') apply(identity);
      else if (event.key === '0') reset();
      else return;
      if (event.target instanceof Element && event.target.closest('[data-landmark], [data-pin]')) {
        surface.current?.focus({ preventScroll: true });
      }
      event.preventDefault();
    },
  } };
}
