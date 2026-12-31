import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { createPortal } from 'react-dom';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';


type Session = {
  kind: 'pointer' | 'native'; from: number; x: number; y: number; startX: number; startY: number;
  active: boolean; title: string; width: number; target: number | null; list: HTMLElement; row: HTMLElement;
  intentY: number; scrollIntent: -1 | 0 | 1;
  handle?: HTMLButtonElement; pointerId?: number;
};

/**
 * The part of a song list the reader can see: the window cuts it, and so does the music section's
 * player bar, which sticks to the bottom of the window over whatever scrolls under it. Edge
 * scrolling starts at this bottom, not at a bottom hidden under the bar (on a phone, dragging to
 * the visible end of the queue scrolled nothing).
 */
function visibleBounds(list: HTMLElement, scrollPage: boolean, bottomOverlay?: string) {
  const r = list.getBoundingClientRect();
  const bar = bottomOverlay ? document.querySelector<HTMLElement>(bottomOverlay) : null;
  const barTop = bar && ['sticky', 'fixed'].includes(getComputedStyle(bar).position) ? bar.getBoundingClientRect().top : window.innerHeight;
  const navHeight = scrollPage ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) : 0;
  const top = Math.max(r.top, navHeight || 0);
  const bottom = Math.max(top, Math.min(r.bottom, barTop, window.innerHeight));
  return { left: r.left, right: r.right, top, bottom, height: bottom - top };
}

function updatePosition(current: Session, x: number, y: number) {
  const delta = y - current.intentY;
  // A small reversal pauses scrolling before the pointer has left the edge zone.
  // Accumulate tiny movements while ignoring jitter under three pixels.
  if (Math.abs(delta) >= 3) {
    current.scrollIntent = delta < 0 ? -1 : 1;
    current.intentY = y;
  }
  current.x = x; current.y = y;
}

