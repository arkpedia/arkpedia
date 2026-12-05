import { useCallback, useEffect, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import StyledSelect from '@/components/ui/StyledSelect';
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
import styles from './CampaignEditor.module.css';

function utcInput(time: number | null) {
  return time === null ? '' : new Date(time).toISOString().slice(0, 16);
}

function pollStatusSummary(setting: PollSettings, now: number): { label: string; tone: 'live' | 'waiting' | 'ended' } {
  if (!setting.visible) return { label: 'Hidden', tone: 'ended' };
  const live = publicPoll(setting, now);
  if (setting.id === 'power-scale') {
    return {
      label: live.results ? 'Archived · Results published' : 'Archived · Voting closed',
      tone: 'ended',
    };
  }
  if (live.open) {
    const resLabel = live.results
      ? 'Results live'
      : live.resultsAfterClose
        ? 'Results after close'
        : 'Results hidden';
    return { label: `Open now · ${resLabel}`, tone: 'live' };
  }
  return {
    label: live.results ? 'Closed · Results live' : 'Closed · Results hidden',
    tone: 'waiting',
  };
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
  const archive = initial.id === 'power-scale';
  const normalizePlacement = (p: ClosedPlacement): ClosedPlacement => (archive && p === 'auto' ? 'archive' : p);

  const [visible, setVisible] = useState(initial.visible);
  const [results, setResults] = useState(initial.results);
  const [closedPlacement, setClosedPlacement] = useState<ClosedPlacement>(normalizePlacement(initial.closedPlacement));
  const [scheduled, setScheduled] = useState(initial.closesAt !== null);
  const [date, setDate] = useState(utcInput(initial.closesAt));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
  }

  async function save(unhide = false) {
    setBusy(true);
    setMessage('');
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
        throw new Error(dashboardErrorMessage(response, data, 'Could not save the settings.'));
      }
      onSaved(data);
      setVisible(data.visible);
      setResults(data.results);
      setClosedPlacement(normalizePlacement(data.closedPlacement));
      setScheduled(data.closesAt !== null);
      setDate(utcInput(data.closesAt));
      setConflict(false);
      setMessage(unhide ? 'Poll is public.' : 'Saved.');
    } catch (error) {
      setMessage(error instanceof Error && error.message || 'Could not save the settings.');
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    setBusy(true);
    setMessage('');
    try {
      const response = await request('/api/dashboard/polls', { cache: 'no-store' });
      const body = await readDashboardJson<PollSettings[]>(response);
      if (!response.ok || !Array.isArray(body)) {
        throw new Error(dashboardErrorMessage(response, body, 'Could not reload the settings.'));
      }
      const updated = body.find(s => s.id === initial.id);
      if (!updated) throw new Error('Could not reload the settings.');
      setClosedPlacement(normalizePlacement(updated.closedPlacement));
      setVisible(updated.visible);
      setResults(updated.results);
      setScheduled(updated.closesAt !== null);
      setDate(utcInput(updated.closesAt));
      onSaved(updated);
      setConflict(false);
      setMessage('Latest settings loaded.');
    } catch (error) {
      setMessage(error instanceof Error && error.message || 'Could not reload the settings.');
    } finally {
      setBusy(false);
    }
  }

  const status = pollStatusSummary(initial, now);
  const timePreview = scheduled && date ? formatLocalTimePreview(date) : null;
  const canSave = dirty && !busy && !conflict && (!scheduled || Number.isFinite(closesAt));

  return (
    <form
      className={styles.guideEntry}
      aria-label={pollNames[initial.id]}
      onSubmit={e => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <div className={styles.pollHeader}>
        <div className={styles.formHeader}>
          <h2 className="section-title">{pollNames[initial.id]}</h2>
          <span className={styles.statusBadge} data-tone={status.tone}>{status.label}</span>
        </div>
        <a
          className="ghost btn-sm"
          href={`${publicSiteOrigin(sample)}/polls/${initial.id}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${pollNames[initial.id]}`}
        >
          Open poll <ExternalLinkIcon />
        </a>
      </div>
      <fieldset disabled={busy} className={styles.rotationFields} onChange={() => setMessage('')}>
        <div className={styles.guideControls}>
          <label>
            Poll visibility
            <StyledSelect
              label="Poll visibility"
              value={visible ? 'shown' : 'hidden'}
              onChange={v => { setVisible(v === 'shown'); setMessage(''); }}
              options={[{ value: 'shown', label: 'Public' }, { value: 'hidden', label: 'Hidden' }]}
            />
          </label>
          <label>
            Results
            <StyledSelect
              label="Results"
              value={results}
              onChange={v => { setResults(v as ResultsMode); setMessage(''); }}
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
                  onChange={v => { setScheduled(v === 'scheduled'); setMessage(''); }}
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
                  {timePreview && <span className={`sub ${styles.timePreview}`}>{timePreview}</span>}
                </label>
              )}
            </>
          )}
          <label>
            After voting closes
            <StyledSelect
              label="After voting closes"
              value={closedPlacement}
              onChange={v => { setClosedPlacement(v as ClosedPlacement); setMessage(''); }}
              options={Object.entries(placementLabels)
                .filter(([value]) => !archive || value !== 'auto')
                .map(([value, label]) => ({ value, label }))}
            />
          </label>
          <div className={styles.pollActions}>
            {dirty && !conflict && (
              <button type="button" className="ghost btn-sm" onClick={discard}>Discard edits</button>
            )}
            {!initial.visible && !dirty ? (
              <button className="primary btn-sm" type="button" disabled={conflict} onClick={() => void save(true)}>
                Unhide poll
              </button>
            ) : (
              <button
                type="submit"
                className={`primary btn-sm ${styles.saveBtn}`}
                disabled={!canSave}
              >
                Save settings
              </button>
            )}
            {conflict && (
              <button type="button" className="ghost btn-sm" onClick={() => void reload()}>
                Reload settings
              </button>
            )}
          </div>
        </div>
      </fieldset>
      {!visible && <span className="hint">You can save a deadline while hidden. Unhide the poll when you’re ready to publish.</span>}
      {visible && results === 'closed' && !scheduled && <span className="hint">Results stay hidden until you set a closing time.</span>}
      {message && <span role="status">{message}</span>}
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
          throw new Error(dashboardErrorMessage(response, data, 'Poll settings are unavailable.'));
        }
        if (!controller.signal.aborted) {
          setSettings(data);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message || 'Poll settings are unavailable.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, request]);

  return (
    <section className={styles.workspace} aria-label="Poll settings">
      <p className="sub">Open, schedule, or hide community polls and result visibility. Saved changes go live immediately.</p>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button type="button" className="ghost btn-sm" onClick={() => retry(n => n + 1)}>
            Retry
          </button>
        </p>
      ) : settings === null ? (
        <p role="status">Loading poll settings…</p>
      ) : !settings.length ? (
        <p className="sub">No polls configured.</p>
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
