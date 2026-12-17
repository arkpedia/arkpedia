import type { KeyboardEvent } from 'react';

/**
 * Arrow keys for a carousel's row of slide buttons (the home Events tiles): Left/Up and
 * Right/Down step to the neighbour and wrap, Home and End jump to the ends, and focus moves
 * with the selection. With no `select` only focus moves, and Up and Down are left to scroll the
 * page (the event page's jump bar, whose press moves the reader down it). Enter and Space stay the buttons' own; a key with a modifier is left
 * to the browser. Put it on the buttons' container: onKeyDown={e => carouselKeys(e, select)}.
 */
export function carouselKeys(event: KeyboardEvent<HTMLElement>, select?: (index: number) => void) {
  if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
  const current = buttons.indexOf(event.target);
  if (current < 0) return;
  if (!select && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return;
  let next: number;
  switch (event.key) {
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    case 'ArrowLeft':
    case 'ArrowUp': next = (current + buttons.length - 1) % buttons.length; break;
    case 'ArrowRight':
    case 'ArrowDown': next = (current + 1) % buttons.length; break;
    default: return;
  }
  event.preventDefault();
  buttons[next].focus();
  select?.(next);
}
