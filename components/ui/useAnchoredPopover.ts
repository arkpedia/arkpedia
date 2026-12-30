import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useRouter } from 'next/router';


interface PopoverController {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** Navigation menus may own dismissal while their page initializes query parameters. */
  closeOnRouteChange?: boolean;
}

/** Place the menu beside its trigger, including inside scrolled operator panels.
 * A separate toolbar can supply its disclosure state and trigger through controller. */
export function useAnchoredPopover(width: number, align: 'start' | 'end' = 'start', controller?: PopoverController, { consumeEscape = false, cap = 520 }: {
  consumeEscape?: boolean;
  /** The tallest the menu grows before it scrolls (the space beside its trigger still bounds it).
   *  Site Settings passes more: its rows wrap in long languages and on wider CJK fonts. */
  cap?: number;
} = {}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const internalButtonRef = useRef<HTMLButtonElement>(null);
  const open = controller?.open ?? internalOpen;
  const onOpenChange = controller?.onOpenChange;
  const buttonRef = controller?.buttonRef ?? internalButtonRef;
  const controlledSetOpen = useCallback<Dispatch<SetStateAction<boolean>>>(value => { onOpenChange?.(typeof value === 'function' ? value(open) : value); }, [open, onOpenChange]);
  const setOpen = onOpenChange ? controlledSetOpen : setInternalOpen;
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: cap, width });
  /* Which side of the trigger the menu went, for its entrance (styles/core/motion.css): kept
     apart from menuStyle, which callers spread into style as it is. */
  const [below, setBelow] = useState(true);
  const router = useRouter();
  const close = useCallback(() => { if (onOpenChange) onOpenChange(false); else setInternalOpen(false); }, [onOpenChange]);
  const closeOnRouteChange = controller?.closeOnRouteChange !== false;
  useEffect(() => {
    if (!closeOnRouteChange) return;
    // Debounced filters mirror their state with shallow URL updates. They must not
    // dismiss a menu the reader opened while the pending write was completing.
    const navigating = (_url: string, { shallow }: { shallow: boolean }) => { if (!shallow) close(); };
    router.events.on('routeChangeStart', navigating);
    return () => router.events.off('routeChangeStart', navigating);
  }, [router.events, close, closeOnRouteChange]);
  useClientLayoutEffect(() => {
    if (!open) return;
    // A portal into a Document PiP window has its own viewport and input events.
    const doc = buttonRef.current?.ownerDocument ?? document;
    const viewport = doc.defaultView ?? window;
    const place = () => {
      const button = buttonRef.current;
      const menu = menuRef.current;
      if (!button || !menu) return;
      const r = button.getBoundingClientRect();
      const gap = 12;
      const bounds = button.closest('main')?.getBoundingClientRect();
      const minLeft = Math.max(gap, (bounds?.left ?? 0) + gap);
      const maxRight = Math.min(viewport.innerWidth - gap, (bounds?.right ?? viewport.innerWidth) - gap);
      const menuWidth = Math.min(width, maxRight - minLeft);
      if (!r.width || !r.height || r.bottom < 0 || r.top > viewport.innerHeight) { close(); return; }
      const below = viewport.innerHeight - r.bottom - gap - 6;
      const above = r.top - gap - 6;
      const desired = Math.min(menu.scrollHeight + menu.offsetHeight - menu.clientHeight, cap);
      const useBelow = below >= desired || below >= above;
      const maxHeight = Math.max(80, Math.min(cap, useBelow ? below : above));
      const height = Math.min(desired, maxHeight);
      setPosition({
        left: Math.max(minLeft, Math.min(align === 'end' ? r.right - menuWidth : r.left, maxRight - menuWidth)),
        width: menuWidth,
        top: useBelow ? r.bottom + 6 : Math.max(gap, r.top - height - 6),
        maxHeight,
      });
      setBelow(useBelow);
    };
    place();
    const observer = new ResizeObserver(place);
    if (menuRef.current) observer.observe(menuRef.current);
    const outside = (e: PointerEvent) => {
      if (!buttonRef.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A hovered tooltip may have focus elsewhere in the enclosing dialog.
      // Let it dismiss first, before the dialog's window listener runs.
      if (consumeEscape) {
        e.preventDefault();
        e.stopPropagation();
      }
      close();
      buttonRef.current?.focus({ preventScroll: true });
    };
    doc.addEventListener('pointerdown', outside);
    doc.addEventListener('keydown', escape);
    viewport.addEventListener('resize', place);
    viewport.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      doc.removeEventListener('pointerdown', outside);
      doc.removeEventListener('keydown', escape);
      viewport.removeEventListener('resize', place);
      viewport.removeEventListener('scroll', place, true);
    };
  }, [open, width, align, close, buttonRef, consumeEscape, cap]);
  return { open, setOpen, close, buttonRef, menuRef, menuStyle: position, below };
}
