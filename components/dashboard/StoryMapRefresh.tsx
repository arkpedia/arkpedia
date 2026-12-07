import { useCallback, useEffect, useRef, useState } from 'react';
import {
  STORY_MAP_REFRESH_PATH, STORY_MAP_TEXT as TEXT, storyMapPhaseMoving,
  type StoryMapPhase, type StoryMapRefreshStatus,
} from '@/lib/dashboard/storyMapRefresh';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './CampaignEditor.module.css';

const POLL_MS = 15_000;
/** After a start, how long the tab waits for GitHub to list the new run before saying so. */
const START_GRACE_MS = 120_000;

const TONE: Record<StoryMapPhase, 'live' | 'waiting' | 'ended' | undefined> = {
  unconfigured: 'ended',
  idle: undefined,
  queued: 'waiting',
  importing: 'waiting',
  'import-failed': 'ended',
  unchanged: 'live',
  'waiting-compile': 'waiting',
  compiling: 'waiting',
  'compile-failed': 'ended',
  published: 'waiting',
  live: 'live',
};

/** The Maintenance tab's story map refresh: import & compile buttons, and where the last refresh stands. */
export default function StoryMapRefresh({ active = true, onStoryRefreshed }: { active?: boolean; onStoryRefreshed?: () => void }) {
  const request = useDashboardRequest();
  const [status, setStatus] = useState<StoryMapRefreshStatus>();
  const [busy, setBusy] = useState<'check' | 'start' | 'compile' | 'story' | null>('check');
  const [message, setMessage] = useState('');
  // When this tab started a run GitHub does not list yet: until then the latest run is the previous one.
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [compileStartedAt, setCompileStartedAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const read = useCallback(async (signal?: AbortSignal) => {
    const response = await request(STORY_MAP_REFRESH_PATH, { cache: 'no-store', signal });
    const body = await readDashboardJson<StoryMapRefreshStatus & { error?: string }>(response);
    if (!response.ok || !body || typeof body.phase !== 'string') {
      throw new Error(dashboardErrorMessage(response, body, 'The story map status is unavailable. Check again in a minute.'));
    }
    return body;
  }, [request]);

  const check = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await read(signal);
      if (signal?.aborted) return;
      setStatus(next);
      // The run this tab started is listed once one was created after the click (give or take the clocks).
      setStartedAt(since => since !== null && ((next.run && Date.parse(next.run.createdAt) >= since - 30_000) || Date.now() - since > START_GRACE_MS) ? null : since);
      setCompileStartedAt(since => since !== null && ((next.compileRun && Date.parse(next.compileRun.createdAt) >= since - 30_000) || Date.now() - since > START_GRACE_MS) ? null : since);
      setMessage('');
    } catch (error) {
      if (!signal?.aborted) setMessage(error instanceof Error ? error.message : 'The story map status is unavailable.');
    } finally {
      if (!signal?.aborted) setBusy(current => (current === 'check' ? null : current));
    }
  }, [read]);

  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => controller.abort();
  }, [check]);

  const waitingForRun = startedAt !== null;
  const waitingForCompile = compileStartedAt !== null;
  const phase: StoryMapPhase | undefined = waitingForRun ? 'queued' : waitingForCompile ? 'compiling' : status?.phase;
  const moving = !!phase && (waitingForRun || waitingForCompile || storyMapPhaseMoving(phase));

  useEffect(() => {
    if (!active || !moving) return;
    timer.current = setTimeout(() => { void check(); }, POLL_MS);
    return () => clearTimeout(timer.current);
  }, [active, moving, status, check]);

  async function start() {
    setBusy('start');
    setMessage('');
    try {
      const response = await request(STORY_MAP_REFRESH_PATH, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }),
      });
      const body = await readDashboardJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(dashboardErrorMessage(response, body, 'Could not start the refresh. Check again in a minute.'));
      setStartedAt(Date.now());
      await check();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start the refresh.');
    } finally {
      setBusy(null);
    }
  }

  async function compile() {
    setBusy('compile');
    setMessage('');
    try {
      const response = await request(STORY_MAP_REFRESH_PATH, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'compile' }),
      });
      const body = await readDashboardJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(dashboardErrorMessage(response, body, 'Could not start the release compile. Check again in a minute.'));
      setCompileStartedAt(Date.now());
      await check();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start the release compile.');
    } finally {
      setBusy(null);
    }
  }

  async function refreshStory() {
    setBusy('story');
    setMessage('');
    try {
      const response = await request('/api/dashboard/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'refresh', route: '/story' }),
      });
      const body = await readDashboardJson<{ warning?: string; error?: string }>(response);
      if (!response.ok) throw new Error(dashboardErrorMessage(response, body, 'Could not refresh the Story page.'));
      onStoryRefreshed?.();
      await check();
      if (body?.warning) setMessage(body.warning);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not refresh the Story page.');
    } finally {
      setBusy(null);
    }
  }

  const configured = status?.configured !== false;
  const compileConfigured = status?.compileConfigured !== false;
  const blocked = !!status?.busy || moving;
  const importRunning = waitingForRun || !!status?.busy || (!!status?.run && status.run.status !== 'completed');
  const compileRunning = waitingForCompile || (!!status?.compileRun && status.compileRun.status !== 'completed');
  const compileBlocked = importRunning || compileRunning;
  const run = waitingForRun ? null : status?.run;
  const compileRun = waitingForCompile ? null : status?.compileRun;
  return (
    <div className={'panel ' + styles.dashboardSection} aria-label="Story map refresh">
      <div className={styles.maintenanceBar}>
        <h2 className="section-title">{TEXT.heading}</h2>
        <div className={styles.pollActions}>
          <button type="button" className="primary btn-sm" disabled={!!busy || !status || !configured || blocked} onClick={() => void start()}>
            {busy === 'start' ? TEXT.starting : TEXT.button}
          </button>
          <button type="button" className="btn btn-sm" disabled={!!busy || !status || !configured || !compileConfigured || compileBlocked} onClick={() => void compile()}>
            {busy === 'compile' ? TEXT.compilingStart : TEXT.compileButton}
          </button>
        </div>
      </div>
      <p className="sub">{TEXT.intro}</p>
      {!configured && <p className="sub">{TEXT.unconfigured}</p>}
      {configured && status && !compileConfigured && <p className="sub">{TEXT.compileUnconfigured}</p>}
      {configured && status?.busy && !moving && <p className="sub">{TEXT.busy} <a href={status.busy.url} target="_blank" rel="noopener noreferrer">{status.busy.title} <span aria-hidden="true">↗</span></a></p>}
      {phase && configured && (
        <p role="status">
          <span className={styles.statusBadge} data-tone={TONE[phase]}>{TEXT.phase[phase]}</span>
          {TEXT.detail[phase] && <> <span className="sub">{TEXT.detail[phase]}</span></>}
          {run && (
            <>
              <br />
              <small className="sub">
                Started <time dateTime={run.createdAt}>{new Date(run.createdAt).toLocaleString()}</time>
                {' · '}
                <a href={run.url} target="_blank" rel="noopener noreferrer">{TEXT.runLink} <span aria-hidden="true">↗</span></a>
              </small>
            </>
          )}
          {compileRun && (
            <>
              <br />
              <small className="sub">
                Compile started <time dateTime={compileRun.createdAt}>{new Date(compileRun.createdAt).toLocaleString()}</time>
                {' · '}
                <a href={compileRun.url} target="_blank" rel="noopener noreferrer">{TEXT.compileRunLink} <span aria-hidden="true">↗</span></a>
              </small>
            </>
          )}
        </p>
      )}
      {/* Kept once the release is live too, so the panel does not shrink under the page list. */}
      {(phase === 'published' || phase === 'live') && (
        <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void refreshStory()}>
          {busy === 'story' ? TEXT.refreshingStory : TEXT.refreshStory}
        </button>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
