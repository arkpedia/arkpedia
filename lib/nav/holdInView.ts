/**
 * Keeps an element where a jump put it while content above it is still arriving.
 *
 * A jump to a section (a #hash link, a "go to" button) lands before the page has finished
 * drawing what sits above it: a map player, art, a table that loads after the jump. Scroll
 * anchoring absorbs only part of that growth, so the target slid below the fold on a phone
 * (/game-modes/ccb#ccb-squad lost its squad search under the stage map). This watches the
 * document's size and scrolls back by however far the target has drifted, measured from the
 * target itself rather than summed, so a late correction never overshoots.
 *
 * It lets go as soon as the reader takes over (a wheel, touch, key or press) or after `ms`.
 * Returns a function that lets go at once, for an effect's cleanup.
 */
export function holdInView(target: HTMLElement, { ms = 8000 }: { ms?: number } = {}): () => void {
  const want = target.getBoundingClientRect().top;
  // Layout is done and paint has not happened when a ResizeObserver runs, so correcting here
  // means the drifted position is never drawn.
  const observer = new ResizeObserver(() => {
    if (!target.isConnected) return stop();
    const drift = target.getBoundingClientRect().top - want;
    if (Math.abs(drift) >= 1) window.scrollTo({ top: window.scrollY + drift, behavior: 'instant' });
  });
  const takeovers = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  let timer = 0;
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const type of takeovers) window.removeEventListener(type, stop, true);
  }
  observer.observe(document.documentElement);
  for (const type of takeovers) window.addEventListener(type, stop, { capture: true, passive: true });
  timer = window.setTimeout(stop, ms);
  return stop;
}
