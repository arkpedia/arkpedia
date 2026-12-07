import { useCallback, useEffect, useRef, useState } from 'react';
import { PAGE_NAMES, type MaintenanceStatus, type RefreshPage } from '@/lib/dashboard/refreshPages';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import StoryMapRefresh from './StoryMapRefresh';
import { ADMIN_ICON, IconAction, Skeleton, StatusPill, type PillTone } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import styles from './PageMaintenance.module.css';

const STALE_MS = 30_000;

const TEXT = {
  heading: 'Public pages',
  intro: 'Whether each public page serves the published version. Refresh a page that serves another one.',
  check: 'Check versions',
  checking: 'Checking…',
  refreshAll: (count: number) => `Refresh all outdated (${count})`,
  refreshingAll: 'Refreshing outdated…',
  published: 'Published version',
  unavailable: 'unavailable',
  checked: 'Checked',
  checkingPages: 'Checking the public pages…',
  allCurrent: (count: number) => `All ${count} pages serve the published version.`,
  someOutdated: (outdated: number, count: number) => `${outdated} of ${count} pages ${outdated === 1 ? 'serves' : 'serve'} a different version.`,
  current: 'Current',
  different: 'Different version',
  noVersion: 'Version unavailable',
  noComparison: 'Comparison unavailable',
  lastRefresh: 'Last admin refresh',
  none: 'None recorded',
  historyUnavailable: 'Unavailable',
  refresh: 'Refresh',
  refreshing: 'Refreshing…',
  statusUnavailable: 'Page status is unavailable. Try checking again.',
  checkFailed: 'Could not check page status.',
  versionsChecked: 'Page versions checked.',
  refreshed: (name: string) => `${name} refreshed.`,
  refreshFailed: (name: string) => `Could not refresh ${name}. Check its status and try again.`,
  noticeRefreshed: (name: string) => `${name} refreshed`,
  noticeNotRefreshed: (name: string) => `${name} not refreshed`,
  batchDone: (count: number) => `Refreshed ${count} ${count === 1 ? 'outdated page' : 'outdated pages'}.`,
  batchNotice: (count: number) => `${count} ${count === 1 ? 'page' : 'pages'} refreshed`,
  batchFailed: (list: string) => `Failed: ${list}.`,
  batchFailedNotice: (count: number) => `${count} ${count === 1 ? 'page' : 'pages'} not refreshed`,
  batchNone: 'No pages refreshed.',
} as const;

