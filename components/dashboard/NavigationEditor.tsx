import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { completeNavigation, defaultNavigation, validNavigation, type NavigationLayout, type NavigationSettings } from '@/lib/nav/navigationSettings';
import { visibilityId, type PageVisibilitySetting } from '@/lib/page-visibility/settings';
import {
  dashboardErrorMessage,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import PageVisibility, { PAGE_VISIBILITY_SAVED_EVENT } from './PageVisibility';
import { ADMIN_ICON, IconAction, SaveBar, Skeleton } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import NavPageIcon from './admin/NavPageIcon';
import { useConfirm } from './admin/ConfirmDialog';
import styles from './NavigationEditor.module.css';

const TEXT = {
  intro: 'The site header as readers see it. Pick a menu to arrange its pages, and a page to rename it, move it or change who can find it. The menu layout and a page’s visibility save separately.',
  header: 'Site header',
  headerHint: 'Drag a menu to move it, or drop a page on a menu to file it there.',
  menus: 'Menu',
  menuLabel: 'Menu label',
  menuOrder: 'Menu order',
  menuEarlier: 'Move menu earlier',
  menuLater: 'Move menu later',
  loose: 'Direct links',
  pages: (count: number) => `Pages (${count})`,
  matching: (count: number) => `Matching pages (${count})`,
  filter: 'Filter pages',
  filterPlaceholder: 'Filter pages…',
  noMatch: 'No pages match your filter.',
  noPages: 'This menu has no pages.',
  pagesHint: 'In the order the menu lists them. Drag a page to move it.',
  settings: 'Page settings',
  pageLabel: 'Page label',
  moveTo: 'Move to menu',
  pageOrder: 'Page order',
  pageUp: 'Move page up',
  pageDown: 'Move page down',
  unlisted: 'Unlisted',
  scheduled: 'Scheduled',
  edited: 'Edited',
  invalid: 'Enter a label for every page and a distinct label for each menu (no leading or trailing spaces).',
  subject: 'Site header menus',
  save: 'Save navigation',
  saving: 'Saving…',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  discard: 'Discard edits',
  reload: 'Reload navigation',
  retry: 'Retry',
  loading: 'Loading navigation…',
  loadFailed: 'Navigation settings could not be loaded.',
  saveFailed: 'Navigation could not be saved.',
  savedLine: 'Navigation saved.',
  savedNotice: 'Menu layout saved',
  savedDetail: 'The site header shows the new layout on a reader’s next page.',
  failedNotice: 'Menu layout not saved',
  switchTitle: 'Discard page visibility changes?',
  switchBody: 'This page’s visibility changes have not been saved. Switching pages discards them.',
  switchConfirm: 'Discard and switch',
  switchCancel: 'Keep editing',
} as const;

function move<T>(list: T[], index: number, next: number) {
  const items = [...list];
  [items[index], items[next]] = [items[next], items[index]];
  return items;
}

/** Takes the row out and puts it back where `before` stands (or at the end). */
function placeBefore<T>(list: T[], row: T, before: T | undefined) {
  const rest = list.filter(entry => entry !== row);
  const at = before === undefined ? -1 : rest.indexOf(before);
  return at === -1 ? [...rest, row] : [...rest.slice(0, at), row, ...rest.slice(at)];
}

type Dragged = { kind: 'menu'; id: string } | { kind: 'page'; href: string };

export default function NavigationEditor({ sample }: { sample: boolean }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const formId = useId();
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
  // Set by a save the server accepted, and cleared by the next edit: the bar's "Saved".
  const [landed, setLanded] = useState(false);
  const dragged = useRef<Dragged | null>(null);
  const [dropOn, setDropOn] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dashboard/navigation', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await readDashboardJson<NavigationSettings>(response);
      if (!response.ok || !data || !('layout' in data)) {
        throw new Error(dashboardErrorMessage(response, data, TEXT.loadFailed));
      }
      if (controller.signal.aborted) return;
      setSaved(data);
      setDraft(completeNavigation(data.layout));
      setConflict(false);
    }).catch(err => {
      if (!controller.signal.aborted) {
        setNotice(err instanceof Error && err.message || TEXT.loadFailed);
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
    return confirm({ title: TEXT.switchTitle, body: <p>{TEXT.switchBody}</p>, confirmLabel: TEXT.switchConfirm, cancelLabel: TEXT.switchCancel, tone: 'danger' });
  }, [visibilityDirty, confirm]);

  const savedLayout = useMemo(() => (saved ? completeNavigation(saved.layout) : null), [saved]);

  function edit(next: NavigationLayout | ((current: NavigationLayout) => NavigationLayout)) {
    setDraft(next);
    setLanded(false);
    setNotice('');
  }

  function reload() {
    setNotice('');
    setLanded(false);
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
        throw new Error(dashboardErrorMessage(response, result, TEXT.saveFailed));
      }
      setSaved(result);
      setDraft(completeNavigation(result.layout));
      setConflict(false);
      setLanded(true);
      setNotice(TEXT.savedLine);
      notify({ tone: 'success', title: TEXT.savedNotice, detail: TEXT.savedDetail });
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : TEXT.saveFailed;
      setNotice(reason);
      notify({ tone: 'error', title: TEXT.failedNotice, detail: reason });
    } finally { setBusy(false); }
  }

  if (!saved) return notice ? <p role="alert">{notice} <button type="button" className="ghost btn-sm" onClick={reload}>{TEXT.retry}</button></p>
    : <div className={styles.loading}><p role="status" className="visually-hidden">{TEXT.loading}</p>
      <Skeleton height={104} /><Skeleton height={320} /></div>;

  const groupIndex = draft.groups.findIndex(menu => menu.id === group);
  const menu = draft.groups[groupIndex];
  const options = draft.groups.map(m => ({ value: m.id, label: m.label || defaultNavigation.groups.find(row => row.id === m.id)!.label }));
  if (defaultNavigation.items.some(item => item.group === 'loose')) options.push({ value: 'loose', label: TEXT.loose });
  const items = draft.items.filter(item => item.group === group);
  const needle = query.trim().toLowerCase();
  const visibleItems = needle
    ? draft.items.filter(row => row.label.toLowerCase().includes(needle) || row.href.toLowerCase().includes(needle))
    : items;
  const item = items.find(row => row.href === href) ?? items[0];
  const itemIndex = item ? items.indexOf(item) : -1;
  const valid = validNavigation({ layout: draft, revision: saved.revision });
  const groupLabel = (id: string) => options.find(opt => opt.value === id)?.label ?? id;
  const mayHold = (id: string, pageHref: string) => id !== 'loose' || defaultNavigation.items.some(row => row.href === pageHref && row.group === 'loose');

  async function pickMenu(value: string) {
    if (value === group) return;
    if (!await confirmVisibilitySwitch()) return;
    setGroup(value);
    setHref('');
  }

  function fileUnder(pageHref: string, menuId: string, before?: string) {
    const row = draft.items.find(entry => entry.href === pageHref);
    if (!row || !mayHold(menuId, pageHref)) return;
    const moved = { ...row, group: menuId };
    const beforeRow = before ? draft.items.find(entry => entry.href === before) : undefined;
    edit({ ...draft, items: placeBefore(draft.items.map(entry => (entry === row ? moved : entry)), moved, beforeRow) });
  }

  // Dragging is an extra for a mouse: every move it makes is also on a button.
  function drop(target: Dragged) {
    const source = dragged.current;
    dragged.current = null;
    setDropOn('');
    if (!source) return;
    if (source.kind === 'menu' && target.kind === 'menu' && source.id !== target.id) {
      const row = draft.groups.find(entry => entry.id === source.id);
      const at = draft.groups.find(entry => entry.id === target.id);
      if (!row || !at) return;
      const from = draft.groups.indexOf(row);
      const to = draft.groups.indexOf(at);
      const rest = draft.groups.filter(entry => entry !== row);
      rest.splice(to, 0, row);
      if (from !== to) edit({ ...draft, groups: rest });
    } else if (source.kind === 'page' && target.kind === 'menu') {
      fileUnder(source.href, target.id);
    } else if (source.kind === 'page' && target.kind === 'page' && source.href !== target.href) {
      const at = draft.items.find(entry => entry.href === target.href);
      if (at) fileUnder(source.href, at.group, at.href);
    }
  }
  const dragProps = (self: Dragged, key: string) => ({
    draggable: true,
    'data-drop': dropOn === key || undefined,
    onDragStart: (event: DragEvent) => { dragged.current = self; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', key); },
    onDragOver: (event: DragEvent) => {
      const source = dragged.current;
      if (!source || (source.kind === 'menu' && self.kind === 'page')) return;
      event.preventDefault();
      if (dropOn !== key) setDropOn(key);
    },
    onDragLeave: () => { if (dropOn === key) setDropOn(''); },
    onDragEnd: () => { dragged.current = null; setDropOn(''); },
    onDrop: (event: DragEvent) => { event.preventDefault(); drop(self); },
  });

  return <section aria-label="Navigation menu" className={styles.root}>
    <p className="sub">{TEXT.intro}</p>
    <form id={formId} hidden onSubmit={event => { event.preventDefault(); if (changed && valid && !busy && !conflict) void save(); }} />
    <fieldset className={styles.fields} disabled={busy}>
      <div className={`panel ${styles.header}`}>
        <div className={styles.headerTop}>
          <span className="label-tag">{TEXT.header}</span>
          <span className={`sub ${styles.hint}`}>{TEXT.headerHint}</span>
        </div>
        <div className={styles.menus} role="radiogroup" aria-label={TEXT.menus}>
          {options.map(option => {
            const count = draft.items.filter(row => row.group === option.value).length;
            const sortable = option.value !== 'loose';
            return <label key={option.value} className={styles.menu} data-admin-pick data-current={option.value === group || undefined}
              {...(sortable ? dragProps({ kind: 'menu', id: option.value }, 'menu:' + option.value) : {})}>
              <input type="radio" className="visually-hidden" name={formId + '-menu'} checked={option.value === group}
                onChange={() => void pickMenu(option.value)} />
              <span className={styles.menuName}>{option.label}</span>
              <span className={styles.menuCount} aria-hidden="true">{count}</span>
            </label>;
          })}
        </div>
        {menu && <div className={styles.menuEdit}>
          <label>{TEXT.menuLabel}<input type="text" className="text-input" value={menu.label} maxLength={20}
            onChange={event => edit(current => ({ ...current,
              groups: current.groups.map(row => row.id === group ? { ...row, label: event.target.value } : row),
            }))} /></label>
          <div className={styles.order} role="group" aria-label={TEXT.menuOrder}>
            <IconAction label={TEXT.menuEarlier} tip="Earlier" icon={ADMIN_ICON.earlier} disabled={groupIndex === 0}
              onClick={() => edit({ ...draft, groups: move(draft.groups, groupIndex, groupIndex - 1) })} />
            <IconAction label={TEXT.menuLater} tip="Later" icon={ADMIN_ICON.later} disabled={groupIndex === draft.groups.length - 1}
              onClick={() => edit({ ...draft, groups: move(draft.groups, groupIndex, groupIndex + 1) })} />
          </div>
        </div>}
        {!valid && <p className={`sub ${styles.feedback}`}>{TEXT.invalid}</p>}
        <SaveBar inline dirty={changed} saving={busy} saved={landed} subject={TEXT.subject} saveLabel={TEXT.save} savingLabel={TEXT.saving}
          savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle} discardLabel={TEXT.discard} form={formId} disabled={!valid || conflict}
          onDiscard={() => {
            const layout = completeNavigation(saved.layout);
            setDraft(layout);
            setGroup(layout.items.find(row => row.href === item?.href)?.group ?? group);
            setLanded(false);
            setNotice('');
          }}
          action={conflict ? <button type="button" className="primary btn-sm" onClick={reload}>{TEXT.reload}</button> : undefined} />
        <span className={landed ? 'visually-hidden' : styles.feedback} role="status">{notice}</span>
      </div>

      <div className={styles.layout}>
        <section className={`panel ${styles.panel}`} aria-label="Pages in this menu">
          <div className={styles.pagesHeader}>
            <h2 className="section-title">{needle ? TEXT.matching(visibleItems.length) : TEXT.pages(items.length)}</h2>
            <input
              type="search"
              className={`text-input ${styles.pageSearch}`}
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={TEXT.filterPlaceholder}
              aria-label={TEXT.filter}
            />
          </div>
          {visibleItems.length ? <ol className={styles.items}>{visibleItems.map(row => {
            const vis = visibilityMap[visibilityId(row.href)];
            const before = savedLayout?.items.find(entry => entry.href === row.href);
            const edited = !!before && (before.label !== row.label || before.group !== row.group);
            const selected = item?.href === row.href && row.group === group;
            return <li key={row.href} {...(needle ? {} : dragProps({ kind: 'page', href: row.href }, 'page:' + row.href))}>
              <button
                type="button"
                aria-pressed={selected}
                className="pick-card btn-bare"
                data-admin-pick
                onClick={async () => {
                  if (selected) return;
                  if (!await confirmVisibilitySwitch()) return;
                  if (row.group !== group) setGroup(row.group);
                  setHref(row.href);
                }}
              >
                {!needle && <span className={styles.grip} aria-hidden="true">{ADMIN_ICON.grip}</span>}
                <NavPageIcon href={row.href} className={styles.navIcon} />
                <span className={styles.pageLabel}>{row.label || row.href}</span>
                <span className={styles.pageBadges} aria-hidden="true">
                  {edited && <span className={styles.badge} data-tone="edited">{TEXT.edited}</span>}
                  {vis?.mode === 'unlisted' && <span className={styles.badge} data-tone="muted">{TEXT.unlisted}</span>}
                  {vis?.mode === 'scheduled' && <span className={styles.badge} data-tone="waiting">{TEXT.scheduled}</span>}
                  {needle && row.group !== group && <span className={styles.badge}>{groupLabel(row.group)}</span>}
                </span>
              </button>
            </li>;
          })}</ol> : <p className="sub">{needle ? TEXT.noMatch : TEXT.noPages}</p>}
          {!needle && items.length > 1 && <p className={`sub ${styles.hint}`}>{TEXT.pagesHint}</p>}
        </section>
        {item && <section className={`panel ${styles.panel}`} aria-label="Selected page settings">
          <h2 className="section-title">{TEXT.settings}</h2>
          <div className={styles.pageControls}>
            <label>{TEXT.pageLabel}<input type="text" className="text-input" value={item.label} maxLength={52}
              onChange={event => edit(current => ({ ...current,
                items: current.items.map(row => row.href === item.href ? { ...row, label: event.target.value } : row),
              }))} /></label>
            <label>{TEXT.moveTo}<StyledSelect label={TEXT.moveTo} value={group}
              options={options.filter(option => mayHold(option.value, item.href))}
              onChange={value => {
                edit({ ...draft, items: [...draft.items.filter(row => row !== item), { ...item, group: value }] });
                setHref(item.href);
                setGroup(value);
              }} /></label>
            <div className={styles.order} role="group" aria-label={TEXT.pageOrder}>
              {[-1, 1].map(offset => <IconAction key={offset} label={offset < 0 ? TEXT.pageUp : TEXT.pageDown} tip={offset < 0 ? 'Up' : 'Down'}
                icon={offset < 0 ? ADMIN_ICON.up : ADMIN_ICON.down} disabled={!items[itemIndex + offset]} onClick={() => {
                  setHref(item.href);
                  edit({ ...draft, items: move(draft.items, draft.items.indexOf(item), draft.items.indexOf(items[itemIndex + offset])) });
                }} />)}
            </div>
          </div>
          <PageVisibility href={item.href} sample={sample} onDirtyChange={setVisibilityDirty} />
        </section>}
      </div>
    </fieldset>
  </section>;
}
