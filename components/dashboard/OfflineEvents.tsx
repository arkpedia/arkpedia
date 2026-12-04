import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import type { OfflineEventDraft } from '@/lib/offline-events/drafts';
import type { CommunityEvent, CommunityEventKind } from '@/lib/schedule/eventTypes';
import { useDashboardRequest } from './DashboardRequest';
import { offlineEventsDemo } from './offlineEventsDemo';
import styles from './ReleaseQueue.module.css';

const eventDecisions = {
  publish: { style: 'primary btn-sm', label: 'Publish event' },
  discard: { style: 'danger btn-sm', label: 'Discard draft' },
} as const;
type Decision = keyof typeof eventDecisions;
type Command = { action: 'import'; content: unknown } |
  { action: 'create'; content: CommunityEvent } |
  { action: 'save' | 'update'; id: string; revision: number; content: CommunityEvent } |
  { action: Decision; id: string; revision: number };

const kinds = [
  { value: '', label: 'Official event' },
  { value: 'collab', label: 'Collaboration' },
  { value: 'fan', label: 'Fan event' },
  { value: 'guest', label: 'Guest appearance' },
] as const;

function EventEditor({ event, published = false, busy, save, close }: {
  event?: CommunityEvent;
  published?: boolean;
  busy: boolean;
  save: (event: CommunityEvent) => void;
  close: () => void;
}) {
  const [kind, setKind] = useState<CommunityEventKind | ''>(event?.kind ?? '');
  const kindId = useId();
  function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    const fields = new FormData(submission.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '');
    const timestamp = (key: 'start' | 'end') => {
      const date = value(key);
      return `${date}${date.length === 16 ? ':00' : ''}${value(`${key}Offset`)}`;
    };
    save({
      name: value('name'), country: value('country'), lat: Number(value('lat')), lng: Number(value('lng')),
      startTime: timestamp('start'), endTime: timestamp('end'), url: value('url'), kind: kind || undefined,
    });
  }
  return <form className={styles.note} onSubmit={submit}>
    <label>Name<input className="text-input" name="name" required maxLength={160} defaultValue={event?.name} /></label>
    <div className={styles.eventFields}>
      <label>Country<input className="text-input" name="country" required maxLength={60} defaultValue={event?.country} /></label>
      <div className={styles.eventField}>
        <label htmlFor={kindId}>Event type</label>
        <StyledSelect id={kindId} label="Event type" value={kind} options={kinds} onChange={value => setKind(kinds.find(option => option.value === value)?.value ?? '')} />
      </div>
      <label>Latitude<input className="number-input" name="lat" required type="number" min={-90} max={90} step="any" defaultValue={event?.lat} /></label>
      <label>Longitude<input className="number-input" name="lng" required type="number" min={-180} max={180} step="any" defaultValue={event?.lng} /></label>
    </div>
    {(['start', 'end'] as const).map(key => {
      const label = key === 'start' ? 'Starts' : 'Ends';
      const time = key === 'start' ? event?.startTime : event?.endTime;
      return <div className={styles.eventTimes} key={key}>
        <label>{label} (local time)<input className="datetime-input" type="datetime-local" name={key}
          required step="1" defaultValue={time?.slice(0, 19)} /></label>
        <label>{label} UTC offset<input className="text-input" name={`${key}Offset`} required
          pattern="Z|[+\-][0-9]{2}:[0-9]{2}" title="Enter Z or an offset such as +08:00"
          placeholder="+08:00" defaultValue={time?.slice(19)} /></label>
      </div>;
    })}
    <label>Source link<input className="text-input" name="url" required type="url" placeholder="https://" defaultValue={event?.url} /></label>
    <div className={styles.row}>
      <button type="button" className="ghost btn-sm" disabled={busy} onClick={close}>Cancel</button>
      <button type="submit" className="primary btn-sm" disabled={busy}>{published ? 'Save changes' : 'Save draft'}</button>
    </div>
  </form>;
}

