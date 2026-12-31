import { reducedMotion } from '@/lib/ui/reducedMotion';
/**
 * Where an explicit jump landed, for both sites' operator pages: the section the reader sent
 * the page to (the section menu, a #link, the voice-lines button; on Endfield also a ?skill=
 * or #section arrival) draws a ring inside its border that fades back to rest
 * (styles/core/motion.css, the "Motion sweep 2026-12: U4" block). The scroll stays instant;
 * this only says which box is the one. Never from scroll-spy.
 *
 * A data attribute rather than :focus, since a click inside a focusable section focuses it
 * and would flash it again. It alternates a and b so a second jump to the same box restarts
 * the ring without remounting anything, and comes off on a timer rather than animationend,
 * which a section hidden at this width never fires (it would ring when shown again).
 */
const LANDED_MS = 500;

let landed: HTMLElement | null = null;
let clear: ReturnType<typeof setTimeout> | undefined;

export function markLanded(target: HTMLElement | null): void {
  if (!target || typeof window === 'undefined' || reducedMotion()) return;
  if (landed && landed !== target) delete landed.dataset.landed;
  target.dataset.landed = target.dataset.landed === 'a' ? 'b' : 'a';
  landed = target;
  clearTimeout(clear);
  clear = setTimeout(() => {
    if (landed) delete landed.dataset.landed;
    landed = null;
  }, LANDED_MS);
}
