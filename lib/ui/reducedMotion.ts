import { getSetting } from '../settings/siteSettings';

/**
 * Whether the reader asked for reduced motion. A page that sets a short-lived mark for
 * styles/core/motion.css to play asks this first and sets nothing, so a reader who asked
 * for less motion gets no mark, no timer and nothing in document.getAnimations()
 * (docs/development/ui-primitives.md rule 23). True on the server, where nothing plays.
 */
export function reducedMotion(): boolean {
  return typeof window === 'undefined' || getSetting('ambientMotion') === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
