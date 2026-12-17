import { useCallback, useEffect, useRef, useState } from 'react';
import {
  STORY_MAP_REFRESH_PATH, STORY_MAP_TEXT as TEXT, storyMapPhaseMoving,
  type StoryMapPhase, type StoryMapRefreshStatus,
} from '@/lib/dashboard/storyMapRefresh';
import { dashboardErrorMessage, publicSiteOrigin, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import { Skeleton, StatusPill, StepTrack, type PillTone, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import styles from './PageMaintenance.module.css';

const POLL_MS = 15_000;
/** After a start, how long the tab waits for GitHub to list the new run before saying so. */
const START_GRACE_MS = 120_000;

// Teal is running or done, amber is held, red stopped.
const TONE: Record<StoryMapPhase, PillTone> = {
  unconfigured: 'muted',
  idle: 'muted',
  queued: 'waiting',
  importing: 'live',
  'import-failed': 'danger',
  unchanged: 'live',
  'waiting-compile': 'waiting',
  compiling: 'live',
  'compile-failed': 'danger',
  published: 'waiting',
  live: 'live',
};

type StepState = TrackStep['state'];
/** Where each of the three steps stands in a phase: the import, the compile, the Story page. */
const STEPS: Record<StoryMapPhase, readonly [StepState, StepState, StepState]> = {
  unconfigured: ['todo', 'todo', 'todo'],
  idle: ['todo', 'todo', 'todo'],
  queued: ['waiting', 'todo', 'todo'],
  importing: ['current', 'todo', 'todo'],
  'import-failed': ['failed', 'todo', 'todo'],
  unchanged: ['done', 'todo', 'todo'],
  'waiting-compile': ['done', 'waiting', 'todo'],
  compiling: ['done', 'current', 'todo'],
  'compile-failed': ['done', 'failed', 'todo'],
  published: ['done', 'done', 'waiting'],
  live: ['done', 'done', 'done'],
};

const started = (at: string) => <time dateTime={at}>{new Date(at).toLocaleString()}</time>;

/** The Maintenance tab's story map refresh: import & compile buttons, and where the last refresh stands. */
export default function StoryMapRefresh({ active = true, sample = false, onStoryRefreshed }: { active?: boolean; sample?: boolean; onStoryRefreshed?: () => void }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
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

  // The refresh ends on GitHub's clock, not on a click: say so when this tab watched it
  // move and then saw it stop. The first read says nothing, however it stands.
  const seen = useRef<StoryMapPhase | undefined>(undefined);
  useEffect(() => {
    const before = seen.current;
    seen.current = phase;
    if (!before || !phase || before === phase || !storyMapPhaseMoving(before)) return;
    if (phase === 'live') notify({ tone: 'success', title: TEXT.notice.live, link: { href: publicSiteOrigin(sample) + '/story', label: TEXT.notice.open } });
    else if (phase === 'unchanged') notify({ tone: 'info', title: TEXT.notice.unchanged, detail: TEXT.detail.unchanged });
    else if (phase === 'import-failed' || phase === 'compile-failed') notify({ tone: 'error', title: TEXT.phase[phase], detail: TEXT.detail[phase] });
  }, [phase, notify, sample]);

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
      notify({ tone: 'info', title: TEXT.notice.started, detail: TEXT.notice.startedDetail });
      await check();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not start the refresh.';
      setMessage(reason);
      notify({ tone: 'error', title: TEXT.notice.notStarted, detail: reason });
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
      notify({ tone: 'info', title: TEXT.notice.compileStarted, detail: TEXT.detail.compiling });
      await check();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not start the release compile.';
      setMessage(reason);
      notify({ tone: 'error', title: TEXT.notice.compileNotStarted, detail: reason });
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
  const states = STEPS[phase ?? 'idle'];
  const steps: TrackStep[] = [
    { label: TEXT.steps.import, state: states[0], note: run && states[0] !== 'todo' ? started(run.createdAt) : undefined },
    { label: TEXT.steps.compile, state: states[1], note: compileRun && states[1] !== 'todo' ? started(compileRun.createdAt) : TEXT.steps.compileNote },
    { label: TEXT.steps.story, state: states[2], note: TEXT.steps.storyNote },
  ];
  return (
    <section className={'panel ' + styles.card} aria-label="Story map refresh">
      <div className={styles.head}>
        <div>
          <h2 className="section-title">{TEXT.heading}</h2>
          <p className="sub">{TEXT.intro}</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className="primary btn-sm" disabled={!!busy || !status || !configured || blocked} onClick={() => void start()}>
            {busy === 'start' ? TEXT.starting : TEXT.button}
          </button>
          <button type="button" className="btn btn-sm" disabled={!!busy || !status || !configured || !compileConfigured || compileBlocked} onClick={() => void compile()}>
            {busy === 'compile' ? TEXT.compilingStart : TEXT.compileButton}
          </button>
          {/* Always here, so the row does not change under the pointer: live once there is a release to show. */}
          <button type="button" className="btn btn-sm" disabled={!!busy || (phase !== 'published' && phase !== 'live')} onClick={() => void refreshStory()}>
            {busy === 'story' ? TEXT.refreshingStory : TEXT.refreshStory}
          </button>
        </div>
      </div>
      {!configured && <p className="sub">{TEXT.unconfigured}</p>}
      {configured && status && !compileConfigured && <p className="sub">{TEXT.compileUnconfigured}</p>}
      {configured && status?.busy && !moving && <p className="sub">{TEXT.busy} <a href={status.busy.url} target="_blank" rel="noopener noreferrer">{status.busy.title} <span aria-hidden="true">↗</span></a></p>}
      {!status && busy === 'check' && <Skeleton height={86} />}
      {phase && configured && <>
        <StepTrack label={TEXT.track} steps={steps} subject={phase ? 'story-map' : 'reading'} />
        <p role="status" className={styles.message}>
          <StatusPill tone={TONE[phase]}>{TEXT.phase[phase]}</StatusPill>
          {TEXT.detail[phase] && <> <span className="sub">{TEXT.detail[phase]}</span></>}
          {run && <> <a href={run.url} target="_blank" rel="noopener noreferrer">{TEXT.runLink} <span aria-hidden="true">↗</span></a></>}
          {compileRun && <> <a href={compileRun.url} target="_blank" rel="noopener noreferrer">{TEXT.compileRunLink} <span aria-hidden="true">↗</span></a></>}
        </p>
      </>}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}
