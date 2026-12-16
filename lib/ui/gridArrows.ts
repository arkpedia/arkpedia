import type { KeyboardEvent } from 'react';

/**
 * Arrow keys across a grid of links (the operator rosters): Left/Right step one tile,
 * Up/Down one row. The tiles stay ordinary links in Tab order; the arrows are a shortcut.
 * The row length is read from the grid's live tracks on every press, so a resize or a
 * change of text size never leaves a stale stride. A key with a modifier, or one already
 * handled, is left to the browser, and a step past either end does nothing.
 *
 * Put it on each tile, the grid's direct children: onKeyDown={e => gridArrows(e, index)}.
 * - `total`: how many tiles the list holds, when a paged grid renders fewer (default: the
 *   rendered count).
 * - `ensureRendered(index)`: called when the next tile is not rendered yet; it must render
 *   it synchronously (flushSync around the page's batch growth).
 * - `ends`: Home and End go to the first and last rendered tile (the outfit gallery).
 */
export function gridArrows(event: KeyboardEvent<HTMLElement>, index: number, options: {
  total?: number; ensureRendered?: (index: number) => void; ends?: boolean;
} = {}) {
  const { key, currentTarget } = event;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const grid = currentTarget.parentElement;
  if (!grid) return;
  if (options.ends && (key === 'Home' || key === 'End')) {
    event.preventDefault();
    ((key === 'Home' ? grid.firstElementChild : grid.lastElementChild) as HTMLElement | null)?.focus();
    return;
  }
  if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'ArrowDown' && key !== 'ArrowUp') return;
  const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
  const step = key === 'ArrowDown' ? columns : key === 'ArrowUp' ? -columns : key === 'ArrowLeft' ? -1 : 1;
  const next = index + step;
  if (next < 0 || next >= (options.total ?? grid.childElementCount)) return;
  event.preventDefault();
  // A fast key repeat can get ahead of the scroll observer at a batch edge.
  if (next >= grid.childElementCount) options.ensureRendered?.(next);
  const target = grid.children[next] as HTMLElement | undefined;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
