import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import styles from './AdminKit.module.css';

export interface ConfirmOptions {
  /** The question: "Remove recommendation 2?". */
  title: string;
  /** What happens if the editor agrees, in plain words. */
  body?: ReactNode;
  /** The agreeing button's verb: "Remove", "Discard edits". */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for something that deletes or discards work. */
  tone?: 'default' | 'danger';
}

type Ask = (options: ConfirmOptions) => Promise<boolean>;

// Outside the provider (a view rendered on its own in a test) the browser's dialog still asks.
const ConfirmContext = createContext<Ask>(async options => window.confirm(options.title));

/** Ask before discarding or deleting. Resolves true when the editor agrees. */
export const useConfirm = () => useContext(ConfirmContext);

/**
 * Admin's one confirmation dialog, in place of the browser's `confirm`: it states the
 * consequence, names the action on its button, and cannot be answered by a stray Enter
 * on the page behind it. Cancel has the focus when it opens.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const settle = useRef<((agreed: boolean) => void) | null>(null);
  const cancel = useRef<HTMLButtonElement | null>(null);

  // The dialog opens itself in its own effect, which runs before this one, and a modal
  // dialog puts the focus on its first control (the ×): move it to Cancel, the safe answer.
  useEffect(() => { if (options) cancel.current?.focus(); }, [options]);

  const ask = useCallback<Ask>(next => new Promise<boolean>(resolve => {
    settle.current?.(false);
    settle.current = resolve;
    setOptions(next);
  }), []);

  const answer = (agreed: boolean) => {
    settle.current?.(agreed);
    settle.current = null;
    setOptions(null);
  };

  return <ConfirmContext.Provider value={ask}>
    {children}
    {options && <ImportDialog title={options.title} className={styles.confirm} onClose={() => answer(false)}>
      {options.body && <div className={styles.confirmBody}>{options.body}</div>}
      <div className={styles.confirmActions}>
        <button ref={cancel} type="button" className="ghost btn-sm" onClick={() => answer(false)}>{options.cancelLabel ?? 'Cancel'}</button>
        {options.tone === 'danger'
          ? <button type="button" className="danger btn-sm" onClick={() => answer(true)}>{options.confirmLabel}</button>
          : <button type="button" className="primary btn-sm" onClick={() => answer(true)}>{options.confirmLabel}</button>}
      </div>
    </ImportDialog>}
  </ConfirmContext.Provider>;
}
