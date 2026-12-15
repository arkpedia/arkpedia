import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ModalDialog from '@/components/ui/ModalDialog';
import PageHeader from '@/components/ui/PageHeader';
import XButton from '@/components/ui/XButton';
import { publicSiteOrigin } from '../DashboardRequest';
import { ImpactBadge } from './AdminKit';
import { AdminNotificationBell, AdminNotificationsProvider } from './AdminNotifications';
import { AdminSummaryProvider, adminBadges, useAdminSummary } from './AdminSummary';
import { ConfirmProvider } from './ConfirmDialog';
import { ADMIN_GROUPS, ADMIN_VIEWS, adminView, adminViewQuery, type AdminViewKey } from './adminViews';
import styles from './AdminShell.module.css';

interface AdminShellProps {
  title: string;
  current: AdminViewKey;
  /** The path the sidebar's links point at: `/dashboard/campaigns`, or the sample's. */
  pathname: string;
  onSelect: (key: AdminViewKey) => void;
  /** Optional query-level navigation for deep-linked quick actions (e.g. `?tab=videos&section=channels`). */
  onNavigate?: (query: Record<string, string>) => void;
  sample?: boolean;
  /** Shown above the workspace: the sample's notice. */
  banner?: ReactNode;
  children: ReactNode;
}

/** The id of the panel a view is drawn in, and of the sidebar link that names it. */
export const adminPanelId = (key: AdminViewKey) => `admin-view-${key}`;
const linkId = (key: AdminViewKey, place: string) => `admin-link-${place}-${key}`;
const badgeId = (key: AdminViewKey, place: string) => `admin-badge-${place}-${key}`;

/** A click that should open the link's own address in a new tab or window, as a link does. */
const leavesTab = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;

interface ViewLinks { href: (key: AdminViewKey) => string; open: (key: AdminViewKey) => void }
const ViewLinksContext = createContext<ViewLinks>({ href: () => '#', open: () => {} });

/**
 * A link from inside one view to another: the overview's "what waits" rows and its feed. It
 * carries the view's own address and opens it the way the sidebar does, at its start.
 */
export function AdminViewLink({ view, className, children }: { view: AdminViewKey; className?: string; children: ReactNode }) {
  const { href, open } = useContext(ViewLinksContext);
  return <a className={className} href={href(view)} onClick={event => {
    if (leavesTab(event)) return;
    event.preventDefault();
    open(view);
  }}>{children}</a>;
}

/** What a view's panel carries. It is a plain box: each view names its own sections, and
 *  a second landmark of the same name around them would only be read twice. */
export function adminPanelProps(key: AdminViewKey) {
  return { id: adminPanelId(key), className: styles.panel, 'data-admin-view': key };
}

/**
 * A view's link, and beside it the count of what waits there. The count is the link's
 * description and not part of its name: "Announcements" stays what the link is called, and
 * a screen reader adds "2 unpublished drafts" after it.
 */
function AdminNav({ current, pathname, place, onPick }: { current: AdminViewKey; pathname: string; place: string; onPick: (event: MouseEvent<HTMLAnchorElement>, key: AdminViewKey) => void }) {
  const badges = adminBadges(useAdminSummary().summary);
  return <nav className={styles.nav} aria-label="Admin sections">
    {ADMIN_GROUPS.map(group => <div key={group} className={styles.group}>
      <p className={styles.groupLabel} id={`admin-group-${place}-${group}`}>{group}</p>
      <ul aria-labelledby={`admin-group-${place}-${group}`}>
        {ADMIN_VIEWS.filter(view => view.group === group).map(view => {
          const badge = badges[view.key];
          return <li key={view.key} className={styles.item}>
            <a id={linkId(view.key, place)} className={styles.link} data-admin-link href={`${pathname}?${new URLSearchParams(adminViewQuery(view.key))}`}
              aria-current={view.key === current ? 'page' : undefined} aria-describedby={badge ? badgeId(view.key, place) : undefined}
              onClick={event => onPick(event, view.key)}>
              <span className={styles.linkIcon}>{view.icon}</span>
              <span>{view.label}</span>
            </a>
            {badge && <span id={badgeId(view.key, place)} key={badge.count} className={styles.badge} data-tone={badge.tone} data-admin-badge title={badge.label}>
              <span aria-hidden="true">{badge.count}</span>
              <span className="visually-hidden">{badge.label}</span>
            </span>}
          </li>;
        })}
      </ul>
    </div>)}
  </nav>;
}

