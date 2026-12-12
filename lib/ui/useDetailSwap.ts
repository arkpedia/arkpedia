import { useRef, type RefObject } from 'react';
import { replayMotion } from '@/lib/ui/replayMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';

/**
 * Plays the "Pick and show" swap (styles/core/motion.css, [data-detail-swap]) on `pane`
 * when the record shown in it changes from one to another: a reader's pick. The first
 * record shown (the one the page opens on, fetched after mount) is not faded, so a page
 * load is not choreographed; a pick that has not arrived yet changes nothing until its
 * record is in. `shown` is the slug of the record on screen, or null while there is none.
 */
export function useDetailSwap(pane: RefObject<HTMLElement | null>, shown: string | null) {
  const last = useRef<string | null>(null);
  useClientLayoutEffect(() => {
    if (shown === null) return;
    if (last.current !== null && last.current !== shown) replayMotion(pane.current, 'data-detail-swap', { keyframes: 'detail-swap' });
    last.current = shown;
  }, [shown, pane]);
}
