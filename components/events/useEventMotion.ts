import { useCallback, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { createAnimationClock } from '@/lib/events/animationClock';

/** Site or system reduction takes precedence without changing the saved event choice. */
export function useEventAnimationPreference() {
  const saved = useSiteSetting('eventAnimations');
  const reduced = useReducedMotion();
  return { enabled: saved && !reduced, reduced };
}

/** Observe the stage, never the hidden pool of canvases the 3D room uses as textures.
 * Load on first sight, then pause in place. A callback ref follows the flat preview
 * if it returns after the browser refuses WebGL. */
export function useEventMotion() {
  const { enabled } = useEventAnimationPreference();
  const [clock] = useState(createAnimationClock);
  const [started, setStarted] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const observe = useCallback((stage: HTMLDivElement | null) => {
    if (!stage) return;
    stageRef.current = stage;
    let visible = typeof IntersectionObserver === 'undefined';
    const update = () => {
      const active = visible && !document.hidden;
      stage.toggleAttribute('data-event-paused', !active || !enabled);
      clock.setRunning(active && enabled, active && !enabled);
      if (active) setStarted(true);
    };
    // A normal jump to Furniture leaves the bottom of the banner behind the sticky bars.
    const bars = document.querySelectorAll('.site-nav, .mobile-nav-bar, .event-detail-sticky-nav');
    let observer: IntersectionObserver | undefined;
    let covered = -1;
    const measure = () => {
      const height = Array.from(bars).reduce((sum, bar) => sum + bar.getBoundingClientRect().height, 0);
      if (height === covered || typeof IntersectionObserver === 'undefined') return;
      covered = height;
      observer?.disconnect();
      observer = new IntersectionObserver((entries, source) => {
        if (observer !== source) return;
        const entry = entries[entries.length - 1];
        visible = entry.isIntersecting && entry.intersectionRatio > 0;
        update();
      }, { rootMargin: `-${covered}px 0px 0px`, threshold: [0, 0.0001] });
      observer.observe(stage);
    };
    const resize = new ResizeObserver(entries => {
      if (entries.some(entry => entry.target === stage)) clock.invalidate();
      measure();
    });
    resize.observe(stage);
    bars.forEach(bar => resize.observe(bar));
    measure();
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      resize.disconnect();
      observer?.disconnect();
      observer = undefined;
      document.removeEventListener('visibilitychange', update);
      clock.setRunning(false);
      stageRef.current = null;
    };
  }, [clock, enabled]);
  return { clock, enabled, started, observe, stageRef };
}
