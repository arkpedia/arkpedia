import { useCallback, useEffect, useState } from 'react';
import TransportIcon from '@/components/music/TransportIcons';
import StyledSelect from '@/components/ui/StyledSelect';
import { completeNavigation, defaultNavigation, validNavigation, type NavigationSettings } from '@/lib/nav/navigationSettings';
import { visibilityId, type PageVisibilitySetting } from '@/lib/page-visibility/settings';
import {
  dashboardErrorMessage,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import PageVisibility, { PAGE_VISIBILITY_SAVED_EVENT } from './PageVisibility';
import { useConfirm } from './admin/ConfirmDialog';
import styles from './NavigationEditor.module.css';

function move<T>(list: T[], index: number, next: number) {
  const items = [...list];
  [items[index], items[next]] = [items[next], items[index]];
  return items;
}

export default function NavigationEditor({ sample }: { sample: boolean }) {
  const request = useDashboardRequest();
  const [saved, setSaved] = useState<NavigationSettings | null>(null);
  const [draft, setDraft] = useState(defaultNavigation);
  const [group, setGroup] = useState(defaultNavigation.groups[0].id);
  const [href, setHref] = useState('');
  const [query, setQuery] = useState('');
  const [visibilityMap, setVisibilityMap] = useState<Record<string, PageVisibilitySetting>>({});
  const [visibilityDirty, setVisibilityDirty] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dashboard/navigation', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await readDashboardJson<NavigationSettings>(response);
      if (!response.ok || !data || !('layout' in data)) {
        throw new Error(dashboardErrorMessage(response, data, 'Navigation settings could not be loaded.'));
      }
      if (controller.signal.aborted) return;
      setSaved(data);
      setDraft(completeNavigation(data.layout));
      setConflict(false);
    }).catch(err => {
      if (!controller.signal.aborted) {
        setNotice(err instanceof Error && err.message || 'Navigation settings could not be loaded.');
      }
    });
    return () => controller.abort();
  }, [attempt, request]);

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dashboard/page-visibility', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const rows = await readDashboardJson<PageVisibilitySetting[]>(response);
        if (!response.ok || !Array.isArray(rows) || controller.signal.aborted) return;
        const map: Record<string, PageVisibilitySetting> = {};
        for (const row of rows) map[row.id] = row;
        setVisibilityMap(map);
      })
      .catch(() => { /* badges are optional if visibility API fails */ });
    return () => controller.abort();
  }, [attempt, request]);

  useEffect(() => {
    function onVisibilitySaved(event: Event) {
      const detail = (event as CustomEvent<PageVisibilitySetting>).detail;
      if (detail && typeof detail === 'object' && 'id' in detail) {
        setVisibilityMap(current => ({ ...current, [detail.id]: detail }));
      }
    }
    window.addEventListener(PAGE_VISIBILITY_SAVED_EVENT, onVisibilitySaved);
    return () => window.removeEventListener(PAGE_VISIBILITY_SAVED_EVENT, onVisibilitySaved);
  }, []);

  const changed = saved ? JSON.stringify(draft) !== JSON.stringify(saved.layout) : false;
  useUnsavedChangesGuard(changed || visibilityDirty);

  const confirm = useConfirm();
  const confirmVisibilitySwitch = useCallback(async (): Promise<boolean> => {
    if (!visibilityDirty) return true;
    return confirm({ title: 'Discard page visibility changes?', body: <p>This page’s visibility changes have not been saved. Switching pages discards them.</p>, confirmLabel: 'Discard and switch', cancelLabel: 'Keep editing', tone: 'danger' });
  }, [visibilityDirty, confirm]);

  function reload() {
    setNotice('');
    setSaved(null);
    setAttempt(value => value + 1);
  }

  async function save() {
    if (!saved) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await request('/api/dashboard/navigation', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout: draft, revision: saved.revision }),
      });
      const result = await readDashboardJson<NavigationSettings & { error?: string }>(response);
      if (!response.ok || !result || !('layout' in result)) {
        setConflict(response.status === 409);
        throw new Error(dashboardErrorMessage(response, result, 'Navigation could not be saved.'));
      }
      setSaved(result);
      setDraft(completeNavigation(result.layout));
      setConflict(false);
      setNotice('Navigation saved.');
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Navigation could not be saved.');
    } finally { setBusy(false); }
  }

  if (!saved) return notice ? <p role="alert">{notice} <button type="button" className="ghost btn-sm" onClick={reload}>Retry</button></p>
    : <p role="status">Loading navigation…</p>;

  const groupIndex = draft.groups.findIndex(menu => menu.id === group);
  const menu = draft.groups[groupIndex];
  const options = draft.groups.map(m => ({ value: m.id, label: m.label || defaultNavigation.groups.find(row => row.id === m.id)!.label }));
  if (defaultNavigation.items.some(item => item.group === 'loose')) options.push({ value: 'loose', label: 'Direct links' });
  const items = draft.items.filter(item => item.group === group);
  const needle = query.trim().toLowerCase();
  const visibleItems = needle
    ? draft.items.filter(row => row.label.toLowerCase().includes(needle) || row.href.toLowerCase().includes(needle))
    : items;
  const item = items.find(row => row.href === href) ?? items[0];
  const itemIndex = item ? items.indexOf(item) : -1;
  const valid = validNavigation({ layout: draft, revision: saved.revision });
  const groupLabel = (id: string) => options.find(opt => opt.value === id)?.label ?? id;

  return <section aria-label="Navigation menu">
    <p className="sub">Arrange menu groups and pages in the site header, or adjust a selected page&apos;s visibility. Menu layout and page visibility save separately.</p>
    <fieldset className={styles.fields} disabled={busy}>
      <div className={`panel ${styles.menuBar}`}>
        <div className={styles.menuControls}>
          <label>Menu<StyledSelect label="Menu" value={group} options={options}
            onChange={async value => {
              if (value === group) return;
              if (!await confirmVisibilitySwitch()) return;
              setGroup(value);
              setHref('');
            }} /></label>
          {menu && <>
            <label>Menu label<input type="text" className="text-input" value={menu.label} maxLength={20}
              onChange={event => setDraft(current => ({ ...current,
                groups: current.groups.map(row => row.id === group ? { ...row, label: event.target.value } : row),
              }))} /></label>
            <div className={styles.order} role="group" aria-label="Menu order">
              <button type="button" className="ghost btn-icon" disabled={groupIndex === 0} title="Move menu earlier"
                aria-label="Move menu earlier" onClick={() => setDraft({ ...draft, groups: move(draft.groups, groupIndex, groupIndex - 1) })}>
                <TransportIcon name="up" />
              </button>
              <button type="button" className="ghost btn-icon" disabled={groupIndex === draft.groups.length - 1} title="Move menu later"
                aria-label="Move menu later" onClick={() => setDraft({ ...draft, groups: move(draft.groups, groupIndex, groupIndex + 1) })}>
                <TransportIcon name="down" />
              </button>
            </div>
          </>}
        </div>
        <div className={styles.actions}>
          <button type="button" className="ghost btn-sm" disabled={!changed && !conflict} onClick={conflict ? reload : () => {
            const layout = completeNavigation(saved.layout);
            setDraft(layout);
            setGroup(layout.items.find(row => row.href === item?.href)?.group ?? group);
            setNotice('');
          }}>
            {conflict ? 'Reload navigation' : 'Discard edits'}
          </button>
          <button type="button" className="primary btn-sm" disabled={!changed || !valid || busy || conflict}
            onClick={() => void save()}>Save navigation</button>
        </div>
        {!valid && <span className={`sub ${styles.feedback}`}>Enter a label for every page and a distinct label for each menu (no leading or trailing spaces).</span>}
        <span className={styles.feedback} role="status">{notice}</span>
      </div>

      <div className={styles.layout}>
        <section className={`panel ${styles.panel}`} aria-label="Pages in this menu">
          <div className={styles.pagesHeader}>
            <h2 className="section-title">{needle ? `Matching pages (${visibleItems.length})` : `Pages (${items.length})`}</h2>
            <input
              type="search"
              className={`text-input ${styles.pageSearch}`}
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Filter pages…"
              aria-label="Filter pages"
            />
          </div>
          {visibleItems.length ? <ul className={styles.items}>{visibleItems.map(row => {
            const vis = visibilityMap[visibilityId(row.href)];
            const badge = vis?.mode === 'unlisted' ? 'Unlisted' : vis?.mode === 'scheduled' ? 'Scheduled' : null;
            const selected = item?.href === row.href && row.group === group;
            return <li key={row.href}>
              <button
                type="button"
                aria-pressed={selected}
                className="pick-card btn-bare"
                onClick={async () => {
                  if (selected) return;
                  if (!await confirmVisibilitySwitch()) return;
                  if (row.group !== group) setGroup(row.group);
                  setHref(row.href);
                }}
              >
                <span className={styles.pageLabel}>{row.label || row.href}</span>
                {(badge || (needle && row.group !== group)) && (
                  <span className={styles.pageBadges} aria-hidden="true">
                    {badge && <span className={`${styles.visBadge} ${vis?.mode === 'scheduled' ? styles.visScheduled : styles.visUnlisted}`}>{badge}</span>}
                    {needle && row.group !== group && <span className={styles.groupTag}>{groupLabel(row.group)}</span>}
                  </span>
                )}
              </button>
            </li>;
          })}</ul> : <p className="sub">{needle ? 'No pages match your filter.' : 'This menu has no pages.'}</p>}
        </section>
        {item && <section className={`panel ${styles.panel}`} aria-label="Selected page settings">
          <h2 className="section-title">Page settings</h2>
          <div className={styles.pageControls}>
            <label>Page label<input type="text" className="text-input" value={item.label} maxLength={52}
              onChange={event => setDraft(current => ({ ...current,
                items: current.items.map(row => row.href === item.href ? { ...row, label: event.target.value } : row),
              }))} /></label>
            <label>Move to menu<StyledSelect label="Move to menu" value={group}
              options={options.filter(option => option.value !== 'loose' || defaultNavigation.items.some(row => row.href === item.href && row.group === 'loose'))}
              onChange={value => {
                setDraft({ ...draft, items: [...draft.items.filter(row => row !== item), { ...item, group: value }] });
                setHref(item.href);
                setGroup(value);
              }} /></label>
            <div className={styles.order} role="group" aria-label="Page order">
              {[-1, 1].map(offset => {
                const ariaLabel = offset < 0 ? 'Move page up' : 'Move page down';
                const title = offset < 0 ? 'Move page earlier in menu' : 'Move page later in menu';
                return <button key={offset} type="button" className={`ghost btn-sm ${styles.orderBtn}`} title={title} aria-label={ariaLabel}
                  disabled={!items[itemIndex + offset]} onClick={() => {
                    setHref(item.href);
                    setDraft({ ...draft, items: move(draft.items, draft.items.indexOf(item), draft.items.indexOf(items[itemIndex + offset])) });
                  }}><span aria-hidden="true">{offset < 0 ? '← Earlier' : 'Later →'}</span></button>;
              })}
            </div>
          </div>
          <PageVisibility href={item.href} sample={sample} onDirtyChange={setVisibilityDirty} />
        </section>}
      </div>
    </fieldset>
  </section>;
}