export default function PageMaintenance({ active = true, sample = false }: { active?: boolean; sample?: boolean }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const [data, setData] = useState<MaintenanceStatus>();
  const [busy, setBusy] = useState<RefreshPage | 'check' | 'batch' | null>('check');
  const [message, setMessage] = useState('');
  const lastCheckedRef = useRef(0);
  const wasActiveRef = useRef(active);

  const readStatus = useCallback(async (signal?: AbortSignal): Promise<MaintenanceStatus> => {
    const response = await request('/api/dashboard/maintenance', { cache: 'no-store', signal });
    const body = await readDashboardJson<MaintenanceStatus & { error?: string }>(response);
    if (!response.ok || !body || !Array.isArray(body.pages)) {
      throw new Error(dashboardErrorMessage(response, body, TEXT.statusUnavailable));
    }
    lastCheckedRef.current = Date.now();
    return body;
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    readStatus(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setMessage(err instanceof Error && err.message || TEXT.statusUnavailable);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(null);
      });
    return () => controller.abort();
  }, [readStatus]);

  // A check reads; a refresh acts. Only a refresh is announced, and from the server's answer.
  const check = useCallback(async (route?: RefreshPage) => {
    setBusy(route ?? 'check');
    setMessage('');
    let refreshMessage = '';
    try {
      if (route) {
        const response = await request('/api/dashboard/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refresh', route }),
        });
        const result = await readDashboardJson<{ warning?: string; error?: string }>(response);
        if (!response.ok) {
          const reason = dashboardErrorMessage(response, result, TEXT.refreshFailed(PAGE_NAMES[route]));
          notify({ tone: 'error', title: TEXT.noticeNotRefreshed(PAGE_NAMES[route]), detail: reason });
          throw new Error(reason);
        }
        refreshMessage = result?.warning ?? TEXT.refreshed(PAGE_NAMES[route]);
        notify({ tone: result?.warning ? 'info' : 'success', title: TEXT.noticeRefreshed(PAGE_NAMES[route]), detail: result?.warning });
      }
      setData(await readStatus());
      setMessage(refreshMessage || TEXT.versionsChecked);
    } catch (error) {
      setMessage([refreshMessage, error instanceof Error ? error.message : TEXT.checkFailed].filter(Boolean).join(' '));
    } finally {
      setBusy(null);
    }
  }, [readStatus, request, notify]);

  // Auto-recheck when the Maintenance tab regains visibility after a staleness window.
  useEffect(() => {
    const becameActive = active && !wasActiveRef.current;
    wasActiveRef.current = active;
    if (becameActive && !busy && Date.now() - lastCheckedRef.current > STALE_MS) {
      void check();
    }
  }, [active, busy, check]);

  const outdated = data?.pages.filter(page => page.served && data.published && page.served !== data.published) ?? [];

  async function refreshAllOutdated() {
    if (!outdated.length || busy) return;
    setBusy('batch');
    setMessage('');
    let refreshedCount = 0;
    const failures: string[] = [];
    try {
      for (const page of outdated) {
        try {
          const response = await request('/api/dashboard/maintenance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'refresh', route: page.route }),
          });
          const result = await readDashboardJson<{ warning?: string; error?: string }>(response);
          if (!response.ok) {
            failures.push(`${PAGE_NAMES[page.route]}: ${dashboardErrorMessage(response, result, 'refresh failed')}`);
          } else {
            refreshedCount += 1;
          }
        } catch (err) {
          failures.push(`${PAGE_NAMES[page.route]}: ${err instanceof Error ? err.message : 'refresh failed'}`);
        }
      }
      if (refreshedCount) notify({ tone: 'success', title: TEXT.batchNotice(refreshedCount) });
      if (failures.length) notify({ tone: 'error', title: TEXT.batchFailedNotice(failures.length), detail: failures.join('; ') });
      setData(await readStatus());
      const parts = [];
      if (refreshedCount) parts.push(TEXT.batchDone(refreshedCount));
      if (failures.length) parts.push(TEXT.batchFailed(failures.join('; ')));
      setMessage(parts.join(' ') || TEXT.batchNone);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : TEXT.checkFailed);
    } finally {
      setBusy(null);
    }
  }

  const comparable = !!data?.published;
  return (
    <section className={styles.root} aria-label="Page maintenance">
      <StoryMapRefresh active={active} sample={sample} onStoryRefreshed={() => void check()} />
      <div className={'panel ' + styles.card}>
        <div className={styles.head}>
          <div>
            <h2 className="section-title">{TEXT.heading}</h2>
            <p className="sub">{TEXT.intro}</p>
          </div>
          <div className={styles.actions}>
            <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void check()}>
              {busy === 'check' ? TEXT.checking : TEXT.check}
            </button>
            <button type="button" className="primary btn-sm" disabled={!!busy || !outdated.length} onClick={() => void refreshAllOutdated()}>
              {busy === 'batch' ? TEXT.refreshingAll : TEXT.refreshAll(outdated.length)}
            </button>
          </div>
        </div>
        {data ? <div className={styles.summary} data-tone={!comparable ? 'muted' : outdated.length ? 'waiting' : 'live'}>
          <span className={styles.dot} aria-hidden="true" />
          <strong>{!comparable ? TEXT.noComparison : outdated.length ? TEXT.someOutdated(outdated.length, data.pages.length) : TEXT.allCurrent(data.pages.length)}</strong>
          <span className="sub">
            {TEXT.published} <code title={data.published ?? undefined}>{data.published?.slice(0, 12) ?? TEXT.unavailable}</code>
            {' · '}{TEXT.checked} <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleTimeString()}</time>
          </span>
        </div> : busy ? <>
          <p role="status" className="visually-hidden">{TEXT.checkingPages}</p>
          <div className={styles.rows}>{[0, 1, 2, 3].map(row => <Skeleton key={row} height={52} />)}</div>
        </> : null}
        {data && (
          <ul className={styles.rows}>
            {data.pages.map(({ route, href, served, lastRefresh }) => {
              const status: { label: string; tone: PillTone } = !served
                ? { label: TEXT.noVersion, tone: 'muted' }
                : !data.published
                  ? { label: TEXT.noComparison, tone: 'muted' }
                  : served === data.published
                    ? { label: TEXT.current, tone: 'live' }
                    : { label: TEXT.different, tone: 'waiting' };
              return (
                <li key={route} className={styles.row} data-tone={status.tone}>
                  <span className={styles.dot} aria-hidden="true" />
                  <a className={styles.name} href={href} target="_blank" rel="noopener noreferrer">
                    {PAGE_NAMES[route]} <span aria-hidden="true">↗</span>
                  </a>
                  <div className={styles.version}>
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    {served && <code className="sub" title={served}>{served.slice(0, 12)}</code>}
                  </div>
                  <div className={styles.last}>
                    <small className="sub">{TEXT.lastRefresh}</small>
                    {lastRefresh ? (
                      <time dateTime={lastRefresh}>{new Date(lastRefresh).toLocaleString()}</time>
                    ) : <span>{data.historyAvailable ? TEXT.none : TEXT.historyUnavailable}</span>}
                  </div>
                  <IconAction edge label={TEXT.refresh + ' ' + PAGE_NAMES[route]} tip={busy === route ? TEXT.refreshing : TEXT.refresh}
                    icon={ADMIN_ICON.refresh} disabled={!!busy} onClick={() => void check(route)} />
                </li>
              );
            })}
          </ul>
        )}
        {message && <p role="status" className={styles.message}>{message}</p>}
      </div>
    </section>
  );
}