/** Pointer handles and native row drags share hit testing, edge scrolling and feedback. */
export function useListReorder(onMove: (from: number, to: number) => void, revision: unknown,
  { scrollPage = false, bottomOverlay, onActivate }: { scrollPage?: boolean; bottomOverlay?: string; onActivate?: () => void } = {}) {
  const t = useSiteText(COMMON_TEXT);
  const list = useRef<HTMLDivElement>(null);
  const draggedHandle = useRef(false);
  const callbacks = useRef({ onMove, onActivate });
  callbacks.current = { onMove, onActivate };
  const session = useRef<Session | null>(null);
  const frame = useRef<number | null>(null);
  const lastTime = useRef(0);
  const ghostRef = useRef<HTMLDivElement>(null);
  const before = useRef<Map<HTMLElement, number> | null>(null);
  const [dragPos, setDragPos] = useState<number | null>(null);
  const [overPos, setOverPos] = useState<number | null>(null);
  const [ghost, setGhost] = useState<{ title: string; width: number; x: number; y: number } | null>(null);
  const [outside, setOutside] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const move = useCallback((from: number, to: number) => {
    if (from === to || !list.current) return;
    before.current = new Map([...list.current.querySelectorAll<HTMLElement>('[data-display-pos]')]
      .map(row => [row, row.getBoundingClientRect().top]));
    callbacks.current.onMove(from, to);
  }, []);
  useClientLayoutEffect(() => {
    const positions = before.current;
    before.current = null;
    if (!positions || reducedMotion()) return;
    for (const [row, top] of positions) {
      if (!row.isConnected) continue;
      const delta = top - row.getBoundingClientRect().top;
      if (!delta || Math.abs(delta) > window.innerHeight) continue;
      row.getAnimations().forEach(animation => animation.cancel());
      row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }, [revision]);

  const resolve = useCallback(() => {
    const current = session.current;
    if (!current?.active) return;
    const hit = document.elementFromPoint(current.x, current.y);
    // A drop belongs to the list that started it, including when another list overlaps it.
    const bounds = visibleBounds(current.list, scrollPage, bottomOverlay);
    const rect = current.list.getBoundingClientRect();
    const overBar = bottomOverlay && hit?.closest(bottomOverlay) && !hit.closest('[data-reorder-list]')
      && current.x >= rect.left && current.x <= rect.right && current.y >= rect.top && current.y <= rect.bottom;
    let target: number | null = null;
    if (current.list.contains(hit) || overBar) {
      let distance = Infinity;
      for (const row of current.list.querySelectorAll<HTMLElement>('[data-display-pos]')) {
        const r = row.getBoundingClientRect();
        if (r.bottom < bounds.top || r.top > bounds.bottom) continue;
        const d = Math.abs(current.y - (r.top + r.bottom) / 2);
        if (d < distance) { distance = d; target = Number(row.dataset.displayPos); }
      }
    }
    current.target = target;
    setOverPos(value => value === target ? value : target);
    setOutside(target === null);
    if (ghostRef.current) {
      const width = Math.min(current.width, 300, window.innerWidth - 24);
      const left = Math.max(12, Math.min(current.x + 14, window.innerWidth - width - 12));
      const top = Math.max(12, Math.min(current.y + 16, window.innerHeight - ghostRef.current.offsetHeight - 12));
      ghostRef.current.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    }
  }, [bottomOverlay, scrollPage]);
  const tick = useCallback((now: number) => {
    const current = session.current;
    if (!current?.active) return;
    resolve();
    const dt = lastTime.current ? Math.min(now - lastTime.current, 32) / 1000 : 0;
    lastTime.current = now;
    if (current.target !== null) {
      const bounds = visibleBounds(current.list, scrollPage, bottomOverlay);
      const edge = Math.min(80, bounds.height / 3);
      const up = Math.max(0, (bounds.top + edge - current.y) / edge);
      const down = Math.max(0, (current.y - bounds.bottom + edge) / edge);
      // Up to 3,000px/s; a stationary pointer keeps scrolling and loading new batches.
      const edgeVelocity = 3000 * (Math.min(1, down) ** 2 - Math.min(1, up) ** 2);
      const velocity = edgeVelocity * current.scrollIntent < 0 ? 0 : edgeVelocity;
      if (velocity) {
        const distance = velocity * dt;
        if (scrollPage) {
          const rect = current.list.getBoundingClientRect();
          window.scrollBy(0, Math.max(rect.top - bounds.top, Math.min(distance, rect.bottom - bounds.bottom)));
        } else {
          current.list.scrollTop += distance;
        }
        resolve();
      }
    }
    frame.current = requestAnimationFrame(tick);
  }, [resolve, scrollPage, bottomOverlay]);
  const finish = useCallback((commit: boolean) => {
    const current = session.current;
    session.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    lastTime.current = 0;
    if (current?.handle && current.pointerId !== undefined && current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
    if (current?.active) {
      if (commit && current.target !== null && current.row.isConnected && Number(current.row.dataset.displayPos) === current.from) {
        move(current.from, current.target);
        setAnnouncement(t('reorder.moved', { title: current.title, position: current.target + 1 }));
      } else setAnnouncement(t('reorder.cancelled', { title: current.title }));
    }
    setDragPos(null); setOverPos(null); setGhost(null); setOutside(false);
  }, [move, t]);
  const activate = useCallback(() => {
    const current = session.current;
    if (!current) return;
    current.active = true;
    callbacks.current.onActivate?.();
    draggedHandle.current = current.kind === 'pointer';
    setDragPos(current.from);
    if (current.kind === 'pointer') setGhost({ title: current.title, width: Math.min(current.width, 300, window.innerWidth - 24), x: current.x, y: current.y });
    setAnnouncement(t('reorder.moving', { title: current.title }));
    frame.current = requestAnimationFrame(tick);
  }, [tick, t]);
  const startPointer = useCallback((event: PointerEvent<HTMLButtonElement>, from: number, title: string) => {
    if (!event.isPrimary || event.button !== 0 || session.current || !list.current) return;
    draggedHandle.current = false;
    event.preventDefault();
    const handle = event.currentTarget;
    const row = handle.closest<HTMLElement>('[data-display-pos]')!;
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    session.current = { kind: 'pointer', from, title, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      width: row.getBoundingClientRect().width, handle, pointerId: event.pointerId, active: false, row, list: list.current, target: null,
      intentY: event.clientY, scrollIntent: 0 };
  }, []);
  const startNative = useCallback((event: DragEvent<HTMLDivElement>, from: number, title: string) => {
    if (!list.current || session.current || (event.target as HTMLElement).closest('button:not([data-reorder-surface]), input, select, textarea, label, a')) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(from));
    session.current = { kind: 'native', from, title, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      width: event.currentTarget.getBoundingClientRect().width, active: false, row: event.currentTarget, list: list.current, target: null,
      intentY: event.clientY, scrollIntent: 0 };
    activate();
  }, [activate]);
  useEffect(() => {
    const pointerMove = (event: globalThis.PointerEvent) => {
      const current = session.current;
      if (current?.kind !== 'pointer' || event.pointerId !== current.pointerId) return;
      updatePosition(current, event.clientX, event.clientY);
      if (!current.active && Math.hypot(current.x - current.startX, current.y - current.startY) >= 5) activate();
      if (current.active) { event.preventDefault(); resolve(); }
    };
    const pointerUp = (event: globalThis.PointerEvent) => {
      const current = session.current;
      if (current?.kind !== 'pointer' || event.pointerId !== current.pointerId) return;
      current.x = event.clientX; current.y = event.clientY;
      resolve(); finish(true);
    };
    const dragOver = (event: globalThis.DragEvent) => {
      const current = session.current;
      if (current?.kind !== 'native') return;
      updatePosition(current, event.clientX, event.clientY);
      resolve();
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = current.target === null ? 'none' : 'move';
    };
    const nativeDrag = (event: globalThis.DragEvent) => {
      const current = session.current;
      if (current?.kind !== 'native' || (!event.clientX && !event.clientY)) return;
      // Keep coordinates fresh even while scrolling changes the hovered row.
      updatePosition(current, event.clientX, event.clientY);
      resolve();
    };
    const drop = (event: globalThis.DragEvent) => {
      const current = session.current;
      if (current?.kind !== 'native') return;
      event.preventDefault();
      current.x = event.clientX; current.y = event.clientY;
      resolve(); finish(true);
    };
    const cancel = () => { if (session.current) finish(false); };
    // Browsers cancel the pointer stream when handing control to native HTML dragging.
    const pointerCancel = () => { if (session.current?.kind === 'pointer') finish(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && session.current) { event.preventDefault(); cancel(); } };
    window.addEventListener('pointermove', pointerMove, { passive: false });
    window.addEventListener('pointerup', pointerUp);
    window.addEventListener('pointercancel', pointerCancel);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('drag', nativeDrag);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      window.removeEventListener('pointermove', pointerMove); window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', pointerCancel); window.removeEventListener('dragover', dragOver);
      window.removeEventListener('drag', nativeDrag);
      window.removeEventListener('drop', drop); window.removeEventListener('dragend', cancel);
      window.removeEventListener('blur', cancel); window.removeEventListener('keydown', escape);
    };
  }, [activate, resolve, finish]);
  const feedback = <>
    <span className="visually-hidden" role="status">{announcement}</span>
    {ghost && createPortal(<div ref={ghostRef} className={`reorder-ghost${outside ? ' cancelling' : ''}`} style={{ width: ghost.width, transform: `translate3d(${Math.max(12, Math.min(ghost.x + 14, window.innerWidth - ghost.width - 12))}px, ${Math.max(12, Math.min(ghost.y + 16, window.innerHeight - 70))}px, 0)` }} aria-hidden="true">
      <b>{ghost.title}</b><small>{outside ? t('reorder.releaseCancel') : t('reorder.releaseMove')}</small>
    </div>, document.body)}
  </>;
  function dropSide(position: number): 'before' | 'after' | null {
    if (dragPos === null || position !== overPos || position === dragPos) return null;
    return dragPos < position ? 'after' : 'before';
  }
  return { list, draggedHandle, dragPos, dropSide, nativeDragging: dragPos !== null && session.current?.kind === 'native', startPointer, startNative, move, feedback, cancel: () => finish(false) };
}
