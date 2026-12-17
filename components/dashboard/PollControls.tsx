import { useCallback, useEffect, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import StyledSelect from '@/components/ui/StyledSelect';
import { SaveBar, Skeleton, StatusPill, StepTrack, type PillTone, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import {
  placementLabels,
  pollNames,
  publicPoll,
  type ClosedPlacement,
  type PollId,
  type PollSettings,
  type ResultsMode,
} from '@/lib/polls/settings';
import {
  dashboardErrorMessage,
  formatLocalTimePreview,
  publicSiteOrigin,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import workspace from './CampaignEditor.module.css';
import styles from './PollControls.module.css';

function utcInput(time: number | null) {
  return time === null ? '' : new Date(time).toISOString().slice(0, 16);
}

const TEXT = {
  intro: 'Open, schedule or hide each community poll and its results.',
  readers: 'What readers see',
  now: 'Now',
  afterSaving: 'After saving',
  voting: 'Voting',
  results: 'Results',
  listed: 'On /polls',
  track: 'Where this poll stands',
  save: 'Save settings',
  saving: 'Saving…',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  unhide: 'Unhide poll',
  reload: 'Reload settings',
  hiddenHint: 'You can save a deadline while hidden. Unhide the poll when you’re ready to publish.',
  noDeadlineHint: 'Results stay hidden until you set a closing time.',
  loading: 'Loading poll settings…',
  empty: 'No polls configured.',
  unavailable: 'Poll settings are unavailable.',
  saveFailed: 'Could not save the settings.',
  reloadFailed: 'Could not reload the settings.',
} as const;

const WEEK = 7 * 24 * 60 * 60 * 1000;
const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const day = (time: number) => when.format(new Date(time));

interface Fact { value: string; note?: string; off?: boolean }

/** What a reader gets from these settings, in the three things a setting can change. */
function readerFacts(setting: PollSettings, now: number): { pill: { tone: PillTone; label: string }; voting: Fact; results: Fact; listed: Fact } {
  const archive = setting.id === 'power-scale';
  const live = publicPoll(setting, now);
  const closes = setting.closesAt;
  if (!setting.visible) {
    const off = { value: 'Not shown', off: true };
    return { pill: { tone: 'muted', label: 'Hidden' }, voting: off, results: off, listed: { value: 'Not listed', off: true } };
  }
  const results: Fact = live.results ? { value: 'Shown' }
    : live.resultsAfterClose ? { value: 'Hidden for now', note: 'Shown when voting closes' }
    : { value: 'Hidden', off: true, ...(setting.results === 'closed' && closes === null ? { note: 'No closing time is set' } : {}) };
  if (archive) {
    return { pill: { tone: 'muted', label: 'Archived' }, voting: { value: 'Closed', note: 'This poll is an archive', off: true }, results,
      listed: { value: live.featured ? 'Recent results' : 'Previous results' } };
  }
  if (live.open) {
    return { pill: { tone: 'live', label: 'Open' }, voting: { value: 'Open', note: closes === null ? 'No closing time' : `Closes ${day(closes)}` }, results,
      listed: { value: 'Open now' } };
  }
  return {
    pill: { tone: 'waiting', label: 'Closed' },
    voting: { value: 'Closed', note: closes === null ? undefined : `Since ${day(closes)}`, off: true },
    results,
    listed: !live.featured ? { value: 'Previous results' }
      : setting.closedPlacement === 'featured' ? { value: 'Open now', note: 'Kept there after closing' }
      : { value: 'Recent results', note: closes === null ? undefined : `Until ${day(closes + WEEK)}` },
  };
}

/** The poll's life as steps: voting, then where it is listed once voting has closed. */
function lifeSteps(setting: PollSettings, now: number): TrackStep[] {
  const live = publicPoll(setting, now);
  const closes = setting.closesAt;
  const after: { label: string; note?: string }[] = setting.closedPlacement === 'featured' ? [{ label: 'Kept in Open now' }]
    : setting.closedPlacement === 'archive' ? [{ label: 'Previous results' }]
    : [{ label: 'Recent results', note: closes === null ? '7 days' : `Until ${day(closes + WEEK)}` }, { label: 'Previous results' }];
  const open = closes === null || now < closes;
  const at = open ? 0 : setting.closedPlacement === 'auto' && now - closes >= WEEK ? 2 : 1;
  return [{ label: 'Voting open', note: closes === null ? 'No closing time' : `${open ? 'Closes' : 'Closed'} ${day(closes)}` }, ...after]
    .map((step, index) => ({ ...step, state: index < at ? 'done' : index > at ? 'todo' : live.open || setting.visible ? 'current' : 'waiting' }));
}

function PollRow({
  initial,
  sample,
  onSaved,
  onDirtyChange,
}: {
  initial: PollSettings;
  sample: boolean;
  onSaved: (s: PollSettings) => void;
  onDirtyChange: (id: PollId, dirty: boolean) => void;
}) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const name = pollNames[initial.id];
  const archive = initial.id === 'power-scale';
  const normalizePlacement = (p: ClosedPlacement): ClosedPlacement => (archive && p === 'auto' ? 'archive' : p);

  const [visible, setVisible] = useState(initial.visible);
  const [results, setResults] = useState(initial.results);
  const [closedPlacement, setClosedPlacement] = useState<ClosedPlacement>(normalizePlacement(initial.closedPlacement));
  const [scheduled, setScheduled] = useState(initial.closesAt !== null);
  const [date, setDate] = useState(utcInput(initial.closesAt));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  // Set only by a save the server accepted: a reload also leaves a message, and saved nothing.
  const [landed, setLanded] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [now] = useState(Date.now);

  const closesAt = scheduled ? Date.parse(date + 'Z') : null;
  const dirty =
    normalizePlacement(initial.closedPlacement) !== closedPlacement ||
    initial.visible !== visible ||
    initial.results !== results ||
    initial.closesAt !== closesAt;

  useEffect(() => {
    onDirtyChange(initial.id, dirty);
    return () => onDirtyChange(initial.id, false);
  }, [initial.id, dirty, onDirtyChange]);

  function discard() {
    setVisible(initial.visible);
    setResults(initial.results);
    setClosedPlacement(normalizePlacement(initial.closedPlacement));
    setScheduled(initial.closesAt !== null);
    setDate(utcInput(initial.closesAt));
    setConflict(false);
    setMessage('');
    setFailed(false);
  }

  async function save(unhide = false) {
    setBusy(true);
    setMessage('');
    setFailed(false);
    setLanded(false);
    try {
      const response = await request('/api/dashboard/polls', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...initial,
          visible: unhide || visible,
          results,
          closesAt,
          closedPlacement,
        }),
      });
      const data = await readDashboardJson<PollSettings & { error?: string }>(response);
      if (!response.ok || !data || !('id' in data)) {
        setConflict(response.status === 409);
        throw new Error(dashboardErrorMessage(response, data, TEXT.saveFailed));
      }
      onSaved(data);
      // The server answered with the saved settings: say so and keep it behind the bell.
      notify({ tone: 'success', title: unhide ? `${name} is public` : `${name}: settings saved`, detail: readerFacts(data, now).pill.label,
        link: { href: `${publicSiteOrigin(sample)}/polls/${initial.id}`, label: 'Open poll' } });
      setVisible(data.visible);
      setResults(data.results);
      setClosedPlacement(normalizePlacement(data.closedPlacement));
      setScheduled(data.closesAt !== null);
      setDate(utcInput(data.closesAt));
      setConflict(false);
      setMessage(unhide ? 'Poll is public.' : 'Saved.');
      setLanded(true);
    } catch (error) {
      const reason = error instanceof Error && error.message || TEXT.saveFailed;
      setFailed(true);
      setMessage(reason);
      notify({ tone: 'error', title: `${name}: not saved`, detail: reason });
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    setBusy(true);
    setMessage('');
    setFailed(false);
    setLanded(false);
    try {
      const response = await request('/api/dashboard/polls', { cache: 'no-store' });
      const body = await readDashboardJson<PollSettings[]>(response);
      if (!response.ok || !Array.isArray(body)) {
        throw new Error(dashboardErrorMessage(response, body, TEXT.reloadFailed));
      }
      const updated = body.find(s => s.id === initial.id);
      if (!updated) throw new Error(TEXT.reloadFailed);
      setClosedPlacement(normalizePlacement(updated.closedPlacement));
      setVisible(updated.visible);
      setResults(updated.results);
      setScheduled(updated.closesAt !== null);
      setDate(utcInput(updated.closesAt));
      onSaved(updated);
      setConflict(false);
      setMessage('Latest settings loaded.');
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error && error.message || TEXT.reloadFailed);
    } finally {
      setBusy(false);
    }
  }

  const timePreview = scheduled && date ? formatLocalTimePreview(date) : null;
  const canSave = dirty && !busy && !conflict && (!scheduled || Number.isFinite(closesAt));
  // The card shows what the settings in the form would give readers, so an edit is seen
  // before it is saved. A closing time still being typed keeps the saved one.
  const draft: PollSettings = { ...initial, visible, results, closedPlacement, closesAt: closesAt === null || Number.isFinite(closesAt) ? closesAt : initial.closesAt };
  const facts = readerFacts(draft, now);
  const saved = landed && !dirty;

  return (
    <form
      className={`panel ${styles.card}`}
      aria-label={name}
      onSubmit={e => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <div className={styles.head}>
        <div className={styles.title}>
          <h2 className="section-title">{name}</h2>
          <StatusPill tone={readerFacts(initial, now).pill.tone}>{readerFacts(initial, now).pill.label}</StatusPill>
        </div>
        <a
          className="ghost btn-sm"
          href={`${publicSiteOrigin(sample)}/polls/${initial.id}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${name}`}
        >
          Open poll <ExternalLinkIcon />
        </a>
      </div>
      <div className={styles.readers}>
        <div className={styles.readersHead}>
          <span className="label-tag">{TEXT.readers}</span>
          <StatusPill tone={dirty ? 'waiting' : 'muted'}>{dirty ? TEXT.afterSaving : TEXT.now}</StatusPill>
        </div>
        <dl className={styles.facts}>
          {([[TEXT.voting, facts.voting], [TEXT.results, facts.results], [TEXT.listed, facts.listed]] as const).map(([term, fact]) => <div key={term}>
            <dt>{term}</dt>
            <dd data-off={fact.off || undefined}>{fact.value}{fact.note && <span>{fact.note}</span>}</dd>
          </div>)}
        </dl>
        {!archive && <StepTrack label={TEXT.track} steps={lifeSteps(draft, now)} subject={draft.id} />}
      </div>
      <fieldset disabled={busy} className={styles.fields} onChange={() => { setMessage(''); setFailed(false); }}>
        <div className={styles.controls}>
          <label>
            Poll visibility
            <StyledSelect
              label="Poll visibility"
              value={visible ? 'shown' : 'hidden'}
              onChange={v => { setVisible(v === 'shown'); setMessage(''); setFailed(false); }}
              options={[{ value: 'shown', label: 'Public' }, { value: 'hidden', label: 'Hidden' }]}
            />
          </label>
          <label>
            Results
            <StyledSelect
              label="Results"
              value={results}
              onChange={v => { setResults(v as ResultsMode); setMessage(''); setFailed(false); }}
              options={[
                { value: 'live', label: archive ? 'Published' : 'Show live' },
                ...(archive ? [] : [{ value: 'closed', label: 'Show after voting closes' }]),
                { value: 'hidden', label: 'Hidden' },
              ]}
            />
          </label>
          {!archive && (
            <>
              <label>
                Voting closes
                <StyledSelect
                  label="Voting closes"
                  value={scheduled ? 'scheduled' : 'never'}
                  onChange={v => { setScheduled(v === 'scheduled'); setMessage(''); setFailed(false); }}
                  options={[{ value: 'never', label: 'Never' }, { value: 'scheduled', label: 'At a set time' }]}
                />
              </label>
              {scheduled && (
                <label>
                  Closing time (UTC)
                  <input
                    className="datetime-input"
                    type="datetime-local"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                  />
                  {timePreview && <span className={`sub ${styles.localTime}`}>{timePreview}</span>}
                </label>
              )}
            </>
          )}
          <label>
            After voting closes
            <StyledSelect
              label="After voting closes"
              value={closedPlacement}
              onChange={v => { setClosedPlacement(v as ClosedPlacement); setMessage(''); setFailed(false); }}
              options={Object.entries(placementLabels)
                .filter(([value]) => !archive || value !== 'auto')
                .map(([value, label]) => ({ value, label }))}
            />
          </label>
        </div>
      </fieldset>
      {!visible && <p className={`hint ${styles.hint}`}>{TEXT.hiddenHint}</p>}
      {visible && results === 'closed' && !scheduled && <p className={`hint ${styles.hint}`}>{TEXT.noDeadlineHint}</p>}
      {/* The form's one status line. A save that landed is shown by the bar below, so
          the line is for a screen reader then; a failure is shown where it happened. */}
      <div className={message && !saved || conflict ? styles.outcome : 'visually-hidden'}>
        <span role="status" className={failed ? 'notice notice-danger' : undefined}>{message}</span>
        {conflict && <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void reload()}>{TEXT.reload}</button>}
      </div>
      <SaveBar inline dirty={dirty} saving={busy} saved={saved} subject={name} impact="instant"
        saveLabel={TEXT.save} savingLabel={TEXT.saving} savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle}
        onDiscard={discard} disabled={!canSave}
        action={!initial.visible && !dirty
          ? <button className="primary btn-sm" type="button" disabled={conflict || busy} onClick={() => void save(true)}>{TEXT.unhide}</button>
          : undefined} />
    </form>
  );
}

