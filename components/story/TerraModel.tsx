import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { homeOrbit, magnify, rotate, type Orbit } from '@/lib/story/terraOrbit';
import type { Point } from '@/lib/story/terraLayout';
import { createNavis } from '@/lib/story/terraNavis';
import { createLandmarkPick } from '@/lib/story/terraLandmarkPick';
import { modelDetails } from './terraModelDetails';
import { TerraReferences } from './TerraReferences';
import { createRenderer } from './terraRenderer';
import { LOCAL_STORY } from '@/lib/story/storyRelease';
import { terraGeometry } from '@/lib/story/terraGeometry';
import { canShowTerraReview } from '@/lib/story/terraReview';
import styles from './TerraModel.module.css';
import map from './TerraMap.module.css';

const words = {
  panTitle: 'Pan', move: 'Pan model', left: 'Rotate left', right: 'Rotate right', up: 'Tilt up', down: 'Tilt down',
  plus: 'Zoom in on model', minus: 'Zoom out of model', reset: 'Reset model view',
  drag: 'Drag to rotate', pan: 'Drag to move', name: '3D landmark',
  help: 'Use the arrow keys to rotate and tilt. Zoom with plus or minus. Hold Shift to pan. Press 0 to reset or Escape to return.',
  failed: '3D unavailable · Showing map artwork',
};
interface Props {
  id: string; diameter: number; beside: boolean; surface: RefObject<HTMLDivElement | null>; lens: HTMLButtonElement;
  motion: boolean; onReady: (key: string) => void;
}
const position = (el: Element, event: { clientX: number; clientY: number }) => {
  const rect = el.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * 2 / rect.width - 1, y: (event.clientY - rect.top) * 2 / rect.height - 1 };
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function TerraModel({ id, diameter, beside, surface, lens, motion, onReady }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef(homeOrbit);
  const painted = useRef(homeOrbit);
  const touches = useRef(new Map<number, Point>());
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [pan, setPan] = useState(false);
  const ready = state === 'ready';
  const detailed = useMemo(() => modelDetails(id), [id]);
  const geometry = useRef<{
    project: (orbit: Orbit, pose?: Float32Array) => Partial<Record<string, Point>>;
    hit: (orbit: Orbit, point: Point, tolerance: number, select: boolean) => string | undefined;
  } | null>(null);
  const markers = useRef<HTMLDivElement>(null);
  const press = useRef<{ pointer: number; x: number; y: number; part?: string; at: Point } | null>(null);
  const [selected, choose] = useState(detailed?.initial ?? '');
  const [highlight, hint] = useState<string>();
  const hit = (at: Point, select = false) => geometry.current?.hit(
    painted.current, at, 24 / (diameter * .94), select);
  const draw = useRef<() => void>(() => {});
  const animate = useRef<(enabled: boolean) => void>(() => {});
  useEffect(() => {
    if (!ready || !canvas.current?.dataset.effects) return;
    const sync = () => animate.current(motion && !document.hidden &&
      !document.querySelector('dialog[open], [aria-modal="true"]'));
    sync();
    if (!motion) return;
    // Both the reference gallery and chapter reader use native dialogs.
    // Watch insertion/removal as well as open, including close by Escape.
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal'] });
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      animate.current(false);
    };
  }, [motion, ready]);
  const change = useCallback((next: Orbit) => {
    view.current = next;
    if (next.zoom === 1) setPan(false);
    draw.current();
  }, []);
  const command = useCallback((key: string, move = false) => {
    const v = view.current;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    if (by) change(move ? magnify(v, 1, homeOrbit, { x: by[0] * .22, y: by[1] * .22 })
      : rotate(v, by[0] * Math.PI / 8, -by[1] * Math.PI / 12));
    else if (key === '+' || key === '=') change(magnify(v, 1.35));
    else if (key === '-') change(magnify(v, 1 / 1.35));
    else if (key === '0' || key === 'Home') { change(homeOrbit); setPan(false); }
    else return false;
    return true;
  }, [change]);

  useEffect(() => {
    if (LOCAL_STORY && !canShowTerraReview()) return;
    const el = canvas.current!;
    const abort = new AbortController();
    let renderer: ReturnType<typeof createRenderer> | undefined;
    let frame = 0, timer = 0;
    let seconds = -1, lastTick = 0;
    // User input gets a normal animation frame. Idle motion has a much
    // lower cadence and never queues a second draw behind a camera update.
    const showMarkers = (pose?: Float32Array) => {
      const layer = markers.current;
      if (detailed && geometry.current && layer) {
        const projected = geometry.current.project(view.current, pose);
        detailed.parts.forEach((part, i) => {
          const marker = layer.children[i] as HTMLElement;
          const point = projected[part];
          marker.hidden = !point;
          if (!point) return;
          marker.style.left = (1 + point.x) * 50 + '%';
          marker.style.top = (1 + point.y) * 50 + '%';
        });
      }
    };
    const tick = () => {
      if (!renderer || !timer || document.hidden) return;
      const now = performance.now();
      seconds = Math.max(0, seconds) + Math.min(.3, (now - lastTick) / 1000);
      lastTick = now;
      if (!frame) {
        const pose = renderer.draw(view.current, seconds);
        if (pose) showMarkers(pose);
      }
      timer = window.setTimeout(tick, Math.ceil(1000 / renderer.fps));
    };
    animate.current = enabled => {
      if (!renderer?.fps || enabled === !!timer) return;
      el.dataset.motion = enabled ? 'running' : 'paused';
      if (enabled) {
        lastTick = performance.now();
        timer = window.setTimeout(tick, Math.ceil(1000 / renderer.fps));
      } else {
        clearTimeout(timer);
        timer = 0;
      }
    };
    const stop = () => {
      abort.abort();
      animate.current(false);
      draw.current = () => {};
      el.removeEventListener('webglcontextlost', fail);
      cancelAnimationFrame(frame);
      renderer?.dispose();
      renderer = undefined;
      geometry.current = null;
      onReady('');
    };
    const fail = () => { stop(); setState('failed'); };
    const paint = () => {
      frame = 0;
      const pose = renderer?.draw(view.current, seconds);
      painted.current = view.current;
      const { yaw, pitch, zoom, x, y } = view.current;
      Object.assign(el.dataset, { yaw, pitch, zoom, pan: [x, y] });
      showMarkers(pose);
    };
    el.addEventListener('webglcontextlost', fail);
    terraGeometry('models3d-v16', id, abort.signal)
      .then(bytes => {
        if (abort.signal.aborted) return;
        renderer = createRenderer(el, bytes, undefined, detailed ? mesh => {
          geometry.current = detailed.finds ? createLandmarkPick(mesh, detailed.finds) : createNavis(mesh);
        } : undefined);
        el.dataset.effects = renderer.effects;
        el.dataset.motion = renderer.fps ? 'paused' : 'static';
        paint();
        draw.current = () => { if (!frame) frame = requestAnimationFrame(paint); };
        setState('ready');
        onReady(id);
      })
      .catch(() => { if (!abort.signal.aborted) fail(); });
    return stop;
  }, [id, detailed, onReady]);

  useEffect(() => {
    const el = canvas.current!;
    const resize = () => {
      const size = Math.min(1536, Math.round(diameter * Math.min(2, window.devicePixelRatio)));
      if (el.width !== size) { el.width = el.height = size; draw.current(); }
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [diameter]);

  useEffect(() => {
    if (!ready) return;
    const root = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = position(canvas.current!, event);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      change(magnify(view.current, Math.exp(-delta * (event.ctrlKey ? .012 : .002)), Math.hypot(at.x, at.y) <= 1 ? at : homeOrbit));
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      if (command(event.key, event.shiftKey)) event.preventDefault();
    };
    root.addEventListener('wheel', wheel, { passive: false });
    root.addEventListener('keydown', keyboard);
    lens.setAttribute('aria-describedby', 'terra-model-help');
    return () => {
      lens.removeAttribute('aria-describedby');
      root.removeEventListener('wheel', wheel);
      root.removeEventListener('keydown', keyboard);
    };
  }, [ready, lens, surface, change, command]);

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    lens.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = position(event.currentTarget, event);
    if (detailed) {
      hint(undefined);
      // Pick from the frame under the finger. A moving detail can leave
      // that point before release, even without a drag.
      press.current = touches.current.size || event.shiftKey ? null : {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, at, part: hit(at),
      };
    }
    touches.current.set(event.pointerId, at);
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = touches.current.get(event.pointerId);
    if (!from) {
      if (detailed && !event.buttons && event.pointerType !== 'touch') hint(hit(position(event.currentTarget, event)));
      return;
    }
    // A small tremor while pressing a detail shouldn't turn the ship.
    // Once the pointer has dragged, returning to its origin isn't a tap.
    if (press.current) {
      if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) < 5) return;
      press.current = null;
    }
    const to = position(event.currentTarget, event);
    touches.current.set(event.pointerId, to);
    const other = [...touches.current].find(([id]) => id !== event.pointerId)?.[1];
    const v = view.current;
    if (other) change(magnify(v, distance(to, other) / Math.max(.01, distance(from, other)), midpoint(from, other), midpoint(to, other)));
    else if (pan || event.shiftKey) change(magnify(v, 1, from, to));
    else change(rotate(v, (to.x - from.x) * Math.PI, (to.y - from.y) * 1.6));
  };
  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    touches.current.delete(event.pointerId);
    if (event.pointerId !== press.current?.pointer) return;
    const { x, y, part, at } = press.current;
    press.current = null;
    if (event.type !== 'pointerup' || Math.hypot(event.clientX - x, event.clientY - y) >= 5) return;
    if (!part) return;
    // Navis has two domes for one detail. Only change the preferred dome
    // after the press has qualified as a tap, never on a drag or pinch.
    if (!detailed?.finds) hit(at, true);
    choose(part);
    draw.current();
  };
  const key = (event: React.KeyboardEvent) => {
    if (!event.altKey && !event.metaKey && !event.ctrlKey && command(event.key, event.shiftKey)) event.preventDefault();
  };
  // WebKit leaves focus on the page wrapper when a button is tapped.
  // Keep subsequent keyboard gestures in the same set of controls.
  const focusControl = (event: React.MouseEvent) => {
    if (event.target instanceof Element) event.target.closest('button')?.focus({ preventScroll: true });
  };
  const button = (title: string, key: string, symbol: React.ReactNode) =>
    <button className="btn-bare" type="button" aria-label={title} title={title} onClick={() => command(key)}>{symbol}</button>;
  return <>
    {createPortal(<><canvas ref={canvas} data-terra-model={ready ? id : undefined} aria-hidden="true"
      className={highlight ? styles.lens + ' ' + styles.pointing : styles.lens} hidden={!ready} onPointerLeave={detailed ? () => hint(undefined) : undefined}
      title={highlight && detailed ? detailed.notes[highlight].title : pan ? words.pan : words.drag}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onLostPointerCapture={end} onClick={e => e.stopPropagation()} />
      {detailed && <div aria-hidden="true" ref={markers} className={styles.markers} hidden={!ready}>
        {detailed.parts.map(part => <i key={part} className={styles.dot} data-model-anchor={part}
          data-chosen={part === selected || undefined} data-emphasis={part === highlight || undefined} />)}
      </div>}</>, lens)}
    <TerraReferences siteId={id} details={detailed && { ...detailed, selected, choose, highlight: hint }} hot={highlight} />
    {state === 'failed' && <span role="status" data-beside={beside} className={styles.hint}>{words.failed}</span>}
    {ready && <>
      <div className={styles.turn} data-beside={beside} role="group" aria-label={words.name} lang="en" onKeyDown={key} onClickCapture={focusControl}>
        <span id="terra-model-help" className="visually-hidden">{words.help}</span>
        <span>{pan ? words.pan : words.drag}</span>
        {button(words.left, 'ArrowLeft', '←')}
        {button(words.right, 'ArrowRight', '→')}
        {button(words.up, 'ArrowUp', '↑')}
        {button(words.down, 'ArrowDown', '↓')}
        <button className="btn-bare" type="button" aria-label={words.move} aria-pressed={pan} title={words.move} onClick={() => {
          if (!pan && view.current.zoom === 1) change(magnify(view.current, 1.8));
          setPan(!pan);
        }}>
          {words.panTitle}<svg width="15" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M2 12h20M12 2v20M6 8l-4 4 4 4M18 8l4 4-4 4M8 6l4-4 4 4M8 18l4 4 4-4" />
          </svg>
        </button>
      </div>
      <div className={map.zoom} onKeyDown={key} onClickCapture={focusControl} lang="en">
        {button(words.plus, '+', '+')}
        {button(words.reset, '0', <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" /></svg>)}
        {button(words.minus, '-', '−')}
      </div>
    </>}
  </>;
}
