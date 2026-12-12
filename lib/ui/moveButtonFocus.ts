import type { KeyboardEvent } from 'react';

/** Optional arrows for small sets of buttons in wrapping rows. Left/right
 * follow Tab order. Up/down use actual positions, including when a label
 * wraps, the reader changes text size, or the game window is resized. */
export function moveButtonFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const { key } = event;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
    .filter(button => button.getClientRects().length);
  const index = buttons.findIndex(button => button === event.target);
  if (index < 0) return;
  let next: HTMLButtonElement | undefined;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    next = buttons[index + (key === 'ArrowLeft' ? -1 : 1)];
  } else {
    const from = buttons[index].getBoundingClientRect();
    let closestRow = Infinity;
    let closestColumn = Infinity;
    for (const button of buttons) {
      const to = button.getBoundingClientRect();
      const gap = key === 'ArrowUp' ? from.top - to.bottom : to.top - from.bottom;
      if (gap < 0 || gap > closestRow) continue;
      const distance = Math.abs((to.left + to.right) - (from.left + from.right));
      if (gap < closestRow || distance < closestColumn) {
        next = button;
        closestRow = gap;
        closestColumn = distance;
      }
    }
  }
  if (next) {
    event.preventDefault();
    next.focus();
  }
}
