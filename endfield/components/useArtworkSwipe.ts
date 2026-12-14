import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** Horizontal one-finger gestures cycle fitted art. Leave pinches and zoomed drags to the viewport. */
export function useArtworkSwipe(enabled: boolean, step: (direction: number) => void) {
  const origin = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);
  function onPointerDownCapture(event: PointerEvent) {
    swiped.current = false;
    origin.current = enabled && event.isPrimary && event.pointerType !== 'mouse'
      ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  }
  function onPointerUpCapture(event: PointerEvent) {
    const start = origin.current;
    origin.current = null;
    if (!enabled || !start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped.current = true;
    step(dx < 0 ? 1 : -1);
  }
  function onClickCapture(event: MouseEvent) {
    if (swiped.current && event.detail) {
      event.preventDefault();
      event.stopPropagation();
    }
    swiped.current = false;
  }
  return { onPointerDownCapture, onPointerUpCapture, onClickCapture, onPointerCancelCapture: () => { origin.current = null; } };
}
