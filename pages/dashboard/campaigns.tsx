import type { GetServerSideProps } from 'next';
import type { DashboardProps } from '@/components/dashboard/CampaignDashboard';
import CampaignDashboard from '@/components/dashboard/CampaignDashboardClient';
import PageMeta from '@/components/layout/PageMeta';
import { bundledMedia } from '@/lib/assets/assetUrl';
import { pageReleaseContext } from '@/lib/assets/pageReleaseContext';
import { dashboardMember, dashboardEnv } from '@/lib/dashboard/access';
import { editorCatalog } from '@/lib/dashboard/campaignCatalog';
import { keepQuery } from '@/lib/routes/keepQuery';

export const getServerSideProps: GetServerSideProps<DashboardProps> = async ({ req, res, query, resolvedUrl }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const member = await dashboardMember(dashboardEnv(), req.headers);
  if (!member) return { notFound: true };
  if (member.languages !== null) return { redirect: { destination: keepQuery('/dashboard/translations', resolvedUrl), permanent: false } };
  try {
    const catalog = await editorCatalog();
    const id = query.history;
    const found = typeof id === 'string' && catalog.edits.some(edit => edit.id === id);
    // The editor API can serve older tabs. Only this page shares its bundle's media maps.
    const release = catalog.release && pageReleaseContext(catalog.release, bundledMedia);
    return { props: { catalog: { ...catalog, release }, ...(found && { historyId: id }) } };
  } catch { res.statusCode = 503; return { props: { catalog: null } }; }
};

export default function CampaignDashboardPage(props: DashboardProps) {
  return <>
    <PageMeta title="Arkpedia admin" description="Edit campaigns, operator guides and published pages." path="/dashboard/campaigns" />
    <CampaignDashboard {...props} />
  </>;
}
