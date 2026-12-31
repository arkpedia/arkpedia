import { reducedMotion } from '@/lib/ui/reducedMotion';
/**
 * The server clock re-syncing, for both sites: when the reader switches server (the clock's
 * own button, or Settings), every clock strip (.site-nav-clock: bar, phone bar, drawer) and
 * Settings' times (.site-server-times) blink back on, label, time and countdown a beat apart,
 * so a switch made in Settings visibly lands in the bar too. The look is the Holographic
 * Combat Matrix's hcm-blink-on (styles/core/motion.css, the "Motion sweep 2026-12: U1" block).
 *
 * Called from the switch handlers only. Not from the store's subscription, so a server
 * restored from storage at hydration, or chosen in another tab, changes the times without
 * it; and never on the clock's tick. Nothing is remounted to replay it (the button would
 * lose focus): the attribute is taken off, the box reflowed, and it is set again, so a
 * second switch mid-blink starts over cleanly.
 */
export const CLOCK_SYNC = 'data-clock-sync';

/** hcm-blink-on's 300ms after the last part's 80ms delay, with room for a late first frame (its last
 *  quarter is the resting state, so a clear that lands early shows nothing). */
const BLINK_MS = 450;

let clear: ReturnType<typeof setTimeout> | undefined;

export function replayClockSync(): void {
  if (typeof window === 'undefined' || reducedMotion()) return;
  const parts = document.querySelectorAll<HTMLElement>('.site-nav-clock, .site-server-times');
  for (const part of parts) {
    part.removeAttribute(CLOCK_SYNC);
    void part.offsetWidth;
    part.setAttribute(CLOCK_SYNC, '');
  }
  /* A timer rather than animationend: a strip hidden at this width (the bar on a phone)
     runs no animation and would keep the attribute, then blink when the width changed. */
  clearTimeout(clear);
  clear = setTimeout(() => {
    for (const part of document.querySelectorAll(`[${CLOCK_SYNC}]`)) part.removeAttribute(CLOCK_SYNC);
  }, BLINK_MS);
}
