/**
 * Where an overlay opened from: the box of the control that had focus as it mounted (the
 * card or picture the reader pressed), for an entrance that grows out of it
 * (styles/core/motion.css). Read before the overlay moves focus into itself. Null when
 * nothing usable had focus -- the page itself (Safari leaves a clicked button unfocused;
 * a deep link presses nothing), something with no box, or something off the screen -- and
 * the caller then plays its fallback or nothing.
 */
export function focusSource(doc: Document = document): DOMRect | null {
  return sourceBox(doc.activeElement);
}

/** One control's box on screen, by the same rules: for an overlay that goes back to it. */
export function sourceBox(el: Element | null): DOMRect | null {
  const doc = el?.ownerDocument;
  if (!el?.isConnected || !doc || el === doc.body || el === doc.documentElement) return null;
  const r = el.getBoundingClientRect();
  const view = doc.defaultView;
  if (!view || !r.width || !r.height || r.bottom <= 0 || r.right <= 0 || r.top >= view.innerHeight || r.left >= view.innerWidth) return null;
  return r;
}
