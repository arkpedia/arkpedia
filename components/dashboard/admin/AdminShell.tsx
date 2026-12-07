import { createContext, useCallback, useContext, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import ModalDialog from '@/components/ui/ModalDialog';
import PageHeader from '@/components/ui/PageHeader';
import XButton from '@/components/ui/XButton';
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
export default function AdminShell({ title, current, pathname, onSelect, banner, children }: AdminShellProps) {
  const [drawer, setDrawer] = useState(false);
  const frame = useRef<HTMLDivElement | null>(null);
  const view = adminView(current);

  const open = useCallback((key: AdminViewKey) => {
    setDrawer(false);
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

  return <AdminNotificationsProvider>
    <AdminSummaryProvider current={current}>
    <ConfirmProvider>
    <ViewLinksContext.Provider value={links}>
      <div className={styles.shell}>
        <PageHeader eyebrow="Arkpedia // Editorial workspace" title={title} slim compact />
        {banner && <div className={styles.banner}>{banner}</div>}
        <div className={styles.frame} ref={frame} id="admin-workspace">
          <aside className={styles.sidebar}>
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
              </p>
              <div className={styles.topBarEnd}>
                {view.impact && <ImpactBadge impact={view.impact} />}
                <AdminNotificationBell />
              </div>
            </div>
            {children}
          </div>
        </div>
        {drawer && <ModalDialog ariaLabel="Admin sections" overlayClassName={styles.drawerOverlay} className={styles.drawer} onClose={() => setDrawer(false)}>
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