export default function PollControls({ sample = false }: { sample?: boolean }) {
  const request = useDashboardRequest();
  const [settings, setSettings] = useState<PollSettings[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [dirtyMap, setDirtyMap] = useState<Record<string, boolean>>({});

  useUnsavedChangesGuard(Object.values(dirtyMap).some(Boolean));

  const handleDirty = useCallback((id: PollId, dirty: boolean) => {
    setDirtyMap(current => (Boolean(current[id]) === dirty ? current : { ...current, [id]: dirty }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request('/api/dashboard/polls', { cache: 'no-store', signal: controller.signal });
        const data = await readDashboardJson<PollSettings[]>(response);
        if (!response.ok || !Array.isArray(data)) {
          throw new Error(dashboardErrorMessage(response, data, TEXT.unavailable));
        }
        if (!controller.signal.aborted) {
          setSettings(data);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message || TEXT.unavailable);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, request]);

  return (
    <section className={`${workspace.workspace} ${styles.list}`} aria-label="Poll settings">
      <p className={`sub ${styles.intro}`}>{TEXT.intro}</p>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button type="button" className="ghost btn-sm" onClick={() => retry(n => n + 1)}>
            Retry
          </button>
        </p>
      ) : settings === null ? (
        <>
          {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} height={220} />)}
          <p role="status" className="visually-hidden">{TEXT.loading}</p>
        </>
      ) : !settings.length ? (
        <p className="sub">{TEXT.empty}</p>
      ) : (
        settings.map(s => (
          <PollRow
            key={s.id}
            initial={s}
            sample={sample}
            onDirtyChange={handleDirty}
            onSaved={saved => setSettings(rows => rows && rows.map(row => (row.id === saved.id ? saved : row)))}
          />
        ))
      )}
    </section>
  );
}
