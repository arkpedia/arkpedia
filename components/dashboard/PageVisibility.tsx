import { useCallback, useEffect, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { EDITION_NAME, type Edition } from '@/lib/edition/editions';
import { pageEdition } from '@/lib/edition/routes';
import StyledSelect from '@/components/ui/StyledSelect';
import { defaultPageVisibility, isGatedPage, isManagedPage, managedPages, pageIsListed, validPageVisibility, visibilityId, type PageVisibilitySetting, type VisibilityMode } from '@/lib/page-visibility/settings';
import { defaultNavigation } from '@/lib/nav/navigationSettings';
import {
  dashboardErrorMessage,
  formatLocalTimePreview,
  publicSiteOrigin,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import { EmptyState, SaveBar, Skeleton, StatusPill, StepTrack, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import NavPageIcon from './admin/NavPageIcon';
import styles from './PageVisibility.module.css';

const TEXT = {
  listedNow: 'Listed now',
  unlistedNow: 'Unlisted now',
  listedMeans: 'In the menus, the search and the sitemap.',
  unlistedMeans: 'Opens by direct link only.',
  gatedMeans: 'Unavailable to readers, including by direct link. Choose Listed to open this planner.',
  edition: 'Game',
  open: 'Open page',
  listing: 'Listing',
  showAt: 'Show at (UTC)',
  hideAt: 'Hide at (UTC)',
  scheduleHelp: 'Set either time or both.',
  scheduleInvalid: 'Enter a show or hide time. When both are set, show must come first.',
  schedule: 'Schedule',
  hidden: 'Hidden',
  listed: 'Listed',
  hiddenAgain: 'Hidden again',
  untilThen: 'Until then',
  noEnd: 'No end set',
  save: 'Save visibility',
  saving: 'Saving…',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  discard: 'Discard edits',
  reload: 'Reload settings',
  savedLine: 'Page visibility saved.',
  savedUnconfirmed: 'Page visibility saved. Live page refresh could not be confirmed; it will update on the next scheduled refresh.',
  saveFailed: 'Page visibility could not be saved.',
  reloaded: 'Reloaded latest settings.',
  reloadFailed: 'Could not reload this page’s visibility settings.',
  heading: 'Unlisted pages',
  intro: 'Manage planner access and unlisted pages by game.',
  loading: 'Loading page visibility…',
  unavailable: 'Page visibility is unavailable.',
  retry: 'Retry',
  emptyTitle: 'No unlisted or scheduled pages.',
  emptyBody: 'Select any page in Menu layout to unlist or schedule it.',
  noticeListed: (title: string) => `${title} is listed`,
  noticeUnlisted: (title: string) => `${title} is unlisted`,
  noticeScheduled: (title: string) => `${title}: schedule saved`,
  noticeFailed: (title: string) => `${title}: visibility not saved`,
  noticeUnconfirmed: 'The live page refresh could not be confirmed; it updates on the next scheduled refresh.',
} as const;

const when = (time: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(time));

/** A scheduled page's course, with where it stands now: hidden, listed, hidden again. */
function scheduleSteps(setting: PageVisibilitySetting, now: number): TrackStep[] {
  const { showAt, hideAt } = setting;
  const shown = showAt === null || now >= showAt;
  const over = hideAt !== null && now >= hideAt;
  const steps: TrackStep[] = [];
  if (showAt !== null) steps.push({ label: TEXT.hidden, note: TEXT.untilThen, state: shown ? 'done' : 'waiting' });
  steps.push({ label: TEXT.listed, note: showAt === null ? undefined : <time dateTime={new Date(showAt).toISOString()}>{when(showAt)}</time>,
    state: over ? 'done' : shown ? 'current' : 'todo' });
  steps.push({ label: TEXT.hiddenAgain, note: hideAt === null ? TEXT.noEnd : <time dateTime={new Date(hideAt).toISOString()}>{when(hideAt)}</time>,
    state: over ? 'current' : 'todo' });
  return steps;
}

export const PAGE_VISIBILITY_SAVED_EVENT = 'arkpedia:page-visibility-saved';

const editions = [
  { value: 'arknights', label: EDITION_NAME.arknights },
  { value: 'endfield', label: EDITION_NAME.endfield },
] as const;

const modes: { value: VisibilityMode; label: string }[] = [
  { value: 'unlisted', label: 'Unlisted' },
  { value: 'listed', label: 'Listed' },
  { value: 'scheduled', label: 'Scheduled' },
];
const utcInput = (value: number | null) => value === null ? '' : new Date(value).toISOString().slice(0, 16);
const utcTime = (value: string) => value ? Date.parse(`${value}Z`) : null;

type PageVisibilityResponse = PageVisibilitySetting & { refreshed?: boolean; error?: string };

function PageVisibilityRow({
  initial,
  reloadRow,
  sample,
  embedded,
  onSaved,
  onDirtyChange,
}: {
  initial: PageVisibilitySetting;
  reloadRow: (id: PageVisibilitySetting['id']) => Promise<PageVisibilitySetting | null>;
  sample: boolean;
  embedded: boolean;
  onSaved: (setting: PageVisibilitySetting) => void;
  onDirtyChange?: (id: PageVisibilitySetting['id'], dirty: boolean) => void;
}) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const [saved, setSaved] = useState(initial);
  // Set by a save the server accepted and cleared by the next edit: the bar's "Saved".
  const [landed, setLanded] = useState(false);
  const [mode, setMode] = useState(saved.mode);
  const [show, setShow] = useState(utcInput(saved.showAt));
  const [hide, setHide] = useState(utcInput(saved.hideAt));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const [now, setNow] = useState(Date.now);
  const id = saved.id;
  const page = isManagedPage(id) ? managedPages[id] : {
    href: id, title: defaultNavigation.items.find(item => visibilityId(item.href) === id)?.label ?? id,
  };
  const draft = {
    ...saved, mode,
    showAt: mode === 'scheduled' ? utcTime(show) : null,
    hideAt: mode === 'scheduled' ? utcTime(hide) : null,
  };
  const valid = validPageVisibility(draft);
  const dirty = draft.mode !== saved.mode || draft.showAt !== saved.showAt || draft.hideAt !== saved.hideAt;

  // Sync row state when initial setting updates externally (e.g., from another sub-tab) and this row has no local edits.
  useEffect(() => {
    if (initial.revision !== saved.revision && !dirty) {
      setSaved(initial);
      setMode(initial.mode);
      setShow(utcInput(initial.showAt));
      setHide(utcInput(initial.hideAt));
      setConflict(false);
    }
  }, [initial, saved.revision, dirty]);

  useEffect(() => {
    onDirtyChange?.(id, dirty);
    return () => onDirtyChange?.(id, false);
  }, [id, dirty, onDirtyChange]);

  useEffect(() => {
    const next = [saved.showAt, saved.hideAt].find(time => time !== null && time > now);
    if (next == null) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, next - now));
    return () => window.clearTimeout(timer);
  }, [now, saved]);

  function discard() {
    setMode(saved.mode);
    setShow(utcInput(saved.showAt));
    setHide(utcInput(saved.hideAt));
    setConflict(false);
    setLanded(false);
    setNotice('');
  }

  async function reloadThisRow() {
    setBusy(true);
    setNotice('');
    try {
      const fresh = await reloadRow(id);
      if (!fresh) {
        setNotice(TEXT.reloadFailed);
        return;
      }
      setSaved(fresh);
      setMode(fresh.mode);
      setShow(utcInput(fresh.showAt));
      setHide(utcInput(fresh.hideAt));
      setConflict(false);
      setNow(Date.now());
      setLanded(false);
      setNotice(TEXT.reloaded);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setNotice('');
    try {
      const response = await request('/api/dashboard/page-visibility', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
      });
      const result = await readDashboardJson<PageVisibilityResponse>(response);
      if (!response.ok || !result || !('id' in result)) {
        setConflict(response.status === 409);
        throw new Error(dashboardErrorMessage(response, result, TEXT.saveFailed));
      }
      const nextSaved: PageVisibilitySetting = {
        id: result.id,
        mode: result.mode,
        showAt: result.showAt,
        hideAt: result.hideAt,
        revision: result.revision,
      };
      setSaved(nextSaved);
      onSaved(nextSaved);
      setMode(nextSaved.mode);
      setShow(utcInput(nextSaved.showAt));
      setHide(utcInput(nextSaved.hideAt));
      setConflict(false);
      const at = Date.now();
      setNow(at);
      setLanded(true);
      setNotice(result.refreshed === false ? TEXT.savedUnconfirmed : TEXT.savedLine);
      // Said from the setting the server returned, not from what was asked for.
      notify({
        tone: 'success',
        title: nextSaved.mode === 'scheduled' ? TEXT.noticeScheduled(page.title)
          : pageIsListed(nextSaved, at) ? TEXT.noticeListed(page.title) : TEXT.noticeUnlisted(page.title),
        detail: result.refreshed === false ? TEXT.noticeUnconfirmed : undefined,
        link: isGatedPage(id) && !pageIsListed(nextSaved, at) ? undefined
          : { href: publicSiteOrigin(sample) + page.href, label: TEXT.open },
      });
      window.dispatchEvent(new CustomEvent<PageVisibilitySetting>(PAGE_VISIBILITY_SAVED_EVENT, { detail: nextSaved }));
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      const reason = error instanceof Error && error.message || TEXT.saveFailed;
      setNotice(reason);
      notify({ tone: 'error', title: TEXT.noticeFailed(page.title), detail: reason });
    } finally {
      setBusy(false);
    }
  }

  const showPreview = show ? formatLocalTimePreview(show) : null;
  const hidePreview = hide ? formatLocalTimePreview(hide) : null;

  const listed = pageIsListed(saved, now);
  const closed = !listed && isGatedPage(id);
  const change = () => { setLanded(false); setNotice(''); };

  return <form aria-label={page.title} className={embedded ? styles.inline : `panel ${styles.card}`} data-admin-entry={embedded ? undefined : ''} onSubmit={event => {
    event.preventDefault();
    if (valid && dirty && !busy && !conflict) void save();
  }}>
    <div className={styles.page}>
      {!embedded && <NavPageIcon href={page.href} className={styles.icon} />}
      <div className={styles.identity}>
        {!embedded && <h3 className="entity-title entity-title-xs">{page.title}</h3>}
        <code>{page.href}</code>
      </div>
      <StatusPill tone={listed ? 'live' : 'muted'}>{listed ? TEXT.listedNow : TEXT.unlistedNow}</StatusPill>
      {!closed && <a className="ghost btn-sm" href={publicSiteOrigin(sample) + page.href} target="_blank" rel="noreferrer"
        aria-label={`Open ${page.title}`}>{TEXT.open} <ExternalLinkIcon /></a>}
    </div>
    <p className={`sub ${styles.means}`}>{listed ? TEXT.listedMeans : closed ? TEXT.gatedMeans : TEXT.unlistedMeans}</p>
    {saved.mode === 'scheduled' && <StepTrack label={TEXT.schedule} steps={scheduleSteps(saved, now)} subject={page.href} />}
    <fieldset disabled={busy} className={styles.fields}>
      <label className={styles.listing}>{TEXT.listing}<StyledSelect label={TEXT.listing} value={mode} options={modes}
        onChange={value => { setMode(value as VisibilityMode); change(); }} /></label>
      {mode === 'scheduled' && <div className={styles.schedule}>
        <label>
          {TEXT.showAt}
          <input className="datetime-input" type="datetime-local" value={show} onChange={event => {
            setShow(event.target.value); change();
          }} />
          {showPreview && <span className={`sub ${styles.timePreview}`}>{showPreview}</span>}
        </label>
        <label>
          {TEXT.hideAt}
          <input className="datetime-input" type="datetime-local" value={hide} onChange={event => {
            setHide(event.target.value); change();
          }} />
          {hidePreview && <span className={`sub ${styles.timePreview}`}>{hidePreview}</span>}
        </label>
        <small className="sub">{valid ? TEXT.scheduleHelp : TEXT.scheduleInvalid}</small>
      </div>}
    </fieldset>
    <SaveBar inline dirty={dirty} saving={busy} saved={landed} subject={page.title} saveLabel={TEXT.save} savingLabel={TEXT.saving}
      savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle} discardLabel={TEXT.discard} onDiscard={discard} disabled={!valid || conflict}
      action={conflict ? <button type="button" className="primary btn-sm" onClick={() => void reloadThisRow()}>{TEXT.reload}</button> : undefined} />
    <span className={landed && notice === TEXT.savedLine ? 'visually-hidden' : styles.feedback} role="status">{notice}</span>
  </form>;
}

