import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AdminSummary, SummaryFeedRow } from '@/lib/dashboard/summary';
import { readDashboardJson, useDashboardRequest } from '../DashboardRequest';
import { useLatestNotice } from './AdminNotifications';
import type { AdminViewKey } from './adminViews';

const SUMMARY_PATH = '/api/dashboard/summary';

const TEXT = {
  needsReview: (count: number) => `${count} ${count === 1 ? 'build needs' : 'builds need'} review`,
  queued: (count: number) => `${count} ${count === 1 ? 'build waits' : 'builds wait'} to be published`,
  announcementDrafts: (count: number) => `${count} unpublished ${count === 1 ? 'draft' : 'drafts'}`,
  eventDrafts: (count: number) => `${count} unpublished ${count === 1 ? 'draft' : 'drafts'}`,
  priceUpdate: 'A price update waits for review',
  campaignDrafts: (count: number) => `${count} ${count === 1 ? 'draft' : 'drafts'}`,
  scheduled: (count: number) => `${count} ${count === 1 ? 'page changes' : 'pages change'} on a schedule`,
} as const;

export type BadgeTone = 'waiting' | 'danger' | 'muted';
export interface AdminBadge { count: number; tone: BadgeTone; label: string }

/**
 * The count beside a sidebar link: what waits in that view. Amber waits for an editor, red
 * is stopped, grey is only scheduled. A view with nothing waiting has no badge, and so does
 * a view the summary could not read: an absent number must never read as zero.
 */
export function adminBadges(summary: AdminSummary | null): Partial<Record<AdminViewKey, AdminBadge>> {
  if (!summary) return {};
  const badges: Partial<Record<AdminViewKey, AdminBadge>> = {};
  const set = (key: AdminViewKey, count: number | undefined, tone: BadgeTone, label: (count: number) => string) => {
    if (count) badges[key] = { count, tone, label: label(count) };
  };
  const { releases } = summary;
  if (releases?.needsReview) set('queue', releases.needsReview, 'danger', TEXT.needsReview);
  else if (releases) set('queue', releases.queued + releases.publishing, 'waiting', TEXT.queued);
  set('announcements', summary.announcements?.drafts, 'waiting', TEXT.announcementDrafts);
  set('offline-events', summary.offlineEvents?.drafts, 'waiting', TEXT.eventDrafts);
  set('skin-planner', summary.skinPlanner?.pending ? 1 : 0, 'waiting', () => TEXT.priceUpdate);
  set('campaigns', summary.campaigns?.drafts, 'waiting', TEXT.campaignDrafts);
  set('unlisted', summary.pages?.scheduled, 'muted', TEXT.scheduled);
  return badges;
}

interface SummaryState {
  summary: AdminSummary | null;
  /** The latest changes across sections; null until the overview has asked for them. */
  feed: SummaryFeedRow[] | null;
  /** `unavailable` only while there is nothing to show: a failed refresh keeps the last answer. */
  state: 'loading' | 'ready' | 'unavailable';
  refresh: () => void;
}

const SummaryContext = createContext<SummaryState>({ summary: null, feed: null, state: 'loading', refresh: () => {} });

export const useAdminSummary = () => useContext(SummaryContext);

/**
 * What waits in Admin, read once for the sidebar and the overview. It is asked again when
 * a view reports an outcome (a save or a publish may have changed a count), when another
 * view is opened and when the window is looked at again. The feed rides along only while
 * the overview is open.
 *
 * It fails silently. The counts are a convenience on top of the views, which report their
 * own errors: a sidebar that cannot count draws no badges and says nothing.
 */
export function AdminSummaryProvider({ current, children }: { current: AdminViewKey; children: ReactNode }) {
  const request = useDashboardRequest();
  const notice = useLatestNotice();
  const [asked, setAsked] = useState(0);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [feed, setFeed] = useState<SummaryFeedRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const withFeed = current === 'overview';

  useEffect(() => {
    const again = () => setAsked(count => count + 1);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await request(withFeed ? `${SUMMARY_PATH}?feed=1` : SUMMARY_PATH, { cache: 'no-store', signal: controller.signal });
        const body = await readDashboardJson<AdminSummary>(response);
        if (controller.signal.aborted) return;
        if (!response.ok || !body || !Array.isArray(body.unavailable)) { setFailed(true); return; }
        const { feed: rows, ...counts } = body;
        setSummary(counts);
        if (Array.isArray(rows)) setFeed(rows);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [request, withFeed, current, notice, asked]);

  const refresh = useCallback(() => setAsked(count => count + 1), []);
  const value = useMemo<SummaryState>(() => ({
    summary, feed, refresh, state: summary ? 'ready' : failed ? 'unavailable' : 'loading',
  }), [summary, feed, failed, refresh]);
  return <SummaryContext.Provider value={value}>{children}</SummaryContext.Provider>;
}
