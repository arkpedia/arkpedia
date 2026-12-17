import { useEffect, useRef, type RefObject } from 'react';
import { useClientLayoutEffect } from './useClientLayoutEffect';

/** How long after the reader's press a reorder still counts as theirs. */
const PRESS_MS = 1000;
/** At most this many cards glide; the rest just take their place. */
const MOVERS = 60;

const keyOf = (card: Element) => card.getAttribute('data-flip-key') ?? card.getAttribute('href');

/** Where each card of the grid sits, from the grid's corner: layout offsets, so a card still
 *  gliding or lifted under the pointer is read at its own place. */
function places(grid: HTMLElement) {
  const box = grid.getBoundingClientRect();
  const out = new Map<string, { x: number; y: number }>();
  for (const card of Array.from(grid.children) as HTMLElement[]) {
    const key = keyOf(card);
    if (!key) continue;
    const own = card.offsetParent === grid;
    const x = box.left + card.offsetLeft - (own ? 0 : grid.offsetLeft);
    const y = box.top + card.offsetTop - (own ? 0 : grid.offsetTop);
    // Only what the reader can see: a card off screen before or after just takes its place.
    if (y + card.offsetHeight > 0 && y < window.innerHeight) out.set(key, { x, y });
  }
  return out;
}

/**
 * A card grid whose order a filter changes: each card on screen before and after glides from
 * where it was to where it is (FLIP), so the reader sees the survivors close up rather than
 * a new grid. The layout is the new one from the first frame; each mover is drawn back to
 * its old place by a transform (--flip-x, --flip-y) that runs to none (styles/core/motion.css,
 * the U4 block). Cards that join keep their own entrance; cards that leave just go.
 *
 * Only for the reader's own change: the places are read on their press (a pointer or a key
 * outside the grid), and a reorder more than a second later, a restore from storage or a
 * link's query, the first render, or a text search the caller leaves out of `signature`,
 * moves nothing. Under reduced motion it reads and writes nothing.
 *
 * data-flip alternates a and b per card so a second glide restarts. It is never taken off
 * (on a .rise-in card that would put the entrance back and replay it); once a glide ends its
 * offset goes to zero instead, so a card React later moves in the DOM (which restarts its
 * animation: a search, a sort) replays nothing visible.
 */
export function useGridFlip(grid: RefObject<HTMLElement | null>, signature: string) {
  const before = useRef<{ at: number; places: Map<string, { x: number; y: number }> } | null>(null);
  const last = useRef(signature);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const press = (event: PointerEvent | KeyboardEvent) => {
      const el = grid.current;
      const target = event.target as Element | null;
      if (!el || reduced.matches || (target && el.contains(target))) return;
      // A mouse's back button or a history shortcut restores the last filters: no glide.
      if ('button' in event ? event.button !== 0 : event.altKey || event.ctrlKey || event.metaKey) return;
      // Typing in a search box reorders nothing a glide should show.
      if (target?.closest('input:not([type="checkbox"], [type="radio"]), textarea')) return;
      before.current = { at: performance.now(), places: places(el) };
    };
    const settle = (event: AnimationEvent) => {
      const card = event.target as HTMLElement;
      // Not the glide a second change just replaced (its cancel arrives after the new offset).
      if (event.animationName !== `grid-flip-${card.dataset?.flip}` || card.parentElement !== grid.current) return;
      card.style.setProperty('--flip-x', '0px');
      card.style.setProperty('--flip-y', '0px');
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', press, true);
    document.addEventListener('animationend', settle);
    document.addEventListener('animationcancel', settle);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', press, true);
      document.removeEventListener('animationend', settle);
      document.removeEventListener('animationcancel', settle);
    };
  }, [grid]);

  useClientLayoutEffect(() => {
    if (last.current === signature) return;
    last.current = signature;
    const was = before.current;
    before.current = null;
    const el = grid.current;
    if (!was || !el || performance.now() - was.at > PRESS_MS || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = places(el);
    let moved = 0;
    for (const card of Array.from(el.children) as HTMLElement[]) {
      const key = keyOf(card);
      const from = key ? was.places.get(key) : undefined;
      const to = key ? now.get(key) : undefined;
      const dx = from && to ? from.x - to.x : 0, dy = from && to ? from.y - to.y : 0;
      if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || moved >= MOVERS) continue;
      moved += 1;
      card.style.setProperty('--flip-x', `${Math.round(dx)}px`);
      card.style.setProperty('--flip-y', `${Math.round(dy)}px`);
      card.dataset.flip = card.dataset.flip === 'a' ? 'b' : 'a';
    }
  }, [signature, grid]);
}