export default function PageVisibility({
  href,
  sample = false,
  onDirtyChange,
}: {
  href?: string;
  sample?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const request = useDashboardRequest();
  const [settings, setSettings] = useState<PageVisibilitySetting[] | null>(null);
  const [edition, setEdition] = useState<Edition>('arknights');
  const [unlistedIds, setUnlistedIds] = useState<PageVisibilitySetting['id'][]>([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
  const reload = () => { setSettings(null); setError(''); setAttempt(value => value + 1); };

  const anyDirty = Object.values(dirtyIds).some(Boolean);
  useUnsavedChangesGuard(anyDirty);

  useEffect(() => {
    onDirtyChange?.(anyDirty);
  }, [anyDirty, onDirtyChange]);

  const handleRowDirty = useCallback((id: PageVisibilitySetting['id'], dirty: boolean) => {
    setDirtyIds(current => {
      if (Boolean(current[id]) === dirty) return current;
      return { ...current, [id]: dirty };
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request('/api/dashboard/page-visibility', { cache: 'no-store', signal: controller.signal });
        const body = await readDashboardJson<PageVisibilitySetting[]>(response);
        if (!response.ok || !Array.isArray(body)) {
          throw new Error(dashboardErrorMessage(response, body, TEXT.unavailable));
        }
        if (!controller.signal.aborted) {
          setSettings(body);
          setUnlistedIds(body.filter(row => row.mode !== 'listed').map(row => row.id));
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

  const updateSetting = useCallback((setting: PageVisibilitySetting) => {
    setSettings(current => current && (current.some(row => row.id === setting.id)
      ? current.map(row => row.id === setting.id ? setting : row)
      : [...current, setting]));
    if (setting.mode !== 'listed') {
      setUnlistedIds(current => current.includes(setting.id) ? current : [...current, setting.id]);
    }
  }, []);

  // Keep embedded PageVisibility and Unlisted pages in sync when saved in another view.
  useEffect(() => {
    function onSavedEvent(event: Event) {
      const detail = (event as CustomEvent<PageVisibilitySetting>).detail;
      if (detail && typeof detail === 'object' && 'id' in detail) {
        updateSetting(detail);
      }
    }
    window.addEventListener(PAGE_VISIBILITY_SAVED_EVENT, onSavedEvent);
    return () => window.removeEventListener(PAGE_VISIBILITY_SAVED_EVENT, onSavedEvent);
  }, [updateSetting]);

  const reloadRow = useCallback(async (id: PageVisibilitySetting['id']): Promise<PageVisibilitySetting | null> => {
    try {
      const response = await request('/api/dashboard/page-visibility', { cache: 'no-store' });
      const body = await readDashboardJson<PageVisibilitySetting[]>(response);
      if (!response.ok || !Array.isArray(body)) return null;
      const fresh = body.find(row => row.id === id) ?? defaultPageVisibility(id);
      updateSetting(fresh);
      return fresh;
    } catch {
      return null;
    }
  }, [request, updateSetting]);

  const renderRow = (setting: PageVisibilitySetting) => <PageVisibilityRow
    key={setting.id}
    initial={setting}
    reloadRow={reloadRow}
    sample={sample}
    embedded={!!href}
    onSaved={updateSetting}
    onDirtyChange={handleRowDirty}
  />;

  return <section aria-label="Page visibility" className={href ? undefined : styles.list}>
    {!href && <div className={styles.heading}>
      <h2 className="section-title">{TEXT.heading}</h2>
      <p className="sub">{TEXT.intro}</p>
      <SegmentedControl label={TEXT.edition} options={editions} value={edition} onChange={setEdition} />
    </div>}
    {error ? <p role="alert">{error} <button type="button" className="ghost btn-sm" onClick={reload}>{TEXT.retry}</button></p>
      : settings === null ? <><p role="status" className="visually-hidden">{TEXT.loading}</p><Skeleton height={href ? 150 : 190} /></>
      : href ? renderRow(settings.find(row => row.id === visibilityId(href)) ?? defaultPageVisibility(visibilityId(href)))
      : editions.map(({ value }) => {
        // Keep active planners editable here, including after a reload. They have no Menu layout entry.
        // Both panels stay mounted so switching games preserves unsaved schedule edits.
        const rows = settings.filter(({ id }) => (isGatedPage(id) || unlistedIds.includes(id))
          && pageEdition(isManagedPage(id) ? managedPages[id].href : id) === value)
          .sort((a, b) => Number(isGatedPage(b.id)) - Number(isGatedPage(a.id)));
        return <div key={value} hidden={edition !== value}>
          {rows.length ? <div className={styles.cards}>{rows.map(renderRow)}</div>
            : <div className="panel"><EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState></div>}
        </div>;
      })}
  </section>;
}
