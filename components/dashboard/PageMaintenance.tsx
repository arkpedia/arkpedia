import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import {
  normalizeRefreshPath,
  PAGE_NAMES,
  REFRESH_PAGE_GROUPS,
  type BatchRefreshSummary,
  type MaintenanceStatus,
  type RefreshPage,
} from '@/lib/dashboard/refreshPages';
import { dashboardErrorMessage, publicSiteOrigin, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import StoryMapRefresh from './StoryMapRefresh';
import { ADMIN_ICON, IconAction, ShortHash, Skeleton, StatusPill, type PillTone } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import styles from './PageMaintenance.module.css';

const STALE_MS = 30_000;

const EXAMPLE_PATHS = [
  '/operators/Texas%20the%20Omertosa',
  '/events/lone-trail',
  '/polls/tier-list',
  '/music',
] as const;

const TEXT = {
  heading: 'Public pages',
  intro: 'Check live versions, refresh any public route on demand, or sweep all release routes.',
  check: 'Check versions',
  checking: 'Checking…',
  refreshAll: (count: number) => `Refresh outdated (${count})`,
  refreshingAll: 'Refreshing outdated…',
  refreshReleaseRoutes: 'Refresh all release routes',
  refreshingReleaseRoutes: 'Sweeping release routes…',
  customHeading: 'Refresh any page',
  customPlaceholder: '/operators/Texas%20the%20Omertosa or /events/lone-trail',
  customAction: 'Refresh page',
  customInvalid: 'Enter a valid root-relative public route (for example /operators/Surtr or /polls/tier-list).',
  openLive: 'Open live page',
  published: 'Published version',
  unavailable: 'unavailable',
  checked: 'Checked',
  checkingPages: 'Checking the public pages…',
  allCurrent: (count: number) => `All ${count} checked pages serve the published version.`,
  someOutdated: (outdated: number, count: number) => `${outdated} of ${count} checked pages ${outdated === 1 ? 'serves' : 'serve'} a different version.`,
  current: 'Current',
  different: 'Different version',
  noVersion: 'Version unavailable',
  noComparison: 'Comparison unavailable',
  onDemand: 'On demand',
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
  const [busy, setBusy] = useState<string | null>('check');
  const [message, setMessage] = useState('');
  const [customPath, setCustomPath] = useState('');
  const [customResult, setCustomResult] = useState<{ route: string; href: string; ok: boolean; detail: string } | null>(null);
  const [sweepResult, setSweepResult] = useState<BatchRefreshSummary | null>(null);
  const lastCheckedRef = useRef(0);
  const wasActiveRef = useRef(active);
  const origin = publicSiteOrigin(sample);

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

  const checkedPages = data?.pages.filter(page => page.versionChecked !== false && (page.served !== null || page.versionChecked)) ?? [];
  const outdated = checkedPages.filter(page => page.served && data?.published && page.served !== data.published);

  async function refreshCustomPath(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const normalized = normalizeRefreshPath(customPath);
    if (!normalized) {
      setCustomResult({ route: customPath.trim(), href: origin, ok: false, detail: TEXT.customInvalid });
      return;
    }
    setBusy('custom');
    setCustomResult(null);
    setMessage('');
    const href = new URL(normalized, origin).href;
    try {
      const response = await request('/api/dashboard/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh', route: normalized }),
      });
      const result = await readDashboardJson<{ refreshed?: string; warning?: string; error?: string }>(response);
      if (!response.ok) {
        const reason = dashboardErrorMessage(response, result, TEXT.refreshFailed(normalized));
        setCustomResult({ route: normalized, href, ok: false, detail: reason });
        notify({ tone: 'error', title: TEXT.noticeNotRefreshed(normalized), detail: reason });
        return;
      }
      const detail = result?.warning ?? TEXT.refreshed(normalized);
      setCustomResult({ route: normalized, href, ok: true, detail });
      setCustomPath(normalized);
      notify({ tone: result?.warning ? 'info' : 'success', title: TEXT.noticeRefreshed(normalized), detail: result?.warning });
      setData(await readStatus());
    } catch (error) {
      const reason = error instanceof Error ? error.message : TEXT.refreshFailed(normalized);
      setCustomResult({ route: normalized, href, ok: false, detail: reason });
      notify({ tone: 'error', title: TEXT.noticeNotRefreshed(normalized), detail: reason });
    } finally {
      setBusy(null);
    }
  }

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

  async function refreshReleaseRoutes() {
    if (busy) return;
    setBusy('sweep');
    setMessage('');
    setSweepResult(null);
    try {
      const response = await request('/api/dashboard/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh-release-routes' }),
      });
      const result = await readDashboardJson<BatchRefreshSummary & { error?: string }>(response);
      if (!response.ok || !result || !Array.isArray(result.succeeded)) {
        const reason = dashboardErrorMessage(response, result, 'Release route sweep failed.');
        notify({ tone: 'error', title: 'Release routes not refreshed', detail: reason });
        setMessage(reason);
        return;
      }
      setSweepResult(result);
      if (result.succeeded.length) {
        notify({ tone: result.failed.length ? 'info' : 'success', title: `Refreshed ${result.succeeded.length} release routes` });
      }
      if (result.failed.length) {
        notify({ tone: 'error', title: `${result.failed.length} release routes failed`, detail: result.failed.map(item => item.route).join(', ') });
      }
      setData(await readStatus());
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Release route sweep failed.';
      setMessage(reason);
      notify({ tone: 'error', title: 'Release routes not refreshed', detail: reason });
    } finally {
      setBusy(null);
    }
  }

  const pageByRoute = new Map(data?.pages.map(page => [page.route, page]) ?? []);
  const comparable = !!data?.published;

  return (
    <section className={styles.root} aria-label="Page maintenance">
      <StoryMapRefresh active={active} sample={sample} onStoryRefreshed={() => void check()} />

      <div className={'panel ' + styles.card}>
        <div className={styles.head}>
          <div>
            <h2 className="section-title">{TEXT.customHeading}</h2>
            <p className="sub">Revalidate and evict edge cache for any public route, including dynamic operator, event, or poll pages.</p>
          </div>
        </div>
        <form className={styles.customForm} onSubmit={refreshCustomPath}>
          <input
            type="text"
            className={styles.customInput}
            placeholder={TEXT.customPlaceholder}
            aria-label="Public page path to refresh"
            value={customPath}
            disabled={!!busy}
            onChange={e => setCustomPath(e.target.value)}
          />
          <button type="submit" className="primary btn-sm" disabled={!!busy || !customPath.trim()}>
            {busy === 'custom' ? TEXT.refreshing : TEXT.customAction}
          </button>
        </form>
        <div className={styles.chips}>
          <span className="hint">Examples:</span>
          {EXAMPLE_PATHS.map(example => (
            <button key={example} type="button" className={`ghost btn-sm ${styles.chip}`} disabled={!!busy} onClick={() => setCustomPath(example)}>
              {example}
            </button>
          ))}
        </div>
        {customResult && (
          <div className={styles.resultBanner} role="status" data-tone={customResult.ok ? 'live' : 'failed'}>
            <span className={styles.dot} aria-hidden="true" />
            <span>{customResult.detail}</span>
            {customResult.ok && (
              <a className={`ghost btn-sm ${styles.resultLink}`} href={customResult.href} target="_blank" rel="noopener noreferrer">
                {TEXT.openLive} <ExternalLinkIcon />
              </a>
            )}
          </div>
        )}
      </div>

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
            <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void refreshReleaseRoutes()}>
              {busy === 'sweep' ? TEXT.refreshingReleaseRoutes : TEXT.refreshReleaseRoutes}
            </button>
            <button type="button" className="primary btn-sm" disabled={!!busy || !outdated.length} onClick={() => void refreshAllOutdated()}>
              {busy === 'batch' ? TEXT.refreshingAll : TEXT.refreshAll(outdated.length)}
            </button>
          </div>
        </div>

        {sweepResult && (
          <div className={styles.sweepBox} role="status">
            <strong>
              Release sweep: {sweepResult.succeeded.length} refreshed{sweepResult.failed.length ? `, ${sweepResult.failed.length} failed` : ''}.
            </strong>
            <div className={styles.sweepList}>
              {sweepResult.succeeded.map(route => (
                <a key={route} className={`ghost btn-sm ${styles.sweepItem}`} href={new URL(route, origin).href} target="_blank" rel="noopener noreferrer">
                  <StatusPill tone="live">OK</StatusPill>
                  <code>{route}</code>
                  <ExternalLinkIcon />
                </a>
              ))}
              {sweepResult.failed.map(item => (
                <span key={item.route} className={styles.sweepItem} title={item.error}>
                  <StatusPill tone="danger">Failed</StatusPill>
                  <code>{item.route}</code>
                </span>
              ))}
            </div>
          </div>
        )}

        {data ? <div className={styles.summary} data-tone={!comparable ? 'muted' : outdated.length ? 'waiting' : 'live'}>
          <span className={styles.dot} aria-hidden="true" />
          <strong>{!comparable ? TEXT.noComparison : outdated.length ? TEXT.someOutdated(outdated.length, checkedPages.length) : TEXT.allCurrent(checkedPages.length)}</strong>
          <span className="sub">
            {TEXT.published}{' '}
            {data.published ? <ShortHash hash={data.published} /> : <code>{TEXT.unavailable}</code>}
            {' · '}{TEXT.checked} <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleTimeString()}</time>
          </span>
        </div> : busy ? <>
          <p role="status" className="visually-hidden">{TEXT.checkingPages}</p>
          <div className={styles.rows}>{[0, 1, 2, 3].map(row => <Skeleton key={row} height={52} />)}</div>
        </> : null}

        {data && (
          <div className={styles.groups}>
            {REFRESH_PAGE_GROUPS.map(group => {
              const groupPages = group.routes.map(route => pageByRoute.get(route)).filter((p): p is MaintenanceStatus['pages'][number] => !!p);
              if (!groupPages.length) return null;
              return (
                <div key={group.id} className={styles.group}>
                  <p className="label-tag">{group.label}</p>
                  <ul className={styles.rows}>
                    {groupPages.map(({ route, href, served, lastRefresh, versionChecked }) => {
                      const isChecked = versionChecked !== false;
                      const status: { label: string; tone: PillTone } = !isChecked
                        ? { label: TEXT.onDemand, tone: 'muted' }
                        : !served
                          ? { label: TEXT.noVersion, tone: 'muted' }
                          : !data.published
                            ? { label: TEXT.noComparison, tone: 'muted' }
                            : served === data.published
                              ? { label: TEXT.current, tone: 'live' }
                              : { label: TEXT.different, tone: 'waiting' };
                      return (
                        <li key={route} className={styles.row} data-tone={status.tone}>
                          <span className={styles.dot} aria-hidden="true" />
                          <div className={styles.routeCell}>
                            <a className={styles.name} href={href} target="_blank" rel="noopener noreferrer">
                              {PAGE_NAMES[route]} <ExternalLinkIcon />
                            </a>
                            <code className={styles.routeCode}>{route}</code>
                          </div>
                          <div className={styles.version}>
                            <StatusPill tone={status.tone}>{status.label}</StatusPill>
                            {served && <ShortHash hash={served} />}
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
                </div>
              );
            })}
          </div>
        )}
        {message && <p role="status" className={styles.message}>{message}</p>}
      </div>
    </section>
  );
}
