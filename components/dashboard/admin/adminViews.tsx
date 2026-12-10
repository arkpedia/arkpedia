import type { JSX } from 'react';

/** When a save in a view reaches readers. Stated only where the view's API confirms it. */
export type AdminImpact = 'instant' | 'minutes' | 'staged';

export type AdminViewKey =
  | 'overview'
  | 'queue' | 'announcements' | 'maintenance'
  | 'guides' | 'videos' | 'music' | 'skin-planner' | 'offline-events'
  | 'polls'
  | 'menu' | 'unlisted' | 'languages'
  | 'campaigns' | 'rotation' | 'recent';

export interface AdminView {
  key: AdminViewKey;
  group: string;
  label: string;
  /** The `?tab=` and `?view=` this view has always answered to. Links, docs and queue
   *  entries carry these addresses, so the sidebar writes the same ones. */
  tab: string;
  view?: string;
  impact?: AdminImpact;
  icon: JSX.Element;
}

const svg = (path: JSX.Element): JSX.Element => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
);

/**
 * Every Admin view, in sidebar order. One flat list: adding a view is one entry here and
 * one panel in CampaignDashboard.
 */
export const ADMIN_VIEWS: readonly AdminView[] = [
  { key: 'overview', group: 'Home', label: 'Overview', tab: 'overview',
    icon: svg(<><rect x="3" y="3" width="8" height="10" rx="1.500" /><rect x="13" y="3" width="8" height="6" rx="1.500" /><rect x="13" y="11" width="8" height="10" rx="1.500" /><rect x="3" y="15" width="8" height="6" rx="1.500" /></>) },

  { key: 'queue', group: 'Publish', label: 'Release queue', tab: 'releases', impact: 'staged',
    icon: svg(<><path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></>) },
  { key: 'announcements', group: 'Publish', label: 'Announcements', tab: 'releases', view: 'announcements', impact: 'instant',
    icon: svg(<><path d="M4 10v4h3l6 4V6l-6 4H4Z" /><path d="M17 9a4 4 0 0 1 0 6" /><path d="M19.5 6.5a8 8 0 0 1 0 11" /></>) },
  { key: 'maintenance', group: 'Publish', label: 'Maintenance', tab: 'maintenance', impact: 'instant',
    icon: svg(<><path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18l3 3 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.3-.7-.7-2.3 2.6-2.6Z" /></>) },

  { key: 'guides', group: 'Content', label: 'Operator guides', tab: 'guides', impact: 'instant',
    icon: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>) },
  { key: 'videos', group: 'Content', label: 'Videos', tab: 'videos', impact: 'instant',
    icon: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3V9Z" /></>) },
  { key: 'music', group: 'Content', label: 'Music', tab: 'music', impact: 'minutes',
    icon: svg(<><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>) },
  { key: 'skin-planner', group: 'Content', label: 'Skin planner', tab: 'releases', view: 'skin-planner', impact: 'instant',
    icon: svg(<><path d="M12 7a2 2 0 1 1 2-2" /><path d="M12 7v2l9 6a1 1 0 0 1-.6 1.8H3.600a1 1 0 0 1-.6-1.800l9-6" /></>) },
  { key: 'offline-events', group: 'Content', label: 'Offline events', tab: 'releases', view: 'offline-events', impact: 'instant',
    icon: svg(<><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.800 7 11 7 11Z" /><circle cx="12" cy="10" r="2.500" /></>) },

  { key: 'polls', group: 'Community', label: 'Polls', tab: 'polls', impact: 'instant',
    icon: svg(<><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M21 20H3" /></>) },

  { key: 'menu', group: 'Site', label: 'Menu layout', tab: 'navigation', impact: 'instant',
    icon: svg(<><path d="M4 6h16" /><path d="M4 12h10" /><path d="M4 18h13" /></>) },
  { key: 'unlisted', group: 'Site', label: 'Unlisted pages', tab: 'navigation', view: 'unlisted', impact: 'instant',
    icon: svg(<><path d="M3 3l18 18" /><path d="M10.600 6.200A9.500 9.500 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-2.800 3.300" /><path d="M6.300 7.800A15 15 0 0 0 3 12s4 6 9 6a8.600 8.600 0 0 0 3.300-.7" /><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200" /></>) },

  { key: 'languages', group: 'Site', label: 'Languages', tab: 'languages', impact: 'instant',
    icon: svg(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18" /><path d="M12 3a14 14 0 0 0 0 18" /></>) },

  { key: 'campaigns', group: 'Sponsors', label: 'Campaigns', tab: 'campaigns', impact: 'minutes',
    icon: svg(<><rect x="3" y="6" width="18" height="12" rx="1.500" /><path d="M3 14l4.500-4 4 3.500 3-2.500L21 15" /></>) },
  { key: 'rotation', group: 'Sponsors', label: 'Rotation', tab: 'rotation', impact: 'minutes',
    icon: svg(<><path d="M20 12a8 8 0 0 1-14 5.300" /><path d="M4 12a8 8 0 0 1 14-5.300" /><path d="M18 3v4h-4" /><path d="M6 21v-4h4" /></>) },
  { key: 'recent', group: 'Sponsors', label: 'Recent changes', tab: 'recent', impact: 'minutes',
    icon: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>) },
];

export const ADMIN_GROUPS: readonly string[] = [...new Set(ADMIN_VIEWS.map(view => view.group))];

export const adminView = (key: AdminViewKey): AdminView => ADMIN_VIEWS.find(view => view.key === key)!;

type Query = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

/**
 * The view an address names. Every address Admin has ever written resolves: `tab=updates`
 * (Announcements), `tab=visibility` (Unlisted pages), `tab=releases&view=…`,
 * `tab=navigation&view=unlisted`, and a bare `history=` (a campaign's history).
 *
 * The bare address, and one whose `tab` names nothing, opens the overview: Admin's home.
 * `tab=releases` has always meant the release queue and still does.
 */
export function resolveAdminView(query: Query): AdminViewKey {
  const tab = one(query.tab);
  const view = one(query.view);
  if (tab === 'updates') return 'announcements';
  if (tab === 'visibility') return 'unlisted';
  if (tab === 'releases') {
    return view === 'announcements' || view === 'skin-planner' || view === 'offline-events' ? view : 'queue';
  }
  if (tab === 'navigation') return view === 'unlisted' ? 'unlisted' : 'menu';
  if (tab === 'guides' || tab === 'videos' || tab === 'music' || tab === 'polls' || tab === 'maintenance' || tab === 'languages'
    || tab === 'campaigns' || tab === 'rotation' || tab === 'recent') return tab;
  return one(query.history) ? 'campaigns' : 'overview';
}

/** The query a view's sidebar link writes. */
export function adminViewQuery(key: AdminViewKey): Record<string, string> {
  const view = adminView(key);
  return view.view ? { tab: view.tab, view: view.view } : { tab: view.tab };
}
