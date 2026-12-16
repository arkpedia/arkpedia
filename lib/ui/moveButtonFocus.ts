import type { KeyboardEvent } from 'react';

/**
 * Arrow keys for a small set of buttons that wraps: Left and Right follow Tab order, Up and
 * Down go to the nearest button of the row above or below by its measured place, so a wrapped
 * label, a larger text size or a resize never leaves a stale row length. Focus only: Enter and
 * Space stay the buttons' own, a key with a modifier is left to the browser, and a step past
 * an end does nothing. For a grid of links use gridArrows; for a carousel's pips carouselKeys.
 * Put it on the buttons' container: onKeyDown={moveButtonFocus}.
 */
export function moveButtonFocus(event: KeyboardEvent<HTMLElement>) {
  const { key, currentTarget, target } = event;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown') return;
  const buttons = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(button => button.getClientRects().length);
  const index = buttons.findIndex(button => button === target);
  if (index < 0) return;
  let next: HTMLButtonElement | undefined;
  if (key === 'ArrowLeft' || key === 'ArrowRight') next = buttons[index + (key === 'ArrowLeft' ? -1 : 1)];
  else {
    const from = buttons[index].getBoundingClientRect();
    let nearestRow = Infinity;
    let nearestColumn = Infinity;
    for (const button of buttons) {
      const to = button.getBoundingClientRect();
      const gap = key === 'ArrowUp' ? from.top - to.bottom : to.top - from.bottom;
      if (gap < 0 || gap > nearestRow) continue;
      const offset = Math.abs((to.left + to.right) - (from.left + from.right));
      if (gap === nearestRow && offset >= nearestColumn) continue;
      next = button;
      nearestRow = gap;
      nearestColumn = offset;
    }
  }
  if (!next) return;
  event.preventDefault();
  next.focus();
}
