import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Holds a box where it is on screen while the edit it makes changes the height of what stands
 * above it: the page (or the dialog it is in) scrolls by the difference, in the same frame.
 * The site turns the browser's own scroll anchoring off (shared.css), and a height floor
 * (useHeightFloor) keeps the page long enough but not the pressed control under the finger.
 *
 *     const hold = useHeldPlace();
 *     onClick={(event) => { hold(event.currentTarget); onChange(…); }}
 */
export function useHeldPlace() {
  const held = useRef<{ box: HTMLElement; top: number } | null>(null);
  // Every render, and a no-op on all but the one an edit asked for.
  useLayoutEffect(() => {
    const { box, top } = held.current ?? {};
    held.current = null;
    if (!box?.isConnected) return;
    const moved = box.getBoundingClientRect().top - top!;
    if (Math.abs(moved) < 0.5) return;
    let scroller = box.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    (scroller ?? window).scrollBy({ top: moved, behavior: 'instant' });
  });
  return useCallback((box: HTMLElement | null) => {
    held.current = box && { box, top: box.getBoundingClientRect().top };
  }, []);
}
