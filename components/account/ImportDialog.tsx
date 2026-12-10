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
export default function ImportDialog({ title, titleLang, children, onClose, className, dismissible = true, titleSuffix, actions }: { title: string; /** The title's language, when it is not the page's (an official name). */ titleLang?: string; titleSuffix?: ReactNode; actions?: ReactNode; children: ReactNode; onClose: () => void; className?: string; dismissible?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId(), text = useSiteText(ACCOUNT_SHARED_TEXT);
  /* The Close button calls onClose with nothing: a caller's onClose may take arguments of its
     own (AccountActions' close takes extra query keys), and the click event is not one. */
  const close = () => onClose();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    ref.current?.showModal();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return (
    <dialog ref={ref} className={`account-dialog${className ? ` ${className}` : ''}`} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); event.stopPropagation(); if (dismissible) onClose(); }} onClick={(event) => {
      if (!dismissible || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
      <header><h2 className="entity-title"><span id={titleId} lang={titleLang}>{title}</span>{titleSuffix && <> {titleSuffix}</>}</h2>{actions ? <div className="account-dialog-header-actions">{actions}{dismissible && <XButton label={text('dialog.close')} onClick={close} />}</div> : dismissible && <XButton label={text('dialog.close')} onClick={close} />}</header>
      <div className="account-dialog-body">{children}</div>
    </dialog>
  );
}