/**
 * Admin's frame: the sidebar of every view grouped by task, a top bar that names the
 * open view and says when its saves reach readers, and the notification and confirm
 * layers every view shares.
 *
 * A view opens at its start. Picking one while scrolled down a long view brings the
 * workspace's top back under the site header in the same handler, and the workspace is
 * never shorter than the window, so the document cannot end above that position and the
 * browser has nothing to clamp (the Anti-Page Jump rule).
 */
interface PaletteEntry {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: ReactNode;
  run: () => void;
}

function CommandPalette({ onClose, entries }: { onClose: () => void; entries: readonly PaletteEntry[] }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return entries;
    return entries.filter(entry => {
      const haystack = `${entry.label} ${entry.group} ${entry.keywords}`.toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  }, [entries, query]);

  const clampedIndex = filtered.length ? Math.min(activeIndex, filtered.length - 1) : 0;

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length) setActiveIndex(i => (i + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length) setActiveIndex(i => (i - 1 + filtered.length) % filtered.length);
    } else if (event.key === 'Enter' && filtered[clampedIndex]) {
      event.preventDefault();
      const target = filtered[clampedIndex];
      onClose();
      target.run();
    }
  }

  return <ModalDialog ariaLabel="Quick jump" className={styles.palette} onClose={onClose} initialFocusRef={inputRef}>
    <div className={styles.paletteHead}>
      <svg className={styles.paletteSearchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        type="text"
        className={styles.paletteInput}
        placeholder="Jump to a section or action…"
        aria-label="Filter Admin sections and actions"
        aria-controls="admin-palette-list"
        value={query}
        onChange={e => { setQuery(e.target.value); setActiveIndex(0); }}
        onKeyDown={onKeyDown}
      />
      <XButton label="Close quick jump" onClick={onClose} />
    </div>
    <ul id="admin-palette-list" className={styles.paletteList} aria-label="Matching sections and actions">
      {filtered.length ? filtered.map((entry, idx) => (
        <li key={entry.id} id={`admin-palette-${entry.id}`}>
          <button
            type="button"
            className={styles.paletteItem}
            data-active={idx === clampedIndex || undefined}
            aria-current={idx === clampedIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => { onClose(); entry.run(); }}
          >
            <span className={styles.linkIcon}>{entry.icon}</span>
            <span className={styles.paletteLabel}>{entry.label}</span>
            <span className={styles.paletteGroup}>{entry.group}</span>
          </button>
        </li>
      )) : <li className={styles.paletteEmpty}>No matching sections or actions.</li>}
    </ul>
    <p className={styles.paletteFoot}>
      <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
      <span><kbd>Enter</kbd> open</span>
      <span><kbd>Esc</kbd> close</span>
    </p>
  </ModalDialog>;
}

