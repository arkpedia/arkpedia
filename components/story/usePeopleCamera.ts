import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { peopleCenterY, peopleHome, PEOPLE_MAX_ZOOM, type PeopleNetwork } from '@/lib/story/peopleNetwork';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useTerraFrame } from './useTerraCamera';

type Point = { x: number; y: number };
export type Lens = Point & { zoom: number };
const zero = { x: 0, y: 0 };
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Use world coordinates for the centre, so a resize cannot shift the subject
 * of a zoom. Multiple pointer events in one frame share one React update. */
export function usePeopleCamera(network: PeopleNetwork, id: string, strongest: string | undefined) {
  const reduced = useReducedMotion();
  const { surface, frame } = useTerraFrame(false);
  const { width, height } = frame;
  const min = Math.min((width - 12) / network.width, (height - 48) / network.height, 1.5);
  const home = useCallback(() => peopleHome(network, id, strongest, frame), [id, network, strongest, frame]);
  const overview = useCallback(() => ({ x: network.width / 2, y: network.height / 2, zoom: min }), [network, min]);
  const mode = useRef<'home' | 'overview' | 'explore'>('home');
  const [lens, paint] = useState(home);
  const live = useRef(lens);
  const pending = useRef(0);
  const animation = useRef(0);
  const moved = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const current = useRef(id);
  const apply = useCallback((next: Lens, animate = false) => {
    const target = { x: clamp(next.x, 32, network.width - 32), y: clamp(next.y, 32, network.height - 32),
      zoom: clamp(next.zoom, min, PEOPLE_MAX_ZOOM) };
    cancelAnimationFrame(animation.current);
    if (animate) {
      cancelAnimationFrame(pending.current);
      pending.current = 0;
      // Fit and Home must replace the previous focus targets immediately
      // when the reader has disabled the flight between views.
      if (reduced) {
        live.current = target;
        paint(target);
        return;
      }
      const start = live.current;
      const time = performance.now();
      const tick = (now: number) => {
        const t = 1 - (1 - clamp((now - time) / 260, 0, 1)) ** 3;
        const mix = (a: number, b: number) => a + (b - a) * t;
        live.current = { x: mix(start.x, target.x), y: mix(start.y, target.y), zoom: mix(start.zoom, target.zoom) };
        paint(live.current);
        if (t < 1) animation.current = requestAnimationFrame(tick);
      };
      animation.current = requestAnimationFrame(tick);
    } else {
      live.current = target;
      pending.current ||= requestAnimationFrame(() => {
        pending.current = 0;
        paint(live.current);
      });
    }
  }, [min, network, reduced]);
  useClientLayoutEffect(() => {
    const changed = id !== current.current;
    current.current = id;
    if (changed) mode.current = 'home';
    // Opening the phone dossier resizes the field. Keep the reader's
    // chosen point and magnification unless following an automatic frame.
    const next = mode.current === 'home' ? home() : mode.current === 'overview' ? overview() : live.current;
    apply(next, changed && distance(live.current, next) * live.current.zoom < width);
    return () => {
      cancelAnimationFrame(animation.current);
      cancelAnimationFrame(pending.current);
      pending.current = 0;
    };
  }, [home, overview, id, apply, width]);

  const zoom = useCallback((factor: number, at = zero, to = at) => {
    mode.current = 'explore';
    const before = live.current;
    const z = clamp(before.zoom * factor, min, PEOPLE_MAX_ZOOM);
    apply({ x: before.x + at.x / before.zoom - to.x / z, y: before.y + at.y / before.zoom - to.y / z, zoom: z });
  }, [min, apply]);
  const at = useCallback((event: {clientX: number; clientY: number}) => {
    const rect = surface.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - peopleCenterY(rect) };
  }, [surface]);
  useClientLayoutEffect(() => {
    const el = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * (event.ctrlKey ? .012 : .0025)), at(event));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [surface, at, zoom]);
  const end = (event: PointerEvent) => {
    touches.current.delete(event.pointerId);
    if (!touches.current.size) surface.current?.removeAttribute('data-moving');
  };
  const center = () => { mode.current = 'home'; apply(home(), true); };
  const fit = () => { mode.current = 'overview'; apply(overview(), true); };
  return { surface, frame, lens, min, center, fit, zoom, events: {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0) return;
      cancelAnimationFrame(animation.current);
      moved.current = !!touches.current.size;
      touches.current.set(event.pointerId, at(event));
      if (moved.current) {
        for (const pointer of touches.current.keys()) event.currentTarget.setPointerCapture(pointer);
      } else (event.target as Element).setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const start = touches.current.get(event.pointerId);
      if (!start) return;
      const to = at(event);
      if (!moved.current && distance(start, to) < 5) return;
      moved.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.setAttribute('data-moving', '');
      touches.current.set(event.pointerId, to);
      const other = [...touches.current].find(([id]) => id !== event.pointerId)?.[1];
      if (other) zoom(distance(to, other) / Math.max(1, distance(start, other)), midpoint(start, other), midpoint(to, other));
      else zoom(1, start, to);
    },
    onPointerUp: end, onPointerCancel: end,
    onClickCapture(event: MouseEvent) {
      if (moved.current && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const direction = { ArrowRight: [-90, 0], ArrowLeft: [90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[event.key];
      if (direction) zoom(1, zero, { x: direction[0], y: direction[1] });
      else if (event.key === '+' || event.key === '=') zoom(1.45);
      else if (event.key === '-') zoom(1 / 1.45);
      else if (event.key === 'Home') center();
      else if (event.key === '0') fit();
      else return;
      event.preventDefault();
      surface.current?.focus({ preventScroll: true });
    },
  } };
}
