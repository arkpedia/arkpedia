import { useRef, type MouseEvent } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { readerKeyBlocked } from './StoryReaderTools';

/** Scroll gestures are bounded to the displayed scene. A flick cannot complete
 * a section, take over a long speech's own scroller or scrub through the script. */
export function useStoryTurns(index: number, count: number, move: (line:number) => void, finish: () => void,
  forwardReply?: () => void, showText:()=>boolean = () => false, reveal?:()=>void) {
  const stage = useRef<HTMLElement>(null);
  const wheel = useRef({ time:0, distance:0, turned:false });
  const swipe = useRef<{ x:number; y:number } | null>(null);
  const swiped = useRef(false);
  const last = index === count - 1;
  const advance = () => {
    if (showText()) return;
    if (last) finish();
    else move(index + 1);
  };

  // A turn sent on the first visible frame must target the line already on screen.
  useClientLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    function keydown(event: KeyboardEvent) {
      if (!['ArrowLeft', 'ArrowRight', ' '].includes(event.key) || event.shiftKey || readerKeyBlocked(event)) return;
      if (event.key === ' ' && event.target instanceof Element) {
        // A tap on the newest speech leaves focus on the pane. Space
        // continues the story there, but still scrolls a browsed passage.
        const reading = event.target.matches('article[data-history][data-reader-pointer]') && !event.target.scrollTop;
        if (!reading && event.target.closest('button, a, [role=region], article[tabindex]')) return;
      }
      event.preventDefault();
      if (event.key === 'ArrowLeft') move(index - 1);
      else if (event.key === ' ' && reveal) { if (!event.repeat) reveal(); }
      else if (showText()) return;
      else if (event.key === 'ArrowRight' && forwardReply) {
        if (!event.repeat) forwardReply();
      }
      else if (!last) move(index + 1);
      else if (!event.repeat) finish();
    }
    function blocked(event: WheelEvent | TouchEvent) {
      return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest('a, input, select, textarea, [role=region], [data-line-controls]'));
    }
    function onWheel(event: WheelEvent) {
      if (blocked(event) || !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const state = wheel.current;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
      if (event.timeStamp - state.time > 180 || delta * state.distance < 0) {
        state.distance = 0;
        state.turned = false;
      }
      state.time = event.timeStamp;
      if (state.turned) return;
      state.distance += delta;
      if (Math.abs(state.distance) < 32) return;
      state.turned = true;
      if (state.distance < 0 || !showText()) move(index + Math.sign(state.distance));
    }
    function start(event: TouchEvent) {
      swiped.current = false;
      const touch = event.touches[0];
      swipe.current = event.touches.length === 1 && !blocked(event) ? { x:touch.clientX, y:touch.clientY } : null;
    }
    function reset() { swiped.current = false; swipe.current = null; }
    function end(event: TouchEvent) {
      const from = swipe.current;
      swipe.current = null;
      if (!from || event.touches.length || !event.changedTouches.length) return;
      const touch = event.changedTouches[0];
      const dy = from.y - touch.clientY;
      if (Math.abs(dy) < 36 || Math.abs(dy) <= Math.abs(from.x - touch.clientX)) return;
      swiped.current = true;
      if (dy < 0 || !showText()) move(index + Math.sign(dy));
    }
    window.addEventListener('keydown', keydown);
    node.addEventListener('wheel', onWheel, { passive:false });
    node.addEventListener('pointerdown', reset);
    node.addEventListener('touchcancel', reset);
    node.addEventListener('touchstart', start, { passive:true });
    node.addEventListener('touchend', end, { passive:true });
    return () => {
      window.removeEventListener('keydown', keydown);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('pointerdown', reset);
      node.removeEventListener('touchcancel', reset);
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchend', end);
    };
  }, [index, last, move, finish, forwardReply, showText, reveal]);

  function preventDuplicateTap(event: MouseEvent) {
    if (!swiped.current || !event.detail) return;
    swiped.current = false;
    event.stopPropagation();
    event.preventDefault();
  }
  return { stage, advance, last, preventDuplicateTap };
}
