import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

interface ModalDialogProps {
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  /** Extra class on the inner `.modal-box` frame. */
  className?: string;
  /** Extra class on the outer `<dialog className="modal-overlay ...">` element. */
  overlayClassName?: string;
  /** Whether Escape and backdrop clicks dismiss this modal (false when a child dialog sits above it). */
  dismissible?: boolean;
  /** Optional control to focus on open instead of letting the browser default to the first focusable child. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * Shared native `<dialog>` wrapper for `.modal-overlay` / `.modal-box` dialogs.
 * Locks body scroll while open, routes Escape through `onCancel`, closes on backdrop click,
 * and restores prior focus (and parent dialog scroll) on unmount.
 */
export default function ModalDialog({
  onClose,
  ariaLabel,
  ariaLabelledBy,
  className,
  overlayClassName,
  dismissible = true,
  initialFocusRef,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  const initialFocusRefHolder = useRef(initialFocusRef);
  closeRef.current = onClose;
  dismissibleRef.current = dismissible;
  initialFocusRefHolder.current = initialFocusRef;

  useEffect(() => {
    const dialog = dialogRef.current;
    const doc = dialog?.ownerDocument ?? document;
    const previousFocus = doc.activeElement as HTMLElement | null;
    const previousOverflow = doc.body.style.overflow;
    if (dialog && !dialog.open) dialog.showModal();
    doc.body.style.overflow = 'hidden';
    initialFocusRefHolder.current?.current?.focus({ preventScroll: true });
    return () => {
      if (dialog?.open) dialog.close();
      doc.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`modal-overlay${overlayClassName ? ` ${overlayClassName}` : ''}`}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (dismissibleRef.current) closeRef.current();
      }}
      onClick={(event) => {
        if (dismissibleRef.current && event.target === event.currentTarget) closeRef.current();
      }}
    >
      <div className={`modal-box${className ? ` ${className}` : ''}`} onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </dialog>
  );
}