export default function AdminShell({ title, current, pathname, onSelect, onNavigate, sample = false, banner, children }: AdminShellProps) {
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const frame = useRef<HTMLElement | null>(null);
  const sidebar = useRef<HTMLElement | null>(null);

  // The heading, status notice and sample banner can all be above the frame
  // before the first scroll. Let the last link fit in the room actually left.
  useEffect(() => {
    const bar = sidebar.current;
    if (!bar) return;
    let next = 0;
    const fit = () => {
      next = 0;
      const top = Math.ceil(bar.getBoundingClientRect().top) + 'px';
      if (bar.style.getPropertyValue('--admin-nav-top') !== top) bar.style.setProperty('--admin-nav-top', top);
    };
    const request = () => { if (!next) next = requestAnimationFrame(fit); };
    const sizing = new ResizeObserver(request);
    if (frame.current) sizing.observe(frame.current);
    sizing.observe(document.body);
    fit();
    window.addEventListener('resize', request);
    window.addEventListener('scroll', request, { passive: true });
    return () => {
      cancelAnimationFrame(next);
      sizing.disconnect();
      window.removeEventListener('resize', request);
      window.removeEventListener('scroll', request);
    };
  }, []);
  const view = adminView(current);
  const siteOrigin = publicSiteOrigin(sample);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setDrawer(false);
        setPalette(openNow => !openNow);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const open = useCallback((key: AdminViewKey) => {
    setDrawer(false);
    setPalette(false);
    if (key === current) return;
    const top = frame.current?.getBoundingClientRect().top ?? 0;
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 60;
    if (top < header) frame.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    onSelect(key);
  }, [current, onSelect]);
  const pick = (event: MouseEvent<HTMLAnchorElement>, key: AdminViewKey) => {
    if (leavesTab(event)) return;
    event.preventDefault();
    open(key);
  };
  const links = useMemo<ViewLinks>(() => ({ open, href: key => `${pathname}?${new URLSearchParams(adminViewQuery(key))}` }), [open, pathname]);

  const paletteEntries = useMemo<PaletteEntry[]>(() => {
    const quickActions: PaletteEntry[] = [
      {
        id: 'action-refresh-page',
        label: 'Refresh a public page',
        group: 'Quick action',
        keywords: 'maintenance cache revalidate clear',
        icon: adminView('maintenance').icon,
        run: () => open('maintenance'),
      },
      {
        id: 'action-youtube-channels',
        label: 'Manage monitored YouTube channels',
        group: 'Quick action',
        keywords: 'youtube channels creators rss feed videos',
        icon: adminView('videos').icon,
        run: () => {
          setDrawer(false);
          setPalette(false);
          if (onNavigate) onNavigate({ tab: 'videos', section: 'channels' });
          else open('videos');
        },
      },
      {
        id: 'action-release-queue',
        label: 'Open Release queue',
        group: 'Quick action',
        keywords: 'publish deploy build staging production',
        icon: adminView('queue').icon,
        run: () => open('queue'),
      },
      {
        id: 'action-live-site',
        label: 'Open live site',
        group: 'Quick action',
        keywords: 'arkpedia public website external',
        icon: <ExternalLinkIcon />,
        run: () => { window.open(siteOrigin, '_blank', 'noopener,noreferrer'); },
      },
    ];
    const viewEntries: PaletteEntry[] = ADMIN_VIEWS.map(item => ({
      id: `view-${item.key}`,
      label: item.label,
      group: item.group,
      keywords: `${item.key} ${item.tab} ${item.view ?? ''}`,
      icon: item.icon,
      run: () => open(item.key),
    }));
    return [...quickActions, ...viewEntries];
  }, [onNavigate, open, siteOrigin]);

  return <AdminNotificationsProvider>
    <AdminSummaryProvider current={current}>
    <ConfirmProvider>
    <ViewLinksContext.Provider value={links}>
      <div className={styles.shell}>
        <PageHeader eyebrow="Arkpedia // Editorial workspace" title={title} slim compact />
        {banner && <div className={styles.banner}>{banner}</div>}
        <main className={styles.frame} ref={frame} id="admin-workspace">
          <aside className={styles.sidebar} ref={sidebar}>
            <AdminNav current={current} pathname={pathname} place="side" onPick={pick} />
          </aside>
          <div className={styles.main}>
            <div className={styles.topBar}>
              <button type="button" className={`ghost btn-sm ${styles.drawerButton}`} aria-haspopup="dialog" onClick={() => setDrawer(true)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                Sections
              </button>
              <p className={styles.crumb}>
                <span>{view.group}</span>
                <span aria-hidden="true">/</span>
                <strong data-admin-current>{view.label}</strong>
                {view.impact && <ImpactBadge impact={view.impact} />}
              </p>
              <div className={styles.topBarEnd}>
                <button type="button" className={`ghost btn-sm ${styles.jumpButton}`} aria-haspopup="dialog" onClick={() => setPalette(true)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                  </svg>
                  <span>Jump</span>
                  <kbd className={styles.jumpKbd}>⌘K</kbd>
                </button>
                <a className={`ghost btn-sm ${styles.liveLink}`} href={siteOrigin} aria-label="Open live site" target="_blank" rel="noopener noreferrer">
                  <span className={styles.liveLinkText}>Open live site</span>
                  <ExternalLinkIcon />
                </a>
                <AdminNotificationBell />
              </div>
            </div>
            {children}
          </div>
        </main>
        {palette && <CommandPalette entries={paletteEntries} onClose={() => setPalette(false)} />}
        {drawer && <ModalDialog ariaLabel="Admin sections" motion="none" overlayClassName={styles.drawerOverlay} className={styles.drawer} onClose={() => setDrawer(false)}>
          <div data-admin-drawer>
          <div className={styles.drawerHead}>
            <span className="label-tag">Sections</span>
            <XButton label="Close sections" onClick={() => setDrawer(false)} />
          </div>
          <AdminNav current={current} pathname={pathname} place="drawer" onPick={pick} />
          </div>
        </ModalDialog>}
      </div>
    </ViewLinksContext.Provider>
    </ConfirmProvider>
    </AdminSummaryProvider>
  </AdminNotificationsProvider>;
}
