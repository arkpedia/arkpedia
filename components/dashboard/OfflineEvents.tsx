import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import type { OfflineEventDraft } from '@/lib/offline-events/drafts';
import type { CommunityEvent, CommunityEventKind } from '@/lib/schedule/eventTypes';
import {
  dashboardErrorMessage,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import { offlineEventsDemo } from './offlineEventsDemo';
import styles from './ReleaseQueue.module.css';

const eventDecisions = {
  publish: { style: 'primary btn-sm', label: 'Publish event', title: 'Publish to World?' },
  discard: { style: 'danger btn-sm', label: 'Discard draft', title: 'Discard this draft?' },
  unpublish: { style: 'danger btn-sm', label: 'Remove published event', title: 'Remove published event?' },
} as const;
type Decision = keyof typeof eventDecisions;
type Command =
  | { action: 'import'; content: unknown }
  | { action: 'create'; content: CommunityEvent }
  | { action: 'save' | 'update'; id: string; revision: number; content: CommunityEvent }
  | { action: Decision; id: string; revision: number };

const kinds = [
  { value: '', label: 'Official event' },
  { value: 'collab', label: 'Collaboration' },
  { value: 'fan', label: 'Fan event' },
  { value: 'guest', label: 'Guest appearance' },
] as const;

function formatEventDateRange(startTime: string, endTime?: string): string {
  const start = startTime.slice(0, 10);
  const end = endTime?.slice(0, 10);
  if (!end || end === start) return start;
  return `${start} – ${end}`;
}

interface EditorFields {
  name: string;
  country: string;
  kind: CommunityEventKind | '';
  lat: string;
  lng: string;
  start: string;
  startOffset: string;
  end: string;
  endOffset: string;
  url: string;
}

function initialFields(event?: CommunityEvent): EditorFields {
  return {
    name: event?.name ?? '',
    country: event?.country ?? '',
    kind: event?.kind ?? '',
    lat: event?.lat !== undefined ? String(event.lat) : '',
    lng: event?.lng !== undefined ? String(event.lng) : '',
    start: event?.startTime?.slice(0, 19) ?? '',
    startOffset: event?.startTime?.slice(19) ?? '',
    end: event?.endTime?.slice(0, 19) ?? '',
    endOffset: event?.endTime?.slice(19) ?? '',
    url: event?.url ?? '',
  };
}

function EventEditor({
  event,
  published = false,
  busy,
  save,
  close,
  onDirtyChange,
}: {
  event?: CommunityEvent;
  published?: boolean;
  busy: boolean;
  save: (event: CommunityEvent) => void;
  close: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [baseline] = useState(() => initialFields(event));
  const [fields, setFields] = useState<EditorFields>(baseline);
  const kindId = useId();

  const dirty = JSON.stringify(fields) !== JSON.stringify(baseline);

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  function update<K extends keyof EditorFields>(key: K, value: EditorFields[K]) {
    setFields(current => ({ ...current, [key]: value }));
  }

  function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (event && !dirty) return;
    const timestamp = (date: string, offset: string) => `${date}${date.length === 16 ? ':00' : ''}${offset}`;
    save({
      name: fields.name,
      country: fields.country,
      lat: Number(fields.lat),
      lng: Number(fields.lng),
      startTime: timestamp(fields.start, fields.startOffset),
      endTime: timestamp(fields.end, fields.endOffset),
      url: fields.url,
      kind: fields.kind || undefined,
    });
  }

  return (
    <form className={styles.note} onSubmit={submit}>
      <label>
        Name
        <input
          className="text-input"
          name="name"
          required
          maxLength={160}
          value={fields.name}
          onChange={e => update('name', e.target.value)}
        />
      </label>
      <div className={styles.eventFields}>
        <label>
          Country
          <input
            className="text-input"
            name="country"
            required
            maxLength={60}
            value={fields.country}
            onChange={e => update('country', e.target.value)}
          />
        </label>
        <div className={styles.eventField}>
          <label htmlFor={kindId}>Event type</label>
          <StyledSelect
            id={kindId}
            label="Event type"
            value={fields.kind}
            options={kinds}
            onChange={value => update('kind', kinds.find(option => option.value === value)?.value ?? '')}
          />
        </div>
        <label>
          Latitude
          <input
            className="number-input"
            name="lat"
            required
            type="number"
            min={-90}
            max={90}
            step="any"
            value={fields.lat}
            onChange={e => update('lat', e.target.value)}
          />
        </label>
        <label>
          Longitude
          <input
            className="number-input"
            name="lng"
            required
            type="number"
            min={-180}
            max={180}
            step="any"
            value={fields.lng}
            onChange={e => update('lng', e.target.value)}
          />
        </label>
      </div>
      {(['start', 'end'] as const).map(key => {
        const label = key === 'start' ? 'Starts' : 'Ends';
        const offsetKey = key === 'start' ? 'startOffset' : 'endOffset';
        return (
          <div className={styles.eventTimes} key={key}>
            <label>
              {label} (local time)
              <input
                className="datetime-input"
                type="datetime-local"
                name={key}
                required
                step="1"
                value={fields[key]}
                onChange={e => update(key, e.target.value)}
              />
            </label>
            <label>
              {label} UTC offset
              <input
                className="text-input"
                name={offsetKey}
                required
                pattern="Z|[+\-](?:0[0-9]|1[0-4]):[0-5][0-9]"
                title="Enter Z or a UTC offset between -14:00 and +14:00 (e.g. +08:00)"
                placeholder="+08:00"
                value={fields[offsetKey]}
                onChange={e => update(offsetKey, e.target.value)}
              />
            </label>
          </div>
        );
      })}
      <label>
        Source link (HTTPS required)
        <input
          className="text-input"
          name="url"
          required
          type="url"
          pattern="https://.+"
          title="Enter an https:// URL"
          placeholder="https://example.com/event"
          value={fields.url}
          onChange={e => update('url', e.target.value)}
        />
      </label>
      <div className={styles.row}>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="primary btn-sm" disabled={busy || (Boolean(event) && !dirty)}>
          {published ? 'Save changes' : 'Save draft'}
        </button>
      </div>
    </form>
  );
}

interface OfflineEventsApiResult {
  entries?: OfflineEventDraft[];
  added?: number;
  skipped?: number;
  refreshed?: boolean;
  error?: string;
}

export default function OfflineEvents({ demo = false }: { demo?: boolean }) {
  const dashboardRequest = useDashboardRequest();
  const [sampleRequest] = useState(() => (demo ? offlineEventsDemo({ seeded: true }) : undefined));
  const request = sampleRequest ?? dashboardRequest;
  const [entries, setEntries] = useState<OfflineEventDraft[]>();
  const [modal, setModal] = useState<'import' | 'create' | { action: 'edit' | Decision; draft: OfflineEventDraft }>();
  const [batch, setBatch] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [editorDirty, setEditorDirty] = useState(false);

  useUnsavedChangesGuard(editorDirty || (modal === 'import' && Boolean(batch.trim())));

  const openModal = useCallback((next: typeof modal) => {
    setError('');
    setMessage('');
    setConflict(false);
    setEditorDirty(false);
    setModal(next);
  }, []);

  const close = useCallback((force = false) => {
    if (!force && (editorDirty || (modal === 'import' && Boolean(batch.trim())))) {
      if (!window.confirm('Discard unsaved offline event changes?')) return;
    }
    setModal(undefined);
    setError('');
    setConflict(false);
    setEditorDirty(false);
  }, [editorDirty, modal, batch]);

  const refresh = useCallback(async (command?: Command) => {
    setBusy(true);
    setError('');
    setMessage('');
    setConflict(false);
    try {
      const payload = command?.action === 'create' ? { action: 'import', content: { events: [command.content] } } : command;
      const response = await request(
        '/api/dashboard/offline-events',
        payload
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
          : { cache: 'no-store' },
      );
      const result = await readDashboardJson<OfflineEventsApiResult>(response);
      if (!response.ok || !result || !Array.isArray(result.entries)) {
        setConflict(response.status === 409);
        throw new Error(dashboardErrorMessage(response, result, 'Offline events are unavailable.'));
      }
      setEntries(result.entries);
      if (command?.action === 'create') {
        if (result.added !== 1) throw new Error('An event with this name, country, and start date already exists.');
        setMessage('Draft created.');
      }
      if (command?.action === 'import') {
        setBatch('');
        const added = result.added ?? 0;
        const skipped = result.skipped ?? 0;
        setMessage(
          `Imported ${added} ${added === 1 ? 'draft' : 'drafts'}.${skipped ? ` Skipped ${skipped} ${skipped === 1 ? 'duplicate' : 'duplicates'}.` : ''}`,
        );
      }
      if (command?.action === 'publish') {
        setMessage(
          demo
            ? 'Sample event published.'
            : result.refreshed
              ? 'Event published. World was refreshed.'
              : 'Event published. It will appear after World refreshes.',
        );
      }
      if (command?.action === 'save') setMessage('Draft saved.');
      if (command?.action === 'update') {
        setMessage(
          demo
            ? 'Sample event updated.'
            : result.refreshed
              ? 'Event updated. World was refreshed.'
              : 'Event updated. Changes will appear after World refreshes.',
        );
      }
      if (command?.action === 'discard') setMessage('Draft discarded.');
      if (command?.action === 'unpublish') {
        setMessage(
          demo
            ? 'Sample event removed.'
            : result.refreshed
              ? 'Published event removed. World was refreshed.'
              : 'Published event removed. Changes will appear after World refreshes.',
        );
      }
      if (command) {
        setEditorDirty(false);
        setModal(undefined);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update offline events.');
    } finally {
      setBusy(false);
    }
  }, [demo, request]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function importBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let content;
    try {
      content = JSON.parse(batch.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    } catch {
      setError('Paste a valid JSON batch from the weekly report.');
      return;
    }
    void refresh({ action: 'import', content });
  }

  const decision = typeof modal === 'object' && modal.action !== 'edit' ? modal.action : undefined;
  const editingPublished = typeof modal === 'object' && modal.action === 'edit' && modal.draft.publishedAt !== null;
  const needle = filter.trim().toLowerCase();
  const matchesFilter = (entry: OfflineEventDraft) =>
    !needle ||
    entry.event.name.toLowerCase().includes(needle) ||
    entry.event.country.toLowerCase().includes(needle) ||
    entry.event.startTime.toLowerCase().includes(needle);

  const allDrafts = entries?.filter(entry => entry.publishedAt === null);
  const allPublished = entries?.filter(entry => entry.publishedAt !== null);
  const drafts = allDrafts?.filter(matchesFilter);
  const published = allPublished?.filter(matchesFilter);

  const row = (draft: OfflineEventDraft) => {
    const { id, event, publishedAt } = draft;
    return (
      <li key={id}>
        <div className={styles.identity}>
          <strong>{event.name}</strong>
          <span className="hint">
            {event.country} · {formatEventDateRange(event.startTime, event.endTime)}
          </span>
        </div>
        <div className={styles.row}>
          <a className="ghost btn-sm" href={event.url} target="_blank" rel="noreferrer">
            Source <ExternalLinkIcon />
          </a>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => openModal({ action: 'edit', draft })}>
            Edit
          </button>
          {publishedAt === null ? (
            <>
              <button type="button" className="primary btn-sm" disabled={busy} onClick={() => openModal({ action: 'publish', draft })}>
                Publish
              </button>
              <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => openModal({ action: 'discard', draft })}>
                Discard
              </button>
            </>
          ) : (
            <button type="button" className="danger btn-sm" disabled={busy} onClick={() => openModal({ action: 'unpublish', draft })}>
              Remove
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <section className={styles.workspace} aria-labelledby="offline-event-heading">
      <div className={`panel ${styles.detail}`}>
        <div className={styles.toolbar}>
          <h2 id="offline-event-heading" className="section-title">
            Offline events{allDrafts ? ` · ${allDrafts.length} ${allDrafts.length === 1 ? 'draft' : 'drafts'}` : ''}
          </h2>
          <div className={styles.row}>
            <input
              type="search"
              className="text-input"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              placeholder="Filter by name or country…"
              aria-label="Filter offline events"
            />
            <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void refresh()}>
              Refresh
            </button>
            <button type="button" className="ghost btn-sm" disabled={busy || !entries} onClick={() => openModal('import')}>
              Import drafts
            </button>
            <button type="button" className="primary btn-sm" disabled={busy || !entries} onClick={() => openModal('create')}>
              New draft
            </button>
          </div>
        </div>
        {error && !modal && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {!entries && !error && <p role="status">Loading offline events…</p>}
        {drafts &&
          (drafts.length ? (
            <ul className={styles.pages} aria-label="Draft events">
              {drafts.map(row)}
            </ul>
          ) : (
            <p className="hint">{needle ? 'No drafts match your filter.' : 'No drafts to review.'}</p>
          ))}
        {!!allPublished?.length && (
          <details className={styles.history} open={Boolean(needle && published?.length)}>
            <summary>
              Published from Admin ({published?.length ?? 0}
              {needle && published && published.length !== allPublished.length ? ` of ${allPublished.length}` : ''})
            </summary>
            {published?.length ? (
              <ul className={styles.pages} aria-label="Published events">
                {published.map(row)}
              </ul>
            ) : (
              <p className="hint">No published events match your filter.</p>
            )}
          </details>
        )}
      </div>
      {modal && (
        <ImportDialog
          title={
            modal === 'import'
              ? 'Import offline event drafts'
              : modal === 'create'
                ? 'New offline event draft'
                : modal.action === 'edit'
                  ? editingPublished
                    ? 'Edit published event'
                    : 'Edit offline event draft'
                  : eventDecisions[modal.action].title
          }
          onClose={() => close(false)}
          dismissible={!busy}
        >
          {error && (
            <div role="alert" className={styles.note}>
              <p>{error}</p>
              {conflict && (
                <div>
                  <button
                    type="button"
                    className="ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                      close(true);
                      void refresh();
                    }}
                  >
                    Refresh event list
                  </button>
                </div>
              )}
            </div>
          )}
          {modal === 'import' ? (
            <form className={styles.note} onSubmit={importBatch}>
              <label>
                Draft batch from the weekly report
                <textarea value={batch} onChange={event => setBatch(event.target.value)} required rows={6} />
              </label>
              <div>
                <button type="submit" className="primary btn-sm" disabled={busy || !batch.trim()}>
                  Import as drafts
                </button>
              </div>
            </form>
          ) : modal === 'create' ? (
            <EventEditor
              busy={busy}
              close={() => close(false)}
              onDirtyChange={setEditorDirty}
              save={content => void refresh({ action: 'create', content })}
            />
          ) : modal.action === 'edit' ? (
            <EventEditor
              key={`${modal.draft.id}-${modal.draft.revision}`}
              event={modal.draft.event}
              published={editingPublished}
              busy={busy}
              close={() => close(false)}
              onDirtyChange={setEditorDirty}
              save={content =>
                void refresh({
                  action: editingPublished ? 'update' : 'save',
                  id: modal.draft.id,
                  revision: modal.draft.revision,
                  content,
                })
              }
            />
          ) : (
            <div className={styles.note}>
              <p>
                <strong>{modal.draft.event.name}</strong>
              </p>
              <p className="hint">
                {modal.draft.event.country} · {formatEventDateRange(modal.draft.event.startTime, modal.draft.event.endTime)} ·{' '}
                {modal.draft.event.lat.toFixed(4)}, {modal.draft.event.lng.toFixed(4)}
              </p>
              <p className="hint">
                Source:{' '}
                <a href={modal.draft.event.url} target="_blank" rel="noreferrer">
                  {modal.draft.event.url}
                </a>
              </p>
              <p className="hint">
                {modal.action === 'publish'
                  ? 'Publishing makes this event visible on the public World map and refreshes /world.'
                  : modal.action === 'unpublish'
                    ? 'Removing this published event deletes it from Admin and removes it from the public World map.'
                    : 'Discarding permanently deletes this draft.'}
              </p>
              <div className={styles.row}>
                <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => close(true)}>
                  Cancel
                </button>
                {decision && (
                  <button
                    type="button"
                    className={eventDecisions[decision].style}
                    disabled={busy}
                    onClick={() => void refresh({ action: decision, id: modal.draft.id, revision: modal.draft.revision })}
                  >
                    {eventDecisions[decision].label}
                  </button>
                )}
              </div>
            </div>
          )}
        </ImportDialog>
      )}
    </section>
  );
}
