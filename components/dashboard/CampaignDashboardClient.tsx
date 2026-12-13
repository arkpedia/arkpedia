import dynamic from 'next/dynamic';

/**
 * Admin, loaded in the browser only. Nothing in it needs the server's HTML: the page is
 * private, never indexed, and every view reads its data after it opens. Imported the
 * ordinary way, the whole of Admin was compiled into the Worker's one server file
 * (scripts/audits/check-worker-bundle.mjs), which every reader's first request loads.
 *
 * The import is spelled with its alias on purpose: next.config.js leaves the server build
 * without this module by that exact name, and a relative path would slip past it.
 */
const CampaignDashboardClient = dynamic(() => import('@/components/dashboard/CampaignDashboard'), {
  ssr: false,
  // The shared player measures its height against main, even when it opens before Admin loads.
  loading: () => <main className="visually-hidden"><p role="status">Loading Admin…</p></main>,
});

export default CampaignDashboardClient;
