import { useEffect, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import StyledSelect from '@/components/ui/StyledSelect';
import { defaultPageVisibility, isManagedPage, managedPages, pageIsListed, validPageVisibility, visibilityId, type PageVisibilitySetting, type VisibilityMode } from '@/lib/page-visibility/settings';
import { defaultNavigation } from '@/lib/nav/navigationSettings';
import { LIVE_ORIGIN, PREVIEW_ORIGIN } from '@/lib/release-queue/types';
import { useDashboardRequest } from './DashboardRequest';
import styles from './PageVisibility.module.css';

const modes: { value: VisibilityMode; label: string }[] = [
  { value: 'unlisted', label: 'Unlisted' },
  { value: 'listed', label: 'Listed' },
  { value: 'scheduled', label: 'Scheduled' },
];
const utcInput = (value: number | null) => value === null ? '' : new Date(value).toISOString().slice(0, 16);
const utcTime = (value: string) => value ? Date.parse(`${value}Z`) : null;

function PageVisibilityRow({ initial, reload, sample, embedded, onSaved }: {
  initial: PageVisibilitySetting; reload: () => void; sample: boolean; embedded: boolean;
  onSaved: (setting: PageVisibilitySetting) => void;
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

  useEffect(() => {
    const next = [saved.showAt, saved.hideAt].find(time => time !== null && time > now);
    if (next == null) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, next - now));
    return () => window.clearTimeout(timer);
  }, [now, saved]);

  async function save() {
    setBusy(true);
    setNotice('');
    try {
      const response = await request('/api/dashboard/page-visibility', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        throw new Error(result.error);
      }
      setSaved(result);
      onSaved(result);
      setShow(utcInput(result.showAt));
      setHide(utcInput(result.hideAt));
      setNow(Date.now());
      setNotice('Page visibility saved.');
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      setNotice(error instanceof Error && error.message || 'Page visibility could not be saved.');
    } finally {
      setBusy(false);
    }
  }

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
      <a className="ghost btn-sm" href={(sample ? PREVIEW_ORIGIN : LIVE_ORIGIN) + page.href} target="_blank" rel="noreferrer"
        aria-label={`Open ${page.title}`}>Open page <ExternalLinkIcon /></a>
    </div>
    <fieldset disabled={busy} className={styles.fields}>
      <div className={styles.listing}>
        <label>{embedded ? 'Listing' : <span className="visually-hidden">Listing</span>}<StyledSelect label="Listing" value={mode} options={modes}
          onChange={value => { setMode(value as VisibilityMode); setNotice(''); }} /></label>
        <button className="primary btn-sm" disabled={!valid || !dirty || conflict}>Save visibility</button>
        {conflict && <button type="button" className="ghost btn-sm" onClick={reload}>Reload settings</button>}
      </div>
      {mode === 'scheduled' && <div className={styles.schedule}>
        <label>Show at (UTC)<input className="datetime-input" type="datetime-local" value={show} onChange={event => {
          setShow(event.target.value); setNotice('');
        }} /></label>
        <label>Hide at (UTC)<input className="datetime-input" type="datetime-local" value={hide} onChange={event => {
          setHide(event.target.value); setNotice('');
        }} /></label>
        <small className="sub">
          {valid ? 'Set either time or both.' : 'Enter a show or hide time. When both are set, show must come first.'}
        </small>
      </div>}
    </fieldset>
    <span className={styles.feedback} role="status">{notice}</span>
  </form>;
}

export default function PageVisibility({ href, sample = false }: { href?: string; sample?: boolean }) {
  const request = useDashboardRequest();
  const [settings, setSettings] = useState<PageVisibilitySetting[] | null>(null);
  const [unlistedIds, setUnlistedIds] = useState<PageVisibilitySetting['id'][]>([]);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const reload = () => { setSettings(null); setError(false); setAttempt(value => value + 1); };
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request('/api/dashboard/page-visibility', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const rows: PageVisibilitySetting[] = await response.json();
        if (!controller.signal.aborted) {
          setSettings(rows);
          setUnlistedIds(rows.filter(row => row.mode !== 'listed').map(row => row.id));
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, request]);

  const rows = settings === null ? null : href ? [settings.find(row => row.id === visibilityId(href)) ?? defaultPageVisibility(visibilityId(href))]
    : settings.filter(row => unlistedIds.includes(row.id));

  function updateSetting(setting: PageVisibilitySetting) {
    setSettings(current => current && [...current.filter(row => row.id !== setting.id), setting]
      .sort((a, b) => a.id.localeCompare(b.id)));
  }

  return <section aria-label="Page visibility" className={href ? undefined : `panel ${styles.panel}`}>
    {!href && <div className={styles.heading}>
      <h2 className="section-title">Unlisted pages</h2>
      <p className="sub">Unlisted pages are available by direct link.</p>
    </div>}
    {error ? <p role="alert">Page visibility is unavailable. <button type="button" className="ghost btn-sm" onClick={reload}>Retry</button></p>
      : rows === null ? <p role="status">Loading page visibility…</p>
      : !rows.length ? <p className="sub">No unlisted or scheduled pages.</p>
      : rows.map(setting => <PageVisibilityRow key={setting.id} initial={setting} reload={reload} sample={sample} embedded={!!href} onSaved={updateSetting} />)}
  </section>;
}