export default function OfflineEvents({ demo = false }: { demo?: boolean }) {
  const dashboardRequest = useDashboardRequest();
  const [sampleRequest] = useState(() => demo ? offlineEventsDemo() : undefined);
  const request = sampleRequest ?? dashboardRequest;
  const [entries, setEntries] = useState<OfflineEventDraft[]>();
  const [modal, setModal] = useState<'import' | 'create' | { action: 'edit' | Decision; draft: OfflineEventDraft }>();
  const [batch, setBatch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const refresh = useCallback(async (command?: Command) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = command?.action === 'create' ? { action: 'import', content: { events: [command.content] } } : command;
      const response = await request('/api/dashboard/offline-events', payload
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        : { cache: 'no-store' });
      if (response.status === 403) throw Error('Sign in to Admin to review offline events.');
      const result = await response.json();
      if (!response.ok) throw Error(result.error ?? 'Offline events are unavailable.');
      setEntries(result.entries);
      if (command?.action === 'create') {
        if (result.added !== 1) throw Error('An event with this name, country, and start date already exists.');
        setMessage('Draft created.');
      }
      if (command?.action === 'import') {
        setBatch('');
        const { added, skipped } = result;
        setMessage(`Imported ${added} ${added === 1 ? 'draft' : 'drafts'}.${skipped ? ` Skipped ${skipped} ${skipped === 1 ? 'duplicate' : 'duplicates'}.` : ''}`);
      }
      if (command?.action === 'publish') {
        setMessage(demo ? 'Sample event published.' : result.refreshed ? 'Event published. World was refreshed.'
          : 'Event published. It will appear after World refreshes.');
      }
      if (command?.action === 'save') setMessage('Draft saved.');
      if (command?.action === 'update') {
        setMessage(demo ? 'Sample event updated.' : result.refreshed ? 'Event updated. World was refreshed.'
          : 'Event updated. Changes will appear after World refreshes.');
      }
      if (command?.action === 'discard') setMessage('Draft discarded.');
      if (command) setModal(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update offline events.');
    } finally { setBusy(false); }
  }, [demo, request]);
  useEffect(() => { void refresh(); }, [refresh]);

  function close() {
    setModal(undefined);
    setError('');
  }

  function importBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let content;
    try { content = JSON.parse(batch.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')); }
    catch { setError('Paste a valid JSON batch from the weekly report.'); return; }
    void refresh({ action: 'import', content });
  }

  const decision = typeof modal === 'object' && modal.action !== 'edit' ? modal.action : undefined;
  const editingPublished = typeof modal === 'object' && modal.action === 'edit' && modal.draft.publishedAt !== null;
  const drafts = entries?.filter(entry => entry.publishedAt === null);
  const published = entries?.filter(entry => entry.publishedAt !== null);
  const row = (draft: OfflineEventDraft) => {
    const { id, event, publishedAt } = draft;
    return <li key={id}>
      <div className={styles.identity}>
        <strong>{event.name}</strong>
        <span className="hint">{event.country} · {event.startTime.slice(0, 10)} – {event.endTime?.slice(0, 10)}</span>
      </div>
      <div className={styles.row}>
        <a className="ghost btn-sm" href={event.url} target="_blank" rel="noreferrer">Source <ExternalLinkIcon /></a>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setModal({ action: 'edit', draft })}>Edit</button>
        {publishedAt === null && <>
          <button type="button" className="primary btn-sm" disabled={busy} onClick={() => setModal({ action: 'publish', draft })}>Publish</button>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setModal({ action: 'discard', draft })}>Discard</button>
        </>}
      </div>
    </li>;
  };

  return <section className={styles.workspace} aria-labelledby="offline-event-heading">
    <div className={`panel ${styles.detail}`}>
      <div className={styles.toolbar}>
        <h2 id="offline-event-heading" className="section-title">Offline events</h2>
        <div className={styles.row}>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void refresh()}>Refresh</button>
          <button type="button" className="ghost btn-sm" disabled={busy || !entries} onClick={() => setModal('import')}>Import drafts</button>
          <button type="button" className="primary btn-sm" disabled={busy || !entries} onClick={() => setModal('create')}>New draft</button>
        </div>
      </div>
      {error && !modal && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!entries && !error && <p role="status">Loading offline events…</p>}
      {drafts && (drafts.length ? <ul className={styles.pages} aria-label="Draft events">{drafts.map(row)}</ul>
        : <p className="hint">No drafts to review.</p>)}
      {!!published?.length && <details className={styles.history}><summary>Published from Admin</summary>
        <ul className={styles.pages} aria-label="Published events">{published.map(row)}</ul>
      </details>}
    </div>
    {modal && <ImportDialog title={modal === 'import' ? 'Import offline event drafts'
      : modal === 'create' ? 'New offline event draft' : modal.action === 'edit' ? (editingPublished ? 'Edit published event' : 'Edit offline event draft')
      : modal.action === 'publish' ? 'Publish to World?' : 'Discard this draft?'} onClose={close} dismissible={!busy}>
      {error && <p role="alert">{error}</p>}
      {modal === 'import' ? <form className={styles.note} onSubmit={importBatch}>
        <label>Draft batch from the weekly report
          <textarea value={batch} onChange={event => setBatch(event.target.value)} required rows={6} />
        </label>
        <div><button type="submit" className="primary btn-sm" disabled={busy || !batch.trim()}>Import as drafts</button></div>
      </form> : modal === 'create' ? <EventEditor busy={busy} close={close}
        save={content => void refresh({ action: 'create', content })} />
      : modal.action === 'edit' ? <EventEditor key={modal.draft.id} event={modal.draft.event} published={editingPublished} busy={busy}
        close={close} save={content => void refresh({ action: editingPublished ? 'update' : 'save', id: modal.draft.id, revision: modal.draft.revision, content })} />
      : <div className={styles.note}>
        <p>{modal.draft.event.name}</p>
        <div className={styles.row}>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={close}>Cancel</button>
          {decision && <button type="button" className={eventDecisions[decision].style} disabled={busy}
            onClick={() => void refresh({ action: decision, id: modal.draft.id, revision: modal.draft.revision })}>
            {eventDecisions[decision].label}
          </button>}
        </div>
      </div>}
    </ImportDialog>}
  </section>;
}
