import { useEffect, useId, useRef, type ReactNode } from 'react';
import XButton from '@/components/ui/XButton';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_SHARED_TEXT } from './sharedStrings';

/*
 * The account page's Import popup: a modal <dialog> with the explanation and the sign-in
 * (components/account-import/GameSignIn) inside. Escape, the close button and a click on the
 * backdrop close it, and focus goes back to the button that opened it. The Pull Planner's
 * Past events open in the same frame (`className` widens it).
 */
export default function ImportDialog({ title, titleLang, publishedTranslation, children, onClose, className, dismissible = true, titleSuffix, actions }: { title: string; publishedTranslation?: boolean; /** The title's language, when it is not the page's (an official name). */ titleLang?: string; titleSuffix?: ReactNode; actions?: ReactNode; children: ReactNode; onClose: () => void; className?: string; dismissible?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId(), text = useSiteText(ACCOUNT_SHARED_TEXT);
  /* The Close button calls onClose with nothing: a caller's onClose may take arguments of its
     own (AccountActions' close takes extra query keys), and the click event is not one. */
  const close = () => onClose();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const dialog = ref.current;
    dialog?.showModal();
    /* showModal() focuses the first control it finds, which is the header's × (or an
       action beside it), and Chromium draws that in the focus ring whenever the open was
       not a click -- a deep link (/story?chapter=main_0) opened it in a teal box. The box
       takes focus instead: Escape still closes it, a screen reader still hears its title,
       and the first Tab reaches the ×, ringed for the keyboard. A body control the browser
       picked (a dialog with no header controls) keeps its focus. */
    if (dialog?.querySelector('header')?.contains(document.activeElement)) dialog.focus({ preventScroll: true });
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; previous?.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} tabIndex={-1} data-published-translation={publishedTranslation || undefined} className={`account-dialog${className ? ` ${className}` : ''}`} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); event.stopPropagation(); if (dismissible) onClose(); }} onClick={(event) => {
      if (!dismissible || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
      <header><h2 className="entity-title"><span id={titleId} lang={titleLang}>{title}</span>{titleSuffix && <> {titleSuffix}</>}</h2>{actions ? <div className="account-dialog-header-actions">{actions}{dismissible && <XButton label={text('dialog.close')} onClick={close} />}</div> : dismissible && <XButton label={text('dialog.close')} onClick={close} />}</header>
      <div className="account-dialog-body">{children}</div>
    </dialog>
  );
}
