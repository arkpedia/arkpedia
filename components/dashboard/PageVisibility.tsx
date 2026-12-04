import { useCallback, useEffect, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import StyledSelect from '@/components/ui/StyledSelect';
import { defaultPageVisibility, isManagedPage, managedPages, pageIsListed, validPageVisibility, visibilityId, type PageVisibilitySetting, type VisibilityMode } from '@/lib/page-visibility/settings';
import { defaultNavigation } from '@/lib/nav/navigationSettings';
import {
  dashboardErrorMessage,
  formatLocalTimePreview,
  publicSiteOrigin,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import styles from './PageVisibility.module.css';

export const PAGE_VISIBILITY_SAVED_EVENT = 'arkpedia:page-visibility-saved';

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
  const [saved, setSaved] = useState(initial);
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
    setNotice('');
  }

  async function reloadThisRow() {
    setBusy(true);
    setNotice('');
    try {
      const fresh = await reloadRow(id);
      if (!fresh) {
        setNotice('Could not reload this page’s visibility settings.');
        return;
      }
      setSaved(fresh);
      setMode(fresh.mode);
      setShow(utcInput(fresh.showAt));
      setHide(utcInput(fresh.hideAt));
      setConflict(false);
      setNow(Date.now());
      setNotice('Reloaded latest settings.');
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
        throw new Error(dashboardErrorMessage(response, result, 'Page visibility could not be saved.'));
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
      setNow(Date.now());
      setNotice(
        result.refreshed === false
          ? 'Page visibility saved. Live page refresh could not be confirmed; it will update on the next scheduled refresh.'
          : 'Page visibility saved.',
      );
      window.dispatchEvent(new CustomEvent<PageVisibilitySetting>(PAGE_VISIBILITY_SAVED_EVENT, { detail: nextSaved }));
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      setNotice(error instanceof Error && error.message || 'Page visibility could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const showPreview = show ? formatLocalTimePreview(show) : null;
  const hidePreview = hide ? formatLocalTimePreview(hide) : null;

  return <form aria-label={page.title} className={embedded ? styles.inline : styles.row} onSubmit={event => {
    event.preventDefault();
    if (valid && dirty && !busy && !conflict) void save();
  }}>
    <div className={styles.page}>
      <div className={styles.identity}>
        {!embedded && <h3 className="entity-title entity-title-xs">{page.title}</h3>}
        <div className={styles.meta}>
          <code>{page.href}</code>
          <span>{pageIsListed(saved, now) ? 'Listed now' : 'Unlisted now'}</span>
        </div>
      </div>
      <a className="ghost btn-sm" href={publicSiteOrigin(sample) + page.href} target="_blank" rel="noreferrer"
        aria-label={`Open ${page.title}`}>Open page <ExternalLinkIcon /></a>
    </div>
    <fieldset disabled={busy} className={styles.fields}>
      <div className={styles.listing}>
        <label>{embedded ? 'Listing' : <span className="visually-hidden">Listing</span>}<StyledSelect label="Listing" value={mode} options={modes}
          onChange={value => { setMode(value as VisibilityMode); setNotice(''); }} /></label>
        {dirty && !conflict && (
          <button type="button" className="ghost btn-sm" onClick={discard}>Discard edits</button>
        )}
        <button type="submit" className="primary btn-sm" disabled={!valid || !dirty || conflict}>Save visibility</button>
        {conflict && <button type="button" className="ghost btn-sm" onClick={() => void reloadThisRow()}>Reload settings</button>}
      </div>
      {mode === 'scheduled' && <div className={styles.schedule}>
        <label>
          Show at (UTC)
          <input className="datetime-input" type="datetime-local" value={show} onChange={event => {
            setShow(event.target.value); setNotice('');
          }} />
          {showPreview && <span className={`sub ${styles.timePreview}`}>{showPreview}</span>}
        </label>
        <label>
          Hide at (UTC)
          <input className="datetime-input" type="datetime-local" value={hide} onChange={event => {
            setHide(event.target.value); setNotice('');
          }} />
          {hidePreview && <span className={`sub ${styles.timePreview}`}>{hidePreview}</span>}
        </label>
        <small className="sub">
          {valid ? 'Set either time or both.' : 'Enter a show or hide time. When both are set, show must come first.'}
        </small>
      </div>}
    </fieldset>
    <span className={styles.feedback} role="status">{notice}</span>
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
          throw new Error(dashboardErrorMessage(response, body, 'Page visibility is unavailable.'));
        }
        if (!controller.signal.aborted) {
          setSettings(body);
          setUnlistedIds(body.filter(row => row.mode !== 'listed').map(row => row.id));
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message || 'Page visibility is unavailable.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, request]);

  const updateSetting = useCallback((setting: PageVisibilitySetting) => {
    setSettings(current => current && [...current.filter(row => row.id !== setting.id), setting]
      .sort((a, b) => a.id.localeCompare(b.id)));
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

  const rows = settings === null ? null : href ? [settings.find(row => row.id === visibilityId(href)) ?? defaultPageVisibility(visibilityId(href))]
    : settings.filter(row => unlistedIds.includes(row.id));

  return <section aria-label="Page visibility" className={href ? undefined : `panel ${styles.panel}`}>
    {!href && <div className={styles.heading}>
      <h2 className="section-title">Unlisted pages</h2>
      <p className="sub">Unlisted pages are available by direct link. To unlist a listed page, select it in Menu layout.</p>
    </div>}
    {error ? <p role="alert">{error} <button type="button" className="ghost btn-sm" onClick={reload}>Retry</button></p>
      : rows === null ? <p role="status">Loading page visibility…</p>
      : !rows.length ? <p className="sub">No unlisted or scheduled pages. Select any page in Menu layout to unlist or schedule it.</p>
      : rows.map(setting => <PageVisibilityRow
          key={setting.id}
          initial={setting}
          reloadRow={reloadRow}
          sample={sample}
          embedded={!!href}
          onSaved={updateSetting}
          onDirtyChange={handleRowDirty}
        />)}
  </section>;
}
