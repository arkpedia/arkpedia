import { useEffect, useRef, type ReactNode } from 'react';
import XButton from '@/components/ui/XButton';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { focusSource } from '@/lib/ui/focusSource';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';

/**
 * A record over the page: an enemy's handbook entry opened from Stronghold Protocol's
 * pools or a stage's enemies, the Isomorph's pairings. Centred and capped, scrolling
 * inside itself, with the × kept in its corner.
 *
 * Focus moves in on open so Tab starts inside the record rather than at the top of the
 * page behind it. The backdrop is a sibling rather than a parent: a click-to-dismiss
 * parent swallows every click meant for the box inside it. Escape is heard on the window,
 * not on the box: aria-modal is a promise to assistive tech and not a focus trap, so Tab
 * past the last link puts focus on the body, and a handler on the box would then answer
 * nothing. A page with its own Escape handler stands down while a record is open.
 *
 * A record opened from a directory's card (originFromFocus) grows out of that card
 * (styles/core/motion.css): before the first paint, and before focus moves in, the box's
 * transform-origin is put at the card's centre and data-from-card is set. With no card to
 * come from (a deep link, a Safari click) or under reduced motion, nothing is set.
 */
export default function RecordDialog({ label, onClose, className, originFromFocus = false, children }: {
  label: string;
  onClose: () => void;
  /** Sizes one kind of record (.gm-isorecord is narrower). */
  className?: string;
  /** Grow out of the card that was pressed to open it: the directories' records, not the
   *  notices and pickers that open on their own. */
  originFromFocus?: boolean;
  children: ReactNode;
}) {
  const t = useSiteText(COMMON_TEXT);
  const box = useRef<HTMLDivElement>(null);
  useClientLayoutEffect(() => {
    const el = box.current;
    const card = originFromFocus && el && !reducedMotion() ? focusSource(el.ownerDocument) : null;
    if (!el || !card) return;
    // transform-origin is in the box's own frame, before its centring translate(-50%, -50%)
    // moves it; the card's centre is measured from where the box sits without that.
    const r = el.getBoundingClientRect();
    const transform = getComputedStyle(el).transform;
    const shift = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    el.style.transformOrigin = `${card.left + card.width / 2 - (r.left - shift.m41)}px ${card.top + card.height / 2 - (r.top - shift.m42)}px`;
    el.setAttribute('data-from-card', '');
    // Mount only: the record keeps where it came from while it is open.
  }, []);
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="record-dialog-wrap">
      <div className="record-dialog-back" onClick={onClose} aria-hidden="true" />
      <div
        className={`record-dialog${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        ref={box}
      >
        <XButton className="record-dialog-shut" onClick={onClose} label={t('dialog.close', { label })} />
        {children}
      </div>
    </div>
  );
}
