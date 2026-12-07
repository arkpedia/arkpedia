import { useCallback, useEffect, useId, useMemo, useRef, useState, type AnimationEvent, type FormEvent } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import SiteUpdateContent from '@/components/site-updates/SiteUpdateContent';
import { LIVE_ORIGIN, PREVIEW_ORIGIN, reviewPaths, type ReleaseCommand, type ReleaseEntry, type ReleaseQueueData } from '@/lib/release-queue/types';
import { UPDATE_BODY_LENGTH, UPDATE_TITLE_LENGTH, type UpdateContent } from '@/lib/site-updates/types';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import { Skeleton } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import styles from './ReleaseQueue.module.css';

export interface ReleaseQueueClient {
  load(signal?: AbortSignal): Promise<ReleaseQueueData>;
  send(command: ReleaseCommand): Promise<ReleaseQueueData>;
}

async function readReleaseQueue(response: Response): Promise<ReleaseQueueData> {
  const data = await readDashboardJson<ReleaseQueueData>(response);
  if (!response.ok || !data) throw Error(dashboardErrorMessage(response, data, 'The release queue is unavailable.'));
  return data;
}

function createAdminClient(request: typeof fetch): ReleaseQueueClient {
  return {
    load: async signal => readReleaseQueue(await request('/api/dashboard/releases', { cache: 'no-store', signal })),
    send: async command => readReleaseQueue(await request('/api/dashboard/releases', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    })),
  };
}

const labels = {
  queued: 'Queued',
  publishing: 'Publishing',
  published: 'Published',
  needs_review: 'Needs review',
  superseded: 'Superseded',
  ready: 'Ready for release',
  checking: 'Checks running',
  staging: 'Staging build',
};
/** The road a change takes to readers. The queue's two cards and its list all describe a
 *  place on it, so it is drawn once, with the step the newest build stands on marked. */
const PIPELINE = ['Merged', 'Checked', 'Staged', 'Queued', 'Live'] as const;
type PipelineKind = 'running' | 'next' | 'stuck' | 'done';
const STEP_NOTE: Record<PipelineKind | 'idle', string> = { done: ', done', running: ', in progress', next: ', next', stuck: ', needs attention', idle: '' };
const TICK = <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
const emptyNote: UpdateContent = { title: '', body: '', major: false, images: [] };
const publicationCheckInterval = 15_000;
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'The release action failed.';

const archived = (entry: ReleaseEntry) => entry.state === 'published' || entry.state === 'superseded';

function sortHistory(rows: ReleaseEntry[]): ReleaseEntry[] {
  return rows.slice().sort((a, b) => (
    b.pullRequest - a.pullRequest
    || (a.state === 'published' ? -1 : b.state === 'published' ? 1 : 0)
    || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  ));
}

function formatTimestamp(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
}

function initialRelease(data: ReleaseQueueData) {
  const published = sortHistory(data.entries.filter(entry => entry.state === 'published'));
  return data.entries.find(entry => entry.state === 'publishing')
    ?? data.entries.find(entry => entry.state === 'queued' && entry.source === data.readySource)
    ?? data.entries.find(entry => !archived(entry))
    ?? (data.liveSource ? published.find(entry => entry.source === data.liveSource) : undefined)
    ?? published[0];
}

