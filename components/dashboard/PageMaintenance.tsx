import { useCallback, useEffect, useRef, useState } from 'react';
import { PAGE_NAMES, type MaintenanceStatus, type RefreshPage } from '@/lib/dashboard/refreshPages';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import StoryMapRefresh from './StoryMapRefresh';
import styles from './CampaignEditor.module.css';

const STALE_MS = 30_000;

export default function PageMaintenance({ active = true }: { active?: boolean }) {
  const request = useDashboardRequest();
  const [data, setData] = useState<MaintenanceStatus>();
  const [busy, setBusy] = useState<RefreshPage | 'check' | 'batch' | null>('check');
  const [message, setMessage] = useState('');
  const lastCheckedRef = useRef(0);
  const wasActiveRef = useRef(active);

  const readStatus = useCallback(async (signal?: AbortSignal): Promise<MaintenanceStatus> => {
    const response = await request('/api/dashboard/maintenance', { cache: 'no-store', signal });
    const body = await readDashboardJson<MaintenanceStatus & { error?: string }>(response);
    if (!response.ok || !body || !Array.isArray(body.pages)) {
      throw new Error(dashboardErrorMessage(response, body, 'Page status is unavailable. Try checking again.'));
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
          setMessage(err instanceof Error && err.message || 'Page status is unavailable. Try checking again.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(null);
      });
    return () => controller.abort();
  }, [readStatus]);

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
          throw new Error(
            dashboardErrorMessage(
              response,
              result,
              'Could not refresh ' + PAGE_NAMES[route] + '. Check its status and try again.',
            ),
          );
        }
        refreshMessage = result?.warning ?? PAGE_NAMES[route] + ' refreshed.';
      }
      setData(await readStatus());
      setMessage(refreshMessage || 'Page versions checked.');
    } catch (error) {
      setMessage([refreshMessage, error instanceof Error ? error.message : 'Could not check page status.'].filter(Boolean).join(' '));
    } finally {
      setBusy(null);
    }
  }, [readStatus, request]);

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
      setData(await readStatus());
      const parts = [];
      if (refreshedCount) parts.push(`Refreshed ${refreshedCount} ${refreshedCount === 1 ? 'outdated page' : 'outdated pages'}.`);
      if (failures.length) parts.push(`Failed: ${failures.join('; ')}.`);
      setMessage(parts.join(' ') || 'No pages refreshed.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not check page status.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={styles.workspace + ' ' + styles.maintenanceStack} aria-label="Page maintenance">
      <StoryMapRefresh active={active} onStoryRefreshed={() => void check()} />
      <div className={'panel ' + styles.dashboardSection}>
        <div className={styles.maintenanceBar}>
          <h2 className="section-title">Public pages</h2>
          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void check()}>
            {busy === 'check' ? 'Checking…' : 'Check versions'}
          </button>
          <button
            type="button"
            className="primary btn-sm"
            disabled={!!busy || !outdated.length}
            onClick={() => void refreshAllOutdated()}
          >
            {busy === 'batch' ? 'Refreshing outdated…' : `Refresh all outdated (${outdated.length})`}
          </button>
        </div>
        <p className="sub">Check if public pages are serving the latest version and trigger a cache refresh if any page looks stale.</p>
        <p className="sub">
          {data ? (
            <>
              Published version <code title={data.published ?? undefined}>{data.published?.slice(0, 12) ?? 'unavailable'}</code>
              {' · Checked '}
              <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleTimeString()}</time>
            </>
          ) : busy ? (
            'Checking the public pages…'
          ) : null}
        </p>
        {data && (
          <ul className={styles.pageList}>
            {data.pages.map(({ route, href, served, lastRefresh }) => {
              const status = !served
                ? { label: 'Version unavailable', tone: 'ended' as const }
                : !data.published
                  ? { label: 'Comparison unavailable', tone: 'ended' as const }
                  : served === data.published
                    ? { label: 'Current', tone: 'live' as const }
                    : { label: 'Different version', tone: 'waiting' as const };
              return (
                <li key={route} className={styles.pageRow}>
                  <div className="reading-copy">
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {PAGE_NAMES[route]} <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                  <div>
                    <span className={styles.statusBadge} data-tone={status.tone}>
                      {status.label}
                    </span>
                    {served && (
                      <small className="sub">
                        {' '}
                        <code title={served}>{served.slice(0, 12)}</code>
                      </small>
                    )}
                  </div>
                  <div>
                    <small className="sub">Last admin refresh</small>
                    <br />
                    {lastRefresh ? (
                      <time dateTime={lastRefresh}>{new Date(lastRefresh).toLocaleString()}</time>
                    ) : data.historyAvailable ? (
                      'None recorded'
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                  <button
                    className="btn btn-sm"
                    type="button"
                    aria-label={'Refresh ' + PAGE_NAMES[route]}
                    disabled={!!busy}
                    onClick={() => void check(route)}
                  >
                    {busy === route ? 'Refreshing…' : 'Refresh'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
