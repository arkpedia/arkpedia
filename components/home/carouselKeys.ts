import type { KeyboardEvent } from 'react';

/** Move focus with the selection, retaining the buttons' native Enter and Space. */
export function carouselKeys(event: KeyboardEvent<HTMLDivElement>, select: (index: number) => void) {
  if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
  const current = buttons.indexOf(event.target);
  if (current < 0) return;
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
  select(next);
}
