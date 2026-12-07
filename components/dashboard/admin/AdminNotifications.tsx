import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import XButton from '@/components/ui/XButton';
import { useAnchoredPopover } from './useAdminPopover';
import styles from './AdminKit.module.css';

export type NoticeTone = 'success' | 'error' | 'info';

export interface AdminNotice {
  tone: NoticeTone;
  /** What happened, in a few words: "Published to Surtr's page". */
  title: string;
  /** One more line when it helps: what is still pending, or why it failed. */
  detail?: string;
  /** Where to see the result. Opens in a new tab. */
  link?: { href: string; label: string };
}

interface LoggedNotice extends AdminNotice { id: number; at: number }

const LOG_KEY = 'arkpedia-admin-notices';
const LOG_SIZE = 20;
const TOAST_MS: Record<NoticeTone, number> = { success: 6000, info: 6000, error: 12000 };

const NotifyContext = createContext<(notice: AdminNotice) => void>(() => {});
interface LogState { log: LoggedNotice[]; unseen: number; markSeen: () => void; clear: () => void }
const LogContext = createContext<LogState>({ log: [], unseen: 0, markSeen: () => {}, clear: () => {} });

/** Report the outcome of a save, a publish or a failure. Every Admin view uses this one. */
export const useAdminNotify = () => useContext(NotifyContext);

/** The newest notice's number, 0 before the first: it changes each time a view reports an
 *  outcome, which is when Admin's counts may have changed. */
export const useLatestNotice = () => useContext(LogContext).log[0]?.id ?? 0;

function readLog(): LoggedNotice[] {
  try {
    const rows = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? '[]') as LoggedNotice[];
    return Array.isArray(rows) ? rows.slice(0, LOG_SIZE) : [];
  } catch { return []; }
}

const TONE_GLYPH: Record<NoticeTone, ReactNode> = {
  success: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path data-admin-check d="m5 12.500 4.500 4.500L19 7.500" /></svg>,
  error: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" aria-hidden="true"><path d="M12 7v6" /><path d="M12 17v.01" /></svg>,
  info: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" aria-hidden="true"><path d="M12 11v6" /><path d="M12 7v.01" /></svg>,
};

const TONE_WORD: Record<NoticeTone, string> = { success: 'Done', error: 'Failed', info: 'Note' };

function timeOf(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(at));
}

/**
 * Admin's notifications: a toast for each outcome and a log behind the bell, so a publish
 * that finished while this tab was in the background is still there to read. The views'
 * own `role="status"` and `role="alert"` lines stay as they are and remain what a screen
 * reader hears; a toast is not a live region, so nothing is announced twice.
 */
export function AdminNotificationsProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<LoggedNotice[]>([]);
  const [log, setLog] = useState<LoggedNotice[]>([]);
  const [unseen, setUnseen] = useState(0);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());
  const baseTitle = useRef<string | null>(null);

  useEffect(() => {
    const saved = readLog();
    setLog(saved);
    nextId.current = saved.reduce((max, row) => Math.max(max, row.id), 0) + 1;
    const pending = timers.current;
    return () => { for (const timer of pending.values()) window.clearTimeout(timer); };
  }, []);

  // A notice that arrives while the tab is hidden marks the tab title until it is seen.
  useEffect(() => {
    const restore = () => {
      if (document.hidden || baseTitle.current === null) return;
      document.title = baseTitle.current;
      baseTitle.current = null;
    };
    document.addEventListener('visibilitychange', restore);
    return () => document.removeEventListener('visibilitychange', restore);
  }, []);

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(rows => rows.filter(row => row.id !== id));
  }, []);

  const notify = useCallback((notice: AdminNotice) => {
    const row: LoggedNotice = { ...notice, id: nextId.current++, at: Date.now() };
    setToasts(rows => [...rows.slice(-3), row]);
    setLog(rows => {
      const next = [row, ...rows].slice(0, LOG_SIZE);
      try { sessionStorage.setItem(LOG_KEY, JSON.stringify(next)); } catch { /* A full or blocked store only loses the log. */ }
      return next;
    });
    setUnseen(count => count + 1);
    timers.current.set(row.id, window.setTimeout(() => dismiss(row.id), TOAST_MS[row.tone]));
    if (document.hidden) {
      baseTitle.current ??= document.title;
      document.title = `● ${baseTitle.current}`;
    }
  }, [dismiss]);

  const logState = useMemo<LogState>(() => ({
    log, unseen,
    markSeen: () => setUnseen(0),
    clear: () => {
      setLog([]); setUnseen(0);
      try { sessionStorage.removeItem(LOG_KEY); } catch { /* Nothing stored. */ }
    },
  }), [log, unseen]);

  return <NotifyContext.Provider value={notify}>
    <LogContext.Provider value={logState}>
      {children}
      <div className={styles.toasts} role="region" aria-label="Notifications">
        {toasts.map(toast => <div key={toast.id} className={styles.toast} data-admin-toast data-tone={toast.tone}>
          <span className={styles.toastGlyph}>{TONE_GLYPH[toast.tone]}</span>
          <div className={styles.toastBody}>
            <strong>{toast.title}</strong>
            {toast.detail && <span>{toast.detail}</span>}
            {toast.link && <a href={toast.link.href} target="_blank" rel="noopener noreferrer">{toast.link.label} <ExternalLinkIcon /></a>}
          </div>
          <XButton label="Dismiss notification" dense className={styles.toastClose} onClick={() => dismiss(toast.id)} />
        </div>)}
      </div>
    </LogContext.Provider>
  </NotifyContext.Provider>;
}

/** The bell in Admin's top bar: recent notifications, newest first. */
export function AdminNotificationBell() {
  const { log, unseen, markSeen, clear } = useContext(LogContext);
  const { open, toggle, buttonRef, panelRef } = useAnchoredPopover(markSeen);
  return <div className={styles.bell}>
    <button ref={buttonRef} type="button" className={`ghost btn-icon ${styles.bellButton}`} aria-haspopup="dialog" aria-expanded={open}
      aria-label={unseen ? `Notifications, ${unseen} new` : 'Notifications'} title="Notifications" onClick={toggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15L6 16Z" /><path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unseen > 0 && <span className={`${styles.dot} ${styles.bellDot}`} data-admin-dot aria-hidden="true" />}
    </button>
    {open && <div ref={panelRef} className={styles.bellPanel} data-admin-popover role="dialog" aria-label="Recent notifications">
      <div className={styles.bellHead}>
        <span className="label-tag">Recent</span>
        {log.length > 0 && <button type="button" className="ghost btn-sm" onClick={clear}>Clear</button>}
      </div>
      {log.length ? <ul className={styles.bellList}>
        {log.map(row => <li key={row.id} data-tone={row.tone}>
          <span className={styles.toastGlyph}>{TONE_GLYPH[row.tone]}</span>
          <div className={styles.toastBody}>
            <strong><span className="visually-hidden">{TONE_WORD[row.tone]}: </span>{row.title}</strong>
            {row.detail && <span>{row.detail}</span>}
            {row.link && <a href={row.link.href} target="_blank" rel="noopener noreferrer">{row.link.label} <ExternalLinkIcon /></a>}
          </div>
          <time dateTime={new Date(row.at).toISOString()}>{timeOf(row.at)}</time>
        </li>)}
      </ul> : <p className={styles.bellEmpty}>Saves, publishes and failures from this session appear here.</p>}
    </div>}
  </div>;
}
