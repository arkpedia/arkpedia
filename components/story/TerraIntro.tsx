import { useCallback, useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useStoryWords } from './useStoryWords';
import { useTerraCue } from './useTerraSounds';
import type { TerraFrame } from './terraIntroRender';
import styles from './TerraIntro.module.css';

interface IntroProps {
  enabled: boolean;
  autoPlay: boolean;
  ready: boolean;
  viewBox: TerraFrame;
  replay: number;
  onActiveChange: (active: boolean) => void;
}

const seen = 'arkpedia:terra:entrance';
let visited = false;
function firstVisit() {
  if (visited) return false;
  visited = true;
  try {
    if (sessionStorage.getItem(seen)) return false;
    sessionStorage.setItem(seen, '1');
  } catch { /* The in-memory guard still prevents repeats on route changes. */ }
  const initial = performance.getEntriesByType('navigation')[0]?.name;
  const deep = initial && new URL(initial);
  return /^\/story\/?$/.test(location.pathname) && !location.search && !location.hash &&
    !(deep && /^\/story\/?$/.test(deep.pathname) && (deep.search || deep.hash));
}

export function TerraIntro({ enabled, autoPlay, ready, replay, viewBox, onActiveChange }: IntroProps) {
  const { t } = useStoryWords();
  const [active, setActive] = useState(false);
  const sound = useTerraCue('intro', active);
  const start = useRef<boolean | null>(null);
  const last = useRef(replay);
  const latest = useRef({ viewBox, ready });
  const panel = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useCallback(() => {
    setActive(false);
    onActiveChange(false);
  }, [onActiveChange]);
  useClientLayoutEffect(() => { latest.current = { viewBox, ready }; }, [viewBox, ready]);

  // The scene mounts before the motion settings have been read. Only
  // consider the first layout, never a later return from a reader.
  useClientLayoutEffect(() => {
    if (start.current === null) start.current = firstVisit();
    const repeat = replay !== last.current;
    last.current = replay;
    // A light-effects budget skips the WebGL download on entry. The
    // reader can still explicitly replay it from the map controls.
    if (enabled && (repeat || (autoPlay && start.current)) && !document.hidden && !reducedMotion()) {
      start.current = false;
      setActive(true);
      onActiveChange(true);
    } else if (!enabled && active) stop();
    const frame = requestAnimationFrame(() => { start.current = false; });
    return () => cancelAnimationFrame(frame);
  }, [active, autoPlay, enabled, onActiveChange, replay, stop]);

  useEffect(() => {
    if (!active || !panel.current || !canvas.current) return;
    const root = panel.current, el = canvas.current;
    const focusBefore = document.activeElement;
    const button = skip.current;
    if (button) {
      // Entry focus enables Enter and Space without framing the artwork.
      // Returning with Tab should still show the normal keyboard ring.
      button.dataset.initialFocus = '';
      button.focus({ preventScroll: true });
    }
    const controller = new AbortController();
    const { signal } = controller;
    let frame = 0;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      stop();
    };
    const cancel = () => stop();
    window.addEventListener('keydown', key, { capture: true, signal });
    document.addEventListener('visibilitychange', cancel, { signal });
    el.addEventListener('webglcontextlost', cancel, { signal });
    const timeout = window.setTimeout(stop, 2000);
    const show = async () => {
      const renderer = await import('./terraIntroRender');
      if (signal.aborted) return;
      const draw = await renderer.entrance(el, signal);
      if (signal.aborted) return;
      window.clearTimeout(timeout);
      let began = 0;
      const tick = (now: number) => {
        if (!began) began = now;
        const t = (now-began)/5750;
        const { viewBox: view, ready: shown } = latest.current;
        if (t >= 1 || !view.width || !view.height) { stop(); return; }
        try { draw(t, view); } catch { stop(); return; }
        if (t === 0) root.dataset.drawn = '';
        sound.current?.(t);
        root.style.setProperty('--assembly', String(t));
        root.style.opacity = String(Math.min(1,(1-t)/(shown ? .106 : .05)));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    void show().catch(() => { if (!signal.aborted) stop(); });
    return () => {
      window.clearTimeout(timeout);
      cancelAnimationFrame(frame);
      controller.abort();
      if (document.activeElement === document.body && focusBefore instanceof HTMLElement) focusBefore.focus({ preventScroll: true });
    };
  }, [active, sound, stop]);
  return active ? <div className={styles.intro} data-terra-intro="" ref={panel}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className={styles.readout} aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5" />
      </svg>
      <span>{t('terra.overview').toUpperCase()}</span>
      <i />
    </div>
    <button ref={skip} className="btn-bare" type="button" aria-label={t('terra.skipIntro')}
      onBlur={event => { delete event.currentTarget.dataset.initialFocus; }}
      onClick={event => { event.stopPropagation(); stop(); }} />
  </div> : null;
}
