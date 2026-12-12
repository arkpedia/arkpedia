/**
 * Plays a one-off motion on an element that is already on the page, again each time it is
 * called: a tab panel the reader just chose fading in, a guess field shaking at a wrong
 * answer. It sets the hook attribute that motion.css animates (styles/core/motion.css),
 * restarting the animation if it is still running, and takes it off when that animation
 * ends, so a later render never replays it by accident.
 *
 * `keyframes` names the animation when the moving part is a child of the marked element
 * (the icon inside a favourite button), so the mark comes off when that one ends.
 *
 * Under reduced motion it does nothing: no attribute, so nothing in motion.css matches.
 * Call it from an event handler or a layout effect (before the browser paints the change),
 * never from render.
 */
/** The listener each element's last call left, per attribute: a call made while that run
 *  is still going removes it first, since taking the attribute off cancels the run, and the
 *  old listener would hear that cancel and take the fresh mark off too. */
const armed = new WeakMap<Element, Map<string, (event: Event) => void>>();

export function replayMotion(element: Element | null | undefined, attribute: string, options: { value?: string; keyframes?: string } = {}) {
  const { value = '', keyframes } = options;
  if (!element || typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const listeners = armed.get(element) ?? new Map<string, (event: Event) => void>();
  armed.set(element, listeners);
  const previous = listeners.get(attribute);
  if (previous) {
    element.removeEventListener('animationend', previous);
    element.removeEventListener('animationcancel', previous);
  }
  element.removeAttribute(attribute);
  // Read layout once so the browser sees the attribute come off before it comes back on.
  void (element as HTMLElement).offsetWidth;
  element.setAttribute(attribute, value);
  const done = (event: Event) => {
    // A child's own animation ending bubbles here too. Only this element's counts, unless
    // the motion is a child's (an icon's pop): then the named animation, wherever it ran.
    if (keyframes ? (event as AnimationEvent).animationName !== keyframes : event.target !== element) return;
    element.removeAttribute(attribute);
    element.removeEventListener('animationend', done);
    element.removeEventListener('animationcancel', done);
    listeners.delete(attribute);
  };
  listeners.set(attribute, done);
  element.addEventListener('animationend', done);
  element.addEventListener('animationcancel', done);
}
