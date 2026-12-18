import { useEffect, useId, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import ContentImg from '@/components/content/ContentImage';
import UpdateEdition from './UpdateEdition';
import SiteUpdateContent from '@/components/site-updates/SiteUpdateContent';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import { ADMIN_ICON, EmptyState, IconAction, SaveBar, Skeleton, StatusPill, StepTrack, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import {
  UPDATE_BODY_LENGTH, UPDATE_IMAGE_COUNT, UPDATE_IMAGE_LIMIT, UPDATE_TITLE_LENGTH,
  type UpdateContent, type UpdateDraft, type UpdateImage, type UpdateListItem,
} from '@/lib/site-updates/types';
import AnnouncementTranslations from './AnnouncementTranslations';
import styles from './SiteUpdates.module.css';

const TEXT = {
  view: 'Announcements',
  queue: 'Draft queue',
  queueIntro: 'News and patch notes for What’s New. A draft stays private until you publish it.',
  newDraft: 'New draft',
  refresh: 'Refresh',
  noDrafts: 'No drafts queued.',
  published: 'Published updates',
  loading: 'Loading the update queue…',
  retry: 'Retry',
  storageDown: 'Update storage is unavailable.',
  queueFailed: 'The queue could not be loaded.',
  draftFailed: 'The draft could not be loaded.',
  saveFailed: 'The change could not be saved.',
  deleteFailed: 'The draft could not be deleted.',
  imageFailed: 'The image could not be added.',
  imageRules: 'Choose a PNG, JPEG, or WebP image up to 300 KiB.',
  imageUnread: 'Could not read the image.',
  pill: { draft: 'Draft', edited: 'Edited', published: 'Published', fresh: 'Not saved yet' },
  heading: { published: 'Published update', edit: 'Edit draft', fresh: 'New draft' },
  publishedOn: (when: string) => `Published ${when}`,
  close: 'Close editor',
  reload: 'Reload draft',
  remove: 'Delete draft',
  track: 'Where this announcement stands',
  steps: {
    write: 'Write', needs: (missing: string) => `Needs ${missing}`,
    save: 'Save draft', unsaved: 'Unsaved changes', kept: 'Private until published',
    publish: 'Publish', ready: 'Ready to publish', reach: 'Appears on What’s New',
  },
  title: 'Title',
  notes: 'Update notes',
  notesHelp: <>Paste a full web address, or write <code>[label](https://example.com)</code> to name the link.</>,
  major: 'Show as a major-update pop-up',
  image: (n: number) => `Image ${n}`,
  removeImage: (n: number) => `Remove image ${n}`,
  imageAlt: 'Image description',
  imageAltName: (n: number) => `Image ${n} description`,
  imageDevice: (n: number) => `Show image ${n} on`,
  addImage: 'Add image',
  save: 'Save draft',
  saving: 'Saving…',
  publishing: 'Publishing…',
  publish: 'Publish update',
  discard: 'Discard edits',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  savedBar: 'Draft saved',
  publishedBar: 'Published',
  untitled: 'Untitled announcement',
  addToSave: (missing: string) => `Add ${missing} to save`,
  missing: { title: 'a title', notes: 'update notes', alts: 'image descriptions' },
  reader: 'As readers see it',
  readerRegion: 'Reader preview',
  readerEmpty: 'The notes appear here as you write them.',
  notPublished: 'Not published yet',
  majorPill: 'Major update',
  preview: 'Preview',
  emptyTitle: 'No announcement open',
  emptyBody: 'Pick a draft or a published update to see it, or start a new draft.',
  detailsRegion: 'Announcement details',
  discardAsk: {
    title: 'Discard the unsaved changes to this draft?',
    body: 'The edits to this announcement have not been saved. Discarding them cannot be undone.',
    confirm: 'Discard changes', cancel: 'Keep editing',
  },
  publishAsk: {
    title: 'Publish this update?', reach: ' will appear on What’s New.', major: ' Returning readers will also see a pop-up.',
    confirm: 'Publish', cancel: 'Cancel',
  },
  deleteAsk: { title: 'Delete this draft?', body: ' will be permanently removed from the draft queue.', confirm: 'Delete draft', cancel: 'Cancel' },
  status: { saved: 'Draft saved to the queue.', published: 'Update published to What’s New.', deleted: 'Draft deleted.' },
  notice: {
    saved: 'Draft saved', savedDetail: 'Private until you publish it',
    published: 'Announcement published', majorDetail: 'Returning readers also see a pop-up',
    sampleDetail: 'Sample only: What’s New is unchanged', open: 'Open What’s New',
    deleted: 'Draft deleted',
    notSaved: 'Draft not saved', notPublished: 'Announcement not published', notDeleted: 'Draft not deleted',
  },
} as const;

const EMPTY: UpdateContent = { title: '', body: '', major: false, images: [] };
const DEVICES = [{ value: 'all', label: 'All screens' }, { value: 'desktop', label: 'Desktop' }, { value: 'mobile', label: 'Mobile' }] as const;
const DOC_GLYPH = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7V3Z" /><path d="M14 3v4h4" /><path d="M10 12h5" /><path d="M10 16h5" /></svg>;
const LIVE_GLYPH = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10v4h3l6 4V6l-6 4H4Z" /><path d="M17 9a4 4 0 0 1 0 6" /></svg>;

async function readUpdateResponse<T>(pending: Promise<Response>): Promise<T> {
  const response = await pending;
  const result = await readDashboardJson<T>(response);
  if (!response.ok || result === null) {
    throw new Error(dashboardErrorMessage(response, result, TEXT.storageDown));
  }
  return result;
}

function formatPublishedAt(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
}

function fileSource(file: File): Promise<string> {
  if (file.size > UPDATE_IMAGE_LIMIT || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    return Promise.reject(new Error(TEXT.imageRules));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(TEXT.imageUnread));
    reader.readAsDataURL(file);
  });
}

function contentOf(update: UpdateDraft): UpdateContent {
  return { title: update.title, body: update.body, major: update.major, images: update.images, edition: update.edition };
}

/** Write, save, publish: where the open announcement stands. */
function standSteps(missing: readonly string[], kept: boolean, publishedAt: number | null): TrackStep[] {
  const complete = missing.length === 0;
  if (publishedAt !== null) {
    return [
      { label: TEXT.steps.write, state: 'done' }, { label: TEXT.steps.save, state: 'done' },
      { label: TEXT.steps.publish, state: 'done', note: formatPublishedAt(publishedAt) },
    ];
  }
  return [
    { label: TEXT.steps.write, state: complete ? 'done' : 'current', note: complete ? undefined : TEXT.steps.needs(missing.join(', ')) },
    { label: TEXT.steps.save, state: !complete ? 'todo' : kept ? 'done' : 'current', note: !complete ? undefined : kept ? TEXT.steps.kept : TEXT.steps.unsaved },
    { label: TEXT.steps.publish, state: complete && kept ? 'current' : 'todo', note: complete && kept ? TEXT.steps.ready : TEXT.steps.reach },
  ];
}

type Busy = 'load' | 'save' | 'publish' | 'delete' | null;

export default function SiteUpdates({ active, sample = false }: { active: boolean; sample?: boolean }) {
  const confirm = useConfirm();
  const notify = useAdminNotify();
  const fetch = useDashboardRequest();
  const formId = useId();
  const [queue, setQueue] = useState<UpdateListItem[] | null>(null);
  const [saved, setSaved] = useState<UpdateDraft | null>(null);
  const [content, setContent] = useState<UpdateContent>(EMPTY);
  const [editing, setEditing] = useState(false);
  const [doing, setDoing] = useState<Busy>(null);
  const [previewing, setPreviewing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [landed, setLanded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  /* Counts the announcements opened in the editor, for its step track. Not the draft's id: a new
     announcement gets that on its first save, which is progress on the same one. */
  const [session, setSession] = useState(0);
  const queueTitle = useRef<HTMLHeadingElement>(null);
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const busy = doing !== null;
  const locked = saved?.publishedAt != null;
  const dirty = JSON.stringify(content) !== JSON.stringify(saved ? contentOf(saved) : EMPTY);
  useUnsavedChangesGuard(dirty);

  const missing: string[] = [];
  if (!content.title.trim()) missing.push(TEXT.missing.title);
  if (!content.body.trim()) missing.push(TEXT.missing.notes);
  if (!content.images.every(image => !!image.alt.trim())) missing.push(TEXT.missing.alts);
  const complete = missing.length === 0;
  const kept = !!saved && !dirty;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void readUpdateResponse<UpdateListItem[]>(fetch('/api/dashboard/site-updates', { cache: 'no-store', signal: controller.signal }))
      .then(items => {
        if (controller.signal.aborted) return;
        setQueue(items);
        setError('');
      }).catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : TEXT.queueFailed);
      });
    return () => controller.abort();
  }, [active, attempt, fetch]);

  useEffect(() => {
    if (locked && message) editorTitle.current?.focus();
  }, [locked, message]);

  useEffect(() => {
    if (editing) editorTitle.current?.focus();
  }, [editing]);

  function change(patch: Partial<UpdateContent>) {
    setContent(current => ({ ...current, ...patch }));
    setError('');
    setMessage('');
    setLanded(false);
  }

  const discardAnswer = () => confirm({
    title: TEXT.discardAsk.title, body: <p>{TEXT.discardAsk.body}</p>,
    confirmLabel: TEXT.discardAsk.confirm, cancelLabel: TEXT.discardAsk.cancel, tone: 'danger',
  });

  async function select(id: string, openEditor = true) {
    if (dirty && !await discardAnswer()) return;
    setError('');
    setMessage('');
    setLanded(false);
    if (!id) {
      setSession(n => n + 1);
      setSaved(null);
      setContent(EMPTY);
      setEditing(openEditor);
      if (!openEditor) queueTitle.current?.focus();
      return;
    }
    setDoing('load');
    try {
      const next = await readUpdateResponse<UpdateDraft>(fetch(`/api/dashboard/site-updates?id=${encodeURIComponent(id)}`));
      setSession(n => n + 1);
      setSaved(next);
      setContent(contentOf(next));
      setEditing(true);
      setQueue(current => current?.map(row => row.id === next.id
        ? { id: next.id, title: next.title, publishedAt: next.publishedAt } : row) ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : TEXT.draftFailed);
    } finally {
      setDoing(null);
    }
  }

  async function save(action: 'save' | 'publish') {
    if (busy) return;
    const name = content.title.trim() || TEXT.untitled;
    setDoing(action);
    setError('');
    setMessage('');
    setLanded(false);
    try {
      const next = await readUpdateResponse<UpdateDraft>(fetch('/api/dashboard/site-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: saved?.id ?? null, revision: saved?.revision ?? 0, ...(action === 'save' && { content }) }),
      }));
      setSaved(next);
      setContent(contentOf(next));
      setQueue(current => [{ id: next.id, title: next.title, publishedAt: next.publishedAt }, ...(current ?? []).filter(row => row.id !== next.id)]);
      setLanded(true);
      if (next.publishedAt != null) {
        setMessage(TEXT.status.published);
        notify({
          tone: 'success', title: TEXT.notice.published,
          detail: [next.title, next.major && TEXT.notice.majorDetail, sample && TEXT.notice.sampleDetail].filter(Boolean).join(' · '),
          link: sample ? undefined : { href: next.edition === 'endfield' ? '/endfield/whats-new' : '/whats-new', label: TEXT.notice.open },
        });
      } else {
        setMessage(TEXT.status.saved);
        notify({ tone: 'success', title: TEXT.notice.saved, detail: `${next.title} · ${TEXT.notice.savedDetail}` });
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : TEXT.saveFailed;
      setError(reason);
      notify({ tone: 'error', title: action === 'publish' ? TEXT.notice.notPublished : TEXT.notice.notSaved, detail: `${name} · ${reason}` });
    } finally {
      setDoing(null);
    }
  }

  async function publish() {
    if (busy || !saved || dirty || locked) return;
    const sure = await confirm({
      title: TEXT.publishAsk.title,
      body: <p><strong>{content.title}</strong>{TEXT.publishAsk.reach}{content.major && TEXT.publishAsk.major}</p>,
      confirmLabel: TEXT.publishAsk.confirm, cancelLabel: TEXT.publishAsk.cancel,
    });
    if (sure) await save('publish');
  }

  async function removeDraft() {
    if (busy || !saved || locked) return;
    const gone = saved;
    const sure = await confirm({
      title: TEXT.deleteAsk.title, body: <p><strong>{gone.title}</strong>{TEXT.deleteAsk.body}</p>,
      confirmLabel: TEXT.deleteAsk.confirm, cancelLabel: TEXT.deleteAsk.cancel, tone: 'danger',
    });
    if (!sure) return;
    setDoing('delete');
    setError('');
    setMessage('');
    try {
      await readUpdateResponse<{ deleted: string }>(fetch('/api/dashboard/site-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: gone.id, revision: gone.revision }),
      }));
      setQueue(current => current?.filter(row => row.id !== gone.id) ?? null);
      setSaved(null);
      setContent(EMPTY);
      setEditing(false);
      setLanded(false);
      setMessage(TEXT.status.deleted);
      notify({ tone: 'info', title: TEXT.notice.deleted, detail: gone.title });
      queueTitle.current?.focus();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : TEXT.deleteFailed;
      setError(reason);
      notify({ tone: 'error', title: TEXT.notice.notDeleted, detail: `${gone.title} · ${reason}` });
    } finally {
      setDoing(null);
    }
  }

  async function addImage(file: File) {
    setError('');
    try {
      const src = await fileSource(file);
      change({ images: [...content.images, { src, alt: '', device: 'all' }] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : TEXT.imageFailed);
    }
  }

  function updateImage(index: number, patch: Partial<UpdateImage>) {
    change({ images: content.images.map((image, imageIndex) => imageIndex === index ? { ...image, ...patch } : image) });
  }

  const drafts = queue?.filter(row => row.publishedAt === null) ?? [];
  const published = queue?.filter(row => row.publishedAt !== null) ?? [];

  // The cards name an announcement by its title alone: the pill beside it is drawn for the
  // eye, and the open editor says the same in words.
  function updateList(rows: UpdateListItem[]) {
    return <ul className={styles.updateList}>{rows.map(row => {
      const open = saved?.id === row.id;
      const live = row.publishedAt != null;
      return <li key={row.id}>
        <button className={`btn-bare pick-card ${styles.updateButton}`} type="button" data-admin-pick disabled={busy}
          aria-pressed={open} onClick={() => { if (!open) void select(row.id); }}>
          <span className={styles.updateGlyph} data-live={live || undefined} aria-hidden="true">{live ? LIVE_GLYPH : DOC_GLYPH}</span>
          <span className={styles.updateText}>
            <span>{row.title}</span>
            {live && <small className="hint">{formatPublishedAt(row.publishedAt)}</small>}
          </span>
          <span className={styles.updatePill} aria-hidden="true">{live ? <StatusPill tone="live">{TEXT.pill.published}</StatusPill>
            : open && dirty ? <StatusPill tone="edited">{TEXT.pill.edited}</StatusPill> : <StatusPill tone="waiting">{TEXT.pill.draft}</StatusPill>}</span>
        </button>
      </li>;
    })}</ul>;
  }

  const savingLabel = doing === 'publish' ? TEXT.publishing : TEXT.saving;
  const name = content.title.trim() || TEXT.untitled;

  return <section className={styles.workspace} aria-label={TEXT.view}>
    {error && <p role="alert" className="notice notice-danger">{error}</p>}
    {!editing && message && <p className="hint" role="status">{message}</p>}
    {queue ? <div className={styles.editorLayout}>
      <div className={styles.queue}>
        <section className={'panel ' + styles.drafts} aria-labelledby="site-update-queue-title">
          <div className={styles.queueHeader}>
            <h2 ref={queueTitle} tabIndex={-1} className="section-title" id="site-update-queue-title">{TEXT.queue}</h2>
            <IconAction label={TEXT.refresh} icon={ADMIN_ICON.refresh} disabled={busy} onClick={async () => {
              if (dirty && !await discardAnswer()) return;
              setError('');
              setMessage('');
              setAttempt(value => value + 1);
            }} />
          </div>
          <p className="hint">{TEXT.queueIntro}</p>
          <button className="ghost btn-sm" type="button" disabled={busy || (editing && !saved && !dirty)} onClick={() => void select('')}>{TEXT.newDraft}</button>
          {drafts.length ? updateList(drafts) : <p className="hint">{TEXT.noDrafts}</p>}
        </section>
        {!!published.length && <details className={'panel ' + styles.history}>
          <summary><span>{TEXT.published}</span> <span className="sub">({published.length})</span></summary>
          {updateList(published)}
        </details>}
      </div>
      {editing ? <div className={styles.stage} data-admin-entry>
        <form id={formId} className={'panel ' + styles.editor} onSubmit={event => { event.preventDefault(); if (dirty && complete && !locked) void save('save'); }}>
          <div className={styles.editorHeading}>
            <div className={styles.editorTitle}>
              <h2 ref={editorTitle} tabIndex={-1} className="section-title">{locked ? TEXT.heading.published : saved ? TEXT.heading.edit : TEXT.heading.fresh}</h2>
              {locked ? <StatusPill tone="live">{TEXT.pill.published}</StatusPill>
                : !saved ? <StatusPill tone="muted">{TEXT.pill.fresh}</StatusPill>
                : dirty ? <StatusPill tone="edited">{TEXT.pill.edited}</StatusPill> : <StatusPill tone="waiting">{TEXT.pill.draft}</StatusPill>}
            </div>
            <div className={styles.row}>
              <IconAction label={TEXT.reload} icon={ADMIN_ICON.restore} disabled={busy || !saved || locked} onClick={() => { if (saved) void select(saved.id); }} />
              <IconAction label={TEXT.remove} icon={ADMIN_ICON.remove} danger edge disabled={busy || !saved || locked} onClick={() => void removeDraft()} />
              <XButton label={TEXT.close} disabled={busy} onClick={() => void select('', false)} />
            </div>
          </div>
          <StepTrack label={TEXT.track} steps={standSteps(missing, kept, saved?.publishedAt ?? null)} subject={session} />
          <fieldset className={styles.fields} disabled={busy || locked}>
            <UpdateEdition value={content.edition} onChange={edition => change({ edition })} />
            <label><span className={styles.fieldLabel}>{TEXT.title}<small className="hint">{content.title.length} / {UPDATE_TITLE_LENGTH}</small></span>
              <input type="text" value={content.title} onChange={event => change({ title: event.target.value })} maxLength={UPDATE_TITLE_LENGTH} required /></label>
            <label><span className={styles.fieldLabel}>{TEXT.notes}<small className="hint">{content.body.length} / {UPDATE_BODY_LENGTH}</small></span>
              <textarea rows={7} aria-describedby="site-update-notes-help" value={content.body} onChange={event => change({ body: event.target.value })} maxLength={UPDATE_BODY_LENGTH} required /></label>
            <p id="site-update-notes-help" className="hint">{TEXT.notesHelp}</p>
            <label className="check"><input type="checkbox" checked={content.major} onChange={event => change({ major: event.target.checked })} />{TEXT.major}</label>
            {content.images.map((image, index) => <div key={index} className={styles.image}>
              <div className={styles.row}><strong>{TEXT.image(index + 1)}</strong>
                <XButton label={TEXT.removeImage(index + 1)} onClick={() => change({ images: content.images.filter((_, i) => i !== index) })} />
              </div>
              <ContentImg className={styles.imageThumb} src={image.src} alt="" />
              <label>{TEXT.imageAlt}<input type="text" aria-label={TEXT.imageAltName(index + 1)} value={image.alt} maxLength={180} required
                onChange={event => updateImage(index, { alt: event.target.value })} /></label>
              <StyledSelect label={TEXT.imageDevice(index + 1)} value={image.device} options={DEVICES}
                onChange={device => updateImage(index, { device: device as UpdateImage['device'] })} />
            </div>)}
            {content.images.length < UPDATE_IMAGE_COUNT && <label>{TEXT.addImage}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void addImage(file);
              }} />
            </label>}
          </fieldset>
          <SaveBar inline dirty={dirty} saving={doing === 'save' || doing === 'publish'} saved={landed || locked}
            subject={locked || complete ? name : TEXT.addToSave(missing.join(', '))}
            saveLabel={TEXT.save} savingLabel={savingLabel} discardLabel={TEXT.discard}
            savedLabel={locked ? TEXT.publishedBar : TEXT.savedBar} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle}
            onDiscard={() => { setContent(saved ? contentOf(saved) : EMPTY); setError(''); setMessage(''); setLanded(false); }}
            action={<>
              <button className="primary btn-sm" type="submit" disabled={!complete || !dirty || busy || locked}>{doing === 'save' ? TEXT.saving : TEXT.save}</button>
              <button className="primary btn-sm" type="button" disabled={busy || !kept || locked} onClick={() => void publish()}>{doing === 'publish' ? TEXT.publishing : TEXT.publish}</button>
            </>} />
          {locked && <div className={styles.row}>
            <button className="ghost btn-sm" type="button" onClick={() => setTranslating(true)}>Translations</button>
          </div>}
          <span className="visually-hidden" role="status">{message}</span>
        </form>
        <section className={'panel ' + styles.reader} aria-label={TEXT.readerRegion}>
          <div className={styles.readerHead}>
            <span className="label-tag">{TEXT.reader}</span>
            <button className="ghost btn-sm" type="button" disabled={!content.title.trim() || busy} onClick={() => setPreviewing(true)}>{TEXT.preview}</button>
          </div>
          <article className={styles.readerCard}>
            <p className={styles.readerMeta}>
              <span>{locked ? formatPublishedAt(saved?.publishedAt ?? null) : TEXT.notPublished}</span>
              {content.major && <StatusPill tone="edited">{TEXT.majorPill}</StatusPill>}
            </p>
            <strong className={styles.readerTitle} data-empty={!content.title.trim() || undefined}>{name}</strong>
            {content.body.trim() || content.images.length ? <SiteUpdateContent content={content} preview /> : <p className="hint">{TEXT.readerEmpty}</p>}
          </article>
        </section>
      </div> : <section className={'panel ' + styles.emptyEditor} aria-label={TEXT.detailsRegion}>
        <EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState>
      </section>}
    </div> : error ? <button className="ghost btn-sm" type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>{TEXT.retry}</button>
      : <div className={styles.editorLayout}>
        <div className={'panel ' + styles.drafts}>
          <span className="visually-hidden" role="status">{TEXT.loading}</span>
          <Skeleton height={22} width="55%" />
          <Skeleton height={48} />
          <Skeleton height={48} />
        </div>
        <div className={'panel ' + styles.emptyEditor}><Skeleton height={180} /></div>
      </div>}
    {translating && saved && <AnnouncementTranslations update={saved} onClose={() => setTranslating(false)} />}
    {previewing && <ImportDialog title={content.title} onClose={() => setPreviewing(false)}>
      <SiteUpdateContent content={content} preview />
    </ImportDialog>}
  </section>;
}
