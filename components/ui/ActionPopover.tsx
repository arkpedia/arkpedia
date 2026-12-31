import { useEffect, useId, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from './useAnchoredPopover';

/** Site Settings, on Arkpedia and Endfield: its rows wrap in long languages (French, Russian) and on
 *  wider CJK fonts, and every choice should show without a scroll where the screen has the room. */
export const SETTINGS_MENU_CAP = 960;

/** A non-modal disclosure: ordinary links/buttons keep their native Tab behavior. */
export default function ActionPopover({ label, trigger, children, className = '', width = 260, align = 'start', onOpen, navigation = false, textTrigger = false, cap }: {
  label: string; trigger: ReactNode; children: ReactNode; className?: string; width?: number; align?: 'start' | 'end'; onOpen?: () => void; navigation?: boolean; textTrigger?: boolean;
  /** How tall the menu grows before it scrolls; useAnchoredPopover's default when unset. */
  cap?: number;
}) {
  const { open, setOpen, close, buttonRef, menuRef, menuStyle, below } = useAnchoredPopover(width, align, undefined, { cap });
  const id = useId();
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('a, button:not(:disabled), input, [tabindex="0"]')?.focus({ preventScroll: true });
  }, [open, menuRef]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Dismiss this disclosure before a containing native dialog receives Escape.
      event.preventDefault(); event.stopImmediatePropagation(); close();
      buttonRef.current?.focus({ preventScroll: true });
    };
    const doc = buttonRef.current?.ownerDocument ?? document;
    doc.addEventListener('keydown', escape, true);
    return () => doc.removeEventListener('keydown', escape, true);
  }, [open, close, buttonRef]);
  return <>
    <button type="button" ref={buttonRef} className={`action-popover-trigger${textTrigger ? ' action-popover-text' : ''} ${className}`} aria-label={label} title={label}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{trigger}</button>
    {open && createPortal(<div id={id} ref={menuRef} className={`action-popover${navigation ? ' header-action-menu site-nav-pop' : ''}`} role="region" aria-label={label}
      /* data-popover: the menus' one entrance (motion.css), which rises from below when the menu opened above. */
      data-popover="" style={{ ...menuStyle, position: 'fixed', ...(below ? null : { '--pop-from': '4px' }) } as CSSProperties} onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const selector = 'a[href], button:not(:disabled), input:not(:disabled), [tabindex="0"]';
        const visible = (element: HTMLElement) => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden' && !element.closest('[inert]');
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(selector)].filter(visible);
        const boundary = event.shiftKey ? controls[0] : controls.at(-1);
        if (event.currentTarget.ownerDocument.activeElement !== boundary) return;
        // A portal sits at the end of its DOM root. Restore logical header order
        // instead of sending Tab into the footer or out of the browser document.
        event.preventDefault(); close();
        const trigger = buttonRef.current;
        if (!trigger) return;
        if (event.shiftKey) { trigger.focus(); return; }
        const root = trigger.closest('dialog') ?? trigger.ownerDocument.body;
        const following = [...root.querySelectorAll<HTMLElement>(selector)].filter(element => visible(element) && !menuRef.current?.contains(element));
        (following[following.indexOf(trigger) + 1] ?? trigger).focus();
      }} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== buttonRef.current) close();
      }}>{children}</div>, buttonRef.current?.closest('dialog') ?? buttonRef.current?.ownerDocument.body ?? document.body)}
  </>;
}