export default function ReleaseQueue({ client, demo = false }: { client?: ReleaseQueueClient; demo?: boolean }) {
  const request = useDashboardRequest();
  const confirm = useConfirm();
  const activeClient = useMemo(() => client ?? createAdminClient(request), [client, request]);
  const Workspace = demo ? 'main' : 'section';
  const [data, setData] = useState<ReleaseQueueData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState<UpdateContent | null>(null);
  const [noteEdited, setNoteEdited] = useState(false);
  const [dialog, setDialog] = useState<'queue' | 'note' | 'publish' | null>(null);
  const [pr, setPr] = useState('');
  const [paths, setPaths] = useState('');
  const [queuePrefilled, setQueuePrefilled] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'published' | 'superseded'>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [unconfirmed, setUnconfirmed] = useState<{ source: string; message: string }>();
  // The release the queue last reported live: its card sweeps once and says so until
  // another release is picked. `failure` is the same for a publication that did not land.
  const [landed, setLanded] = useState<{ source: string; sweep: boolean } | null>(null);
  const [failure, setFailure] = useState<{ source: string; message: string } | null>(null);
  const notify = useAdminNotify();
  const previous = useRef<ReleaseQueueData | null>(null);

  const fail = useCallback((source: string, title: string, message: string) => {
    setFailure({ source, message });
    notify({ tone: 'error', title: 'Release not published', detail: `${title} · ${message}` });
  }, [notify]);

  /** Every answer from the queue lands here, so a release going live is announced when the
   *  queue reports it, whichever request brought the news, and never on the click. The
   *  first answer announces nothing: it is the state Admin was opened on. `cause` is the
   *  failed request that prompted this read: its message explains a publication that fell
   *  back. Returns the releases reported as failed, so the caller does not say it twice. */
  const receive = useCallback((next: ReleaseQueueData, cause?: { source: string; message: string }): string[] => {
    const before = previous.current;
    previous.current = next;
    setData(next);
    const failed: string[] = [];
    if (!before) return failed;
    for (const row of next.entries) {
      const was = before.entries.find(entry => entry.source === row.source)?.state;
      if (row.state === 'published' && (was === 'queued' || was === 'publishing')) {
        setFailure(null);
        setLanded({ source: row.source, sweep: true });
        notify({ tone: 'success', title: 'Release is live', detail: `PR #${row.pullRequest} · ${row.title}`, link: { href: LIVE_ORIGIN, label: 'Open live site' } });
      } else if (was === 'publishing' && (row.state === 'queued' || row.state === 'needs_review')) {
        fail(row.source, row.title, cause?.source === row.source ? cause.message : 'Production did not confirm this build.');
        failed.push(row.source);
      }
    }
    return failed;
  }, [notify, fail]);
  const detailsId = useId();
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const focusDetails = useRef(false);
  const noteEditedRef = useRef(false);
  const selectedRef = useRef<string | null>(null);
  noteEditedRef.current = noteEdited;
  selectedRef.current = selected;
  const entry = data?.entries.find(row => row.source === selected);
  const dirty = noteEdited && JSON.stringify(note) !== JSON.stringify(entry?.note ?? null);
  useUnsavedChangesGuard(dirty);
  const active = data?.entries.find(row => row.state === 'publishing');
  const publishingSource = active?.source;
  const publishingRevision = active?.revision;
  const current = !!entry && entry.source === data?.previewSource;
  const ready = !!entry && entry.source === data?.readySource;
  const reviewOrigin = entry?.state === 'superseded' ? null : data?.staged ? entry?.reviewOrigin : current ? PREVIEW_ORIGIN : null;
  const suggested = data?.suggested && !data.entries.some(row => row.source === data.suggested?.source && row.state === 'queued')
    ? data.suggested
    : null;

  function openQueueDialog() {
    if (suggested && ((!pr.trim() && !paths.trim()) || (queuePrefilled !== null && queuePrefilled !== suggested.source))) {
      setPr(String(suggested.pullRequest));
      setPaths(suggested.paths.join('\n'));
      setQueuePrefilled(suggested.source);
    }
    setError('');
    setDialog('queue');
  }

  function updateNote(next: UpdateContent | null) {
    setNote(next);
    setNoteEdited(true);
    setStatusMessage('');
  }

  function status(row: ReleaseEntry) {
    if (row.source === unconfirmed?.source) return 'publishing';
    if (row.state !== 'queued') return row.state;
    if (row.source === data?.readySource) return 'ready';
    if (data?.build?.source === row.source) return data.build.state;
    return row.source === data?.previewSource ? 'queued' : 'needs_review';
  }
  const statusLabel = (row: ReleaseEntry) => row.source === unconfirmed?.source ? 'Checking publication status…' : labels[status(row)];

  async function load() {
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const next = await activeClient.load();
      receive(next);
      const nextSelection = next.entries.find(row => row.source === selected) ?? initialRelease(next);
      setSelected(nextSelection?.source ?? null);
      setNote(nextSelection?.note ?? null);
      setNoteEdited(false);
    } catch (error) { setError(messageOf(error)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    void activeClient.load(controller.signal).then(value => {
      if (controller.signal.aborted) return;
      const first = initialRelease(value);
      receive(value);
      setSelected(first?.source ?? null);
      setNote(first?.note ?? null);
      setNoteEdited(false);
    })
      .catch(error => { if (!controller.signal.aborted) setError(messageOf(error)); });
    return () => controller.abort();
  }, [activeClient, receive]);

  useEffect(() => {
    if ((!publishingSource && !unconfirmed) || busy) return;
    let valid = true;
    let timer = window.setTimeout(poll, publicationCheckInterval);
    async function poll() {
      try {
        const next = publishingSource && publishingRevision !== undefined
          ? await activeClient.send({ action: 'refresh', source: publishingSource, revision: publishingRevision }).catch(() => activeClient.load())
          : await activeClient.load();
        if (!valid) return;
        const failed = receive(next, unconfirmed);
        if (!noteEditedRef.current) {
          const currentRow = next.entries.find(row => row.source === selectedRef.current);
          if (currentRow) setNote(currentRow.note);
        }
        if (unconfirmed) {
          const row = next.entries.find(row => row.source === unconfirmed.source);
          if (row?.state !== 'publishing' && row?.state !== 'published') {
            setError(unconfirmed.message);
            if (!failed.includes(unconfirmed.source)) fail(unconfirmed.source, row?.title ?? 'This release', unconfirmed.message);
          }
          setUnconfirmed(undefined);
        }
        if (next.entries.some(row => row.source === publishingSource && row.revision === publishingRevision && row.state === 'publishing')) {
          timer = window.setTimeout(poll, publicationCheckInterval);
        }
      } catch {
        if (valid) timer = window.setTimeout(poll, publicationCheckInterval);
      }
    }
    return () => { valid = false; window.clearTimeout(timer); };
  }, [publishingSource, publishingRevision, unconfirmed, busy, activeClient, receive, fail]);

  useEffect(() => {
    if (focusDetails.current) {
      detailsHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      detailsHeading.current?.focus();
    }
    focusDetails.current = false;
  }, [selected]);

  async function choose(row: ReleaseEntry) {
    const compact = window.matchMedia('(max-width: 720px)').matches;
    if (selected === row.source) {
      if (compact) {
        detailsHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        detailsHeading.current?.focus();
      }
      return;
    }
    if (dirty && !await confirm({ title: 'Discard the unsaved release note?', body: <p>The update note has edits that were not saved. Discarding them cannot be undone.</p>, confirmLabel: 'Discard note', cancelLabel: 'Keep editing', tone: 'danger' })) return;
    focusDetails.current = compact;
    setLanded(null);
    setSelected(row.source);
    setNote(row.note);
    setNoteEdited(false);
    setError('');
    setStatusMessage('');
  }

  async function send(command: ReleaseCommand) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    if (command.action === 'publish') setFailure(null);
    const title = command.action === 'queue' ? `PR #${command.pullRequest}` : data?.entries.find(row => row.source === command.source)?.title ?? 'This release';
    try {
      const next = await activeClient.send(command);
      receive(next);
      if (command.action === 'queue') {
        const row = next.entries.find(row => row.source === next.previewSource && row.pullRequest === command.pullRequest);
        if (row) { setSelected(row.source); setNote(row.note); setNoteEdited(false); }
        setPr(''); setPaths(''); setQueuePrefilled(null);
        notify({ tone: 'info', title: `Queued PR #${command.pullRequest}`, detail: row ? `${row.title} · review its pages, then publish.` : 'Review its pages, then publish.' });
      } else if (command.action === 'save-note') {
        setNote(next.entries.find(row => row.source === command.source)?.note ?? null);
        setNoteEdited(false);
        setStatusMessage('Update note saved.');
        notify({ tone: 'success', title: 'Update note saved', detail: `${title} · it goes live with the release.` });
      }
      setDialog(null);
    } catch (error) {
      const message = messageOf(error);
      const publication = command.action === 'publish' || command.action === 'refresh';
      // Recover the persisted state without discarding a locally edited note.
      try {
        const next = await activeClient.load();
        const failed = receive(next, publication ? { source: command.source, message } : undefined);
        if (!publication || !next.entries.some(row => row.source === command.source && (row.state === 'publishing' || row.state === 'published'))) {
          setError(message);
          if (command.action === 'publish' && !failed.includes(command.source)) fail(command.source, title, message);
        }
      } catch {
        if (command.action === 'publish' && !demo) setUnconfirmed({ source: command.source, message });
        else if (command.action !== 'refresh' || demo) {
          setError(message);
          if (command.action === 'publish') fail(command.source, title, message);
        }
      }
      if (command.action !== 'queue') setDialog(null);
    } finally { setBusy(false); }
  }

  function queue(event: FormEvent) {
    event.preventDefault();
    try {
      const pullRequest = Number(pr);
      if (!Number.isSafeInteger(pullRequest) || pullRequest < 1) throw Error('Enter a pull request number.');
      void send({ action: 'queue', pullRequest, paths: reviewPaths(paths.split('\n').map(value => value.trim()).filter(Boolean)) });
    } catch (error) { setError(messageOf(error)); }
  }

  const message = error && <p role="alert" className="notice notice-danger">{error}</p>;
  // A failed publication is explained on the release's own card, which is then the alert:
  // the same sentence above the page as well would say it twice and push the queue down.
  const failureOnCard = !!failure && failure.source === entry?.source && failure.message === error;
  const history = useMemo(() => sortHistory(data?.entries.filter(archived) ?? []), [data]);
  const liveEntry = useMemo(() => {
    const published = history.filter(row => row.state === 'published');
    if (data?.liveSource) return published.find(row => row.source === data.liveSource) ?? null;
    return published[0] ?? null;
  }, [data?.liveSource, history]);
  const isLiveEntry = (row: ReleaseEntry) => (
    row.state === 'published' && (data?.liveSource ? row.source === data.liveSource : liveEntry?.source === row.source)
  );
  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return history.filter(row => {
      if (historyFilter !== 'all' && row.state !== historyFilter) return false;
      if (!q) return true;
      return row.title.toLowerCase().includes(q)
        || String(row.pullRequest).includes(q)
        || row.source.toLowerCase().includes(q);
    });
  }, [history, historyQuery, historyFilter]);
  const visible = data?.entries.filter(row => !archived(row)) ?? [];
  const readyEntry = data?.readySource
    ? data.entries.find(row => row.state === 'queued' && row.source === data.readySource) ?? null
    : null;
  // Where the newest build stands: every step before `at` is done, and `at` is running
  // (a machine is working), next (it waits for a person) or stuck.
  const reviewable = visible.some(row => status(row) === 'queued');
  const awaited = !active && !!unconfirmed && visible.some(row => row.source === unconfirmed.source);
  const pipeline: { at: number; kind: PipelineKind; headline: string } = active
    ? { at: 4, kind: 'running', headline: 'Publishing now' }
    : awaited ? { at: 4, kind: 'running', headline: 'Checking publication status' }
    : readyEntry ? { at: 4, kind: 'next', headline: 'Ready to publish' }
    : suggested ? { at: 3, kind: 'next', headline: 'New build ready to queue' }
    : data?.build ? { at: data.build.state === 'staging' ? 2 : 1, kind: data.build.state === 'needs_review' ? 'stuck' : 'running', headline: labels[data.build.state] }
    : visible.length ? { at: 3, kind: reviewable ? 'next' : 'stuck', headline: reviewable ? 'Queued for review' : 'Needs review' }
    : { at: PIPELINE.length, kind: 'done', headline: 'Up to date' };
  const endSweep = (event: AnimationEvent<HTMLElement>) => {
    if (event.animationName === 'release-sweep') setLanded(current => current && { ...current, sweep: false });
  };

  const releaseList = (rows: ReleaseEntry[]) => <ul>{rows.map(row => {
    const stamp = formatTimestamp(row.updatedAt);
    const liveRow = isLiveEntry(row);
    return <li key={row.source}>
      <button className={`btn-bare pick-card release-status-panel ${styles.releaseChoice}`} data-release-status={status(row)} type="button"
        disabled={busy} aria-pressed={selected === row.source} aria-controls={entry ? detailsId : undefined} onClick={() => void choose(row)}>
        <strong>{row.title}</strong>
        <span className={styles.metadata}>
          <span className={styles.statusGroup}>
            <span className="release-status-label">{statusLabel(row)}</span>
            {liveRow && <span className="badge-live">Live</span>}
          </span>
          <span className="hint">PR #{row.pullRequest}{stamp ? ` · ${stamp}` : ''}</span>
        </span>
      </button>
    </li>;
  })}</ul>;

  const pipelineStatus = active
    ? 'publishing'
    : readyEntry || suggested
      ? 'ready'
      : data?.build
        ? data.build.state
        : visible.length
          ? (reviewable ? 'queued' : 'needs_review')
          : 'published';

  const buildExplanation = data?.build?.state === 'checking'
    ? 'GitHub Check is running on the latest merge to main.'
    : data?.build?.state === 'staging'
      ? 'Cloudflare is building the private staging copy for review.'
      : 'Checks or staging did not complete cleanly. Inspect the commit on GitHub.';

  return <Workspace className={styles.workspace} aria-label="Release queue">
    {dialog !== 'queue' && !failureOnCard && message}
    {demo && <p className="notice">Preview demo. Drafts and publication are simulated in this browser.</p>}
    {data ? <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarTitle}>
          <h2 className="section-title">Release queue</h2>
          <p className="sub">Deploy merged code updates to Arkpedia after GitHub Check and Cloudflare staging pass.</p>
        </div>
        <div className={styles.row}>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={openQueueDialog}>{data.staged ? 'Queue checked build' : 'Queue Preview'}</button>
          <button type="button" className="ghost btn-sm" disabled={busy} aria-label="Refresh queue" onClick={async () => {
            if (!dirty || await confirm({ title: 'Discard the unsaved release note?', body: <p>The update note has edits that were not saved. Discarding them cannot be undone.</p>, confirmLabel: 'Discard note', cancelLabel: 'Keep editing', tone: 'danger' })) void load();
          }}>Refresh</button>
        </div>
      </div>

      <div className={styles.overviewGrid}>
        <section className={`panel release-status-panel ${styles.statusCard} ${styles.sweep}`} data-release-status="published" aria-label="Currently live"
          data-release-celebrate={(landed?.sweep && liveEntry?.source === landed.source) || undefined} onAnimationEnd={endSweep}>
          <div className={styles.cardHeader}>
            <span className={styles.cardEyebrow}>Currently live</span>
            <span className="badge-live">Live now</span>
          </div>
          {liveEntry ? (
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}><strong>{liveEntry.title}</strong></p>
              <div className={styles.metadata}>
                {demo ? <span className="hint">Sample PR #{liveEntry.pullRequest}</span> : (
                  <a href={'https://github.com/arkpedia/arkpedia/pull/' + liveEntry.pullRequest} target="_blank" rel="noreferrer">
                    PR #{liveEntry.pullRequest} <ExternalLinkIcon />
                  </a>
                )}
                <code title={liveEntry.source}>{liveEntry.source.slice(0, 12)}</code>
                {liveEntry.updatedAt && <span className="hint">{formatTimestamp(liveEntry.updatedAt)}</span>}
              </div>
            </div>
          ) : data.liveSource ? (
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}>Production commit <code title={data.liveSource}>{data.liveSource.slice(0, 12)}</code></p>
              <p className="sub">This live build is outside the recent release history.</p>
            </div>
          ) : (
            <p className="sub">Live production status is unavailable.</p>
          )}
          <div className={styles.cardActions}>
            <a className="ghost btn-sm" href={LIVE_ORIGIN} target="_blank" rel="noreferrer">
              Open live site <ExternalLinkIcon />
            </a>
          </div>
        </section>

        <section
          className={`panel release-status-panel ${styles.statusCard} ${styles.pipeline}`}
          data-release-status={pipelineStatus}
          aria-label={suggested && !active && !readyEntry ? 'Detected staged build' : 'Pipeline status'}
        >
          <div className={styles.cardHeader}>
            <span className={styles.cardEyebrow}>Pipeline</span>
            <span className="release-status-label">{pipeline.headline}</span>
          </div>
          <ol className={styles.track} aria-label="Release pipeline">
            {PIPELINE.map((label, index) => {
              const state = index < pipeline.at ? 'done' : index === pipeline.at ? pipeline.kind : 'idle';
              return <li key={label} data-release-step={state} aria-current={index === pipeline.at ? 'step' : undefined}>
                <span className={styles.stepMark} data-release-mark aria-hidden="true">{state === 'done' ? TICK : index + 1}</span>
                <span className={styles.stepLabel}>{label}<span className="visually-hidden">{STEP_NOTE[state]}</span></span>
              </li>;
            })}
          </ol>
          {active ? (
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}><strong>PR #{active.pullRequest}</strong> — {active.title}</p>
              <p className="sub">Activating on Cloudflare production. Status refreshes automatically.</p>
            </div>
          ) : readyEntry ? (
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}><strong>PR #{readyEntry.pullRequest}</strong> — {readyEntry.title}</p>
              <p className="sub">Queued and verified. Click Publish release below after reviewing.</p>
            </div>
          ) : suggested ? (
            <>
              <div className={styles.cardBody}>
                <p className={styles.cardTitle}><strong>PR #{suggested.pullRequest}</strong> — {suggested.title}</p>
                <div className={styles.suggestionPaths}>
                  {suggested.paths.map(path => <code key={path}>{path}</code>)}
                </div>
              </div>
              <div className={styles.cardActions}>
                <button type="button" className="primary btn-sm" disabled={busy}
                  onClick={() => void send({ action: 'queue', pullRequest: suggested.pullRequest, paths: suggested.paths })}>
                  Queue PR #{suggested.pullRequest}
                </button>
                <button type="button" className="ghost btn-sm" disabled={busy} onClick={openQueueDialog}>
                  Edit paths
                </button>
              </div>
            </>
          ) : data.build ? (
            <div className={styles.cardBody}>
              <div className={styles.metadata}>
                <a href={`https://github.com/arkpedia/arkpedia/commit/${data.build.source}`} target="_blank" rel="noreferrer">
                  <code title={data.build.source}>{data.build.source.slice(0, 12)}</code> <ExternalLinkIcon />
                </a>
              </div>
              <p className="sub">{buildExplanation}</p>
            </div>
          ) : visible.length ? (
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}><strong>PR #{visible[0].pullRequest}</strong> — {visible[0].title}</p>
              <p className="sub">{!reviewable
                ? 'Production or main changed since this build was queued. Review the newer build before queuing it.'
                : data.staged ? 'Review its pages below. Publish appears once this is the current checked build.'
                  : 'Review its pages below. Publish appears once Preview has a full Check against main.'}</p>
            </div>
          ) : (
            <p className="sub">Production is serving the latest checked build on <code>main</code>.</p>
          )}
        </section>
      </div>

      <div className={styles.layout}>
        <div className={styles.list}>
          <section className={styles.active} aria-label="Active releases">
            {visible.length
              ? releaseList(visible)
              : <p className="sub">{data.build ? 'Build in progress — queue it once checks finish.' : 'No pending releases — production is up to date.'}</p>}
          </section>
          {history.length > 0 && <details className={styles.history}>
            <summary><span>Release history</span> <span className="sub">({history.length})</span></summary>
            <div className={styles.historyControls}>
              <input type="search" aria-label="Filter release history" placeholder="Filter by title, PR #, or commit…"
                value={historyQuery} onChange={event => setHistoryQuery(event.target.value)} />
              <div className={styles.historyChips} role="group" aria-label="History state filter">
                {(['all', 'published', 'superseded'] as const).map(value => (
                  <button key={value} type="button" className="filter-chip" aria-pressed={historyFilter === value}
                    onClick={() => setHistoryFilter(value)}>
                    {value === 'all' ? 'All' : value === 'published' ? 'Published' : 'Superseded'}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.historyList}>
              {filteredHistory.length ? releaseList(filteredHistory) : <p className="sub">No matching releases.</p>}
            </div>
          </details>}
        </div>
        {entry ? <section id={detailsId} className={`panel release-status-panel ${styles.detail} ${styles.sweep}`} data-release-status={status(entry)} aria-label="Release details"
          data-release-failed={failure?.source === entry.source || undefined}
          data-release-celebrate={(landed?.sweep && landed.source === entry.source) || undefined} onAnimationEnd={endSweep}>
          <div className={styles.detailHeader}>
            <div className={styles.identity}>
              <h2 ref={detailsHeading} tabIndex={-1} className="entity-title entity-title-sm entity-title-name">{entry.title}</h2>
              <div className={`reading-copy ${styles.metadata}`}>
                <span className="release-status-label" role="status">{statusLabel(entry)}</span>
                {isLiveEntry(entry) && <span className="badge-live">Live now</span>}
                {demo ? <span className="hint">Sample PR #{entry.pullRequest}</span> : <>
                  <a href={'https://github.com/arkpedia/arkpedia/pull/' + entry.pullRequest} target="_blank" rel="noreferrer">PR #{entry.pullRequest} <ExternalLinkIcon /></a>
                  <code title={entry.source}>{entry.source.slice(0, 12)}</code>
                </>}
                {entry.updatedAt && <span className="hint">{formatTimestamp(entry.updatedAt)}</span>}
              </div>
            </div>
            {entry.state === 'queued' && ready && <button className="primary btn-sm" type="button"
              disabled={busy || dirty || !!unconfirmed} onClick={() => setDialog('publish')}>Publish release</button>}
            {entry.state === 'publishing' && <div className={styles.row}>
              <button className="ghost btn-sm" type="button" disabled={busy} onClick={() => void send({ action: 'refresh', source: entry.source, revision: entry.revision })}>Check status</button>
              {ready && <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setDialog('publish')}>Retry publication</button>}
            </div>}
          </div>
          {status(entry) === 'publishing' && <div className={styles.progress} role="progressbar" aria-label="Publishing to production" data-release-progress><span /></div>}
          {landed?.source === entry.source && <p className={styles.landed}>
            <span className={styles.landedMark} aria-hidden="true">{TICK}</span>
            <span><strong>This release is live.</strong> {demo ? 'The demo marked it published.' : 'Production confirmed the new build.'}</span>
            <a className="ghost btn-sm" href={LIVE_ORIGIN} target="_blank" rel="noreferrer">Open live site <ExternalLinkIcon /></a>
          </p>}
          {failure?.source === entry.source && <div role="alert" className={`notice notice-danger ${styles.failure}`}>
            <p><strong>Not published.</strong> {failure.message}</p>
            <p>{entry.state === 'publishing' ? 'Use Check status to ask production again.'
              : ready ? 'Nothing was queued twice: use Publish release to try again.'
                : 'Refresh the queue, then publish again once this build is ready.'}
              {!demo && <> <a href={`https://github.com/arkpedia/arkpedia/commit/${entry.source}`} target="_blank" rel="noreferrer">Open the commit on GitHub <ExternalLinkIcon /></a> to see its Check and build.</>}</p>
          </div>}
          <section aria-labelledby={`${detailsId}-pages`}>
            <h3 id={`${detailsId}-pages`}>{archived(entry) ? 'Release pages' : 'Pages to review'}</h3>
            {!archived(entry) && (
              <p className="hint">Open Review build to test the private pre-release copy before publishing, or Live to compare with production.</p>
            )}
            <ul className={styles.pages}>{entry.paths.map(path => <li key={path}>
              <code>{path}</code>
              <div className={styles.row}>
                {reviewOrigin && <a className="ghost btn-sm" href={data.staged && !demo
                  ? '/api/dashboard/release-review?' + new URLSearchParams({ source: entry.source, path })
                  : reviewOrigin + path} target="_blank" rel="noreferrer" aria-label={`${data.staged ? 'Review' : 'Preview'} ${path}`}>{data.staged ? 'Review build' : 'Preview'} <ExternalLinkIcon /></a>}
                <a className="ghost btn-sm" href={LIVE_ORIGIN + path} target="_blank" rel="noreferrer" aria-label={'Live ' + path}>Live <ExternalLinkIcon /></a>
              </div>
            </li>)}</ul>
          </section>
          {entry.state === 'queued' && !current && <p className="notice">{data.staged ? 'This build is no longer ready to publish. Queue the current checked build.' : 'Preview is serving a different build. Restore this build on Preview before publishing it.'}</p>}
          {entry.state === 'needs_review' && <p className="notice">Production or main changed. Review the newer build before queuing it.</p>}
          {entry.state === 'superseded' && <p className="notice">A published build includes or replaces this release.</p>}
          {entry.state === 'queued' ? <fieldset className={styles.note} disabled={busy || entry.source === unconfirmed?.source}>
            <legend className="visually-hidden">Update note</legend>
            <label className="check"><input type="checkbox" checked={note !== null} onChange={event => updateNote(event.target.checked ? entry.note ?? emptyNote : null)} />Include an update note</label>
            <p className="hint">Optional — appears in Site Updates for visitors once this release goes live.</p>
            {note && <>
              <label><span className={styles.fieldLabel}>Note title<small className="hint">{note.title.length} / {UPDATE_TITLE_LENGTH}</small></span>
                <input type="text" maxLength={UPDATE_TITLE_LENGTH} value={note.title} onChange={event => updateNote({ ...note, title: event.target.value })} /></label>
              <label><span className={styles.fieldLabel}>Update notes<small className="hint">{note.body.length} / {UPDATE_BODY_LENGTH}</small></span>
                <textarea rows={4} maxLength={UPDATE_BODY_LENGTH} value={note.body} onChange={event => updateNote({ ...note, body: event.target.value })} />
                <small className="hint">Format links as [label](https://example.com).</small></label>
              <label className="check"><input type="checkbox" checked={note.major} onChange={event => updateNote({ ...note, major: event.target.checked })} />Show as a major-update pop-up</label>
            </>}
            {(note || entry.note) && <div className={styles.row}>
              {note?.title.trim() && <button type="button" className="ghost btn-sm" onClick={() => setDialog('note')}>Preview note</button>}
              <button type="button" className="ghost btn-sm" disabled={!dirty || !!note && (!note.title.trim() || !note.body.trim())}
                onClick={() => void send({ action: 'save-note', source: entry.source, revision: entry.revision, note })}>Save note</button>
              {statusMessage && <span role="status" className="hint">{statusMessage}</span>}
            </div>}
          </fieldset> : entry.note && <button type="button" className="ghost btn-sm" onClick={() => { setNote(entry.note); setDialog('note'); }}>View update note</button>}
          {entry.state === 'queued' && !data.publicationEnabled && <p className="sub">Production publication has not been configured.</p>}
          {entry.state === 'queued' && current && data.publicationEnabled && !ready && <p className="sub" role="status">
            {active ? 'Another release is publishing.' : data.staged ? 'Queue the current version to review and publish it.' : 'Publish appears after the current Preview has a reusable full Check against main.'}
          </p>}
          {dirty && <p className="sub">Save the update note before publishing the release.</p>}
        </section> : <section className={'panel ' + styles.emptyDetail} aria-label="Release details">
          <p className="sub">Select a release to inspect details.</p>
        </section>}
      </div>
    </> : error ? <button type="button" className="ghost btn-sm" onClick={() => void load()}>Retry</button> : <div className={styles.loading} aria-busy="true">
      <p className="visually-hidden" role="status">Loading the release queue…</p>
      <div className={styles.overviewGrid}><Skeleton height={132} /><Skeleton height={132} /></div>
      <div className={styles.layout}><Skeleton height={88} /><Skeleton height={260} /></div>
    </div>}
    {dialog === 'queue' && <ImportDialog title={data?.staged ? 'Queue a checked build' : 'Queue the current Preview'} onClose={() => setDialog(null)} dismissible={!busy}>
      <form className={styles.note} onSubmit={queue}>
        {message}
        <p className="sub">Choose a merged PR whose GitHub Check and Cloudflare build succeeded. Paths are auto-filled when a new build is detected.</p>
        {suggested && pr === String(suggested.pullRequest) && (
          <p className="hint">Auto-detected from staged build (PR #{suggested.pullRequest} — {suggested.title}). Edit if needed.</p>
        )}
        <label>Pull request number<input type="number" min="1" step="1" required value={pr} onChange={event => setPr(event.target.value)} /></label>
        <label>Page paths, one per line<textarea rows={3} required value={paths} placeholder={'/pull-planner\n/schedule'} onChange={event => setPaths(event.target.value)} /></label>
        <div><button type="submit" className="primary btn-sm" disabled={busy}>Queue checked build</button></div>
      </form>
    </ImportDialog>}
    {dialog === 'note' && note && <ImportDialog title={note.title} onClose={() => setDialog(null)}>
      <SiteUpdateContent content={note} preview />
    </ImportDialog>}
    {dialog === 'publish' && entry && ready && <ImportDialog title="Publish this release?" onClose={() => setDialog(null)} dismissible={!busy}>
      <div className={styles.publishSummary}>
        <p className={styles.cardTitle}><strong>{entry.title}</strong></p>
        <div className={styles.metadata}>
          <span className="hint">{demo ? 'Sample ' : ''}PR #{entry.pullRequest}</span>
          <code title={entry.source}>{entry.source.slice(0, 12)}</code>
        </div>
        <dl>
          <dt className="label-tag">Goes live</dt>
          <dd>{demo ? 'Marked published in this demo. Nothing is sent anywhere.' : 'Sent to production now. Readers get it as soon as the new build is verified.'}</dd>
          <dt className="label-tag">Pages in this release</dt>
          <dd><ul className={styles.publishPages}>{entry.paths.map(path => <li key={path}><code>{path}</code></li>)}</ul></dd>
          <dt className="label-tag">Update note</dt>
          <dd>{entry.note
            ? <>“{entry.note.title}”{entry.note.major ? ', shown as a major-update pop-up' : ''}. {demo ? 'It appears in the simulated release history.' : 'It goes live after the new build is verified.'}</>
            : 'None. Readers are not told about this release.'}</dd>
        </dl>
      </div>
      <div className={styles.row}>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
        <button type="button" className="primary btn-sm" disabled={busy} onClick={() => void send({ action: 'publish', source: entry.source, revision: entry.revision })}>Publish</button>
      </div>
    </ImportDialog>}
  </Workspace>;
}
