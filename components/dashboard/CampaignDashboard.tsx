import { useEffect, useState, type JSX } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { ContentContext } from '@/lib/content/context';
import AdminShell, { adminPanelProps } from '@/components/dashboard/admin/AdminShell';
import { adminViewQuery, resolveAdminView, type AdminViewKey } from '@/components/dashboard/admin/adminViews';
import type { ReleaseQueueClient } from '@/components/dashboard/releaseQueueClient';
import type { Catalog } from '@/components/dashboard/CampaignEditor';

const CampaignRotations = dynamic(() => import('@/components/dashboard/CampaignRotations'), { ssr: false });
const RecentCampaignChanges = dynamic(() => import('@/components/dashboard/RecentCampaignChanges'), { ssr: false });
const PageVisibility = dynamic(() => import('@/components/dashboard/PageVisibility'), { ssr: false });
const ReleaseQueue = dynamic(() => import('@/components/dashboard/ReleaseQueue'), { ssr: false });
const CampaignEditor = dynamic(() => import('@/components/dashboard/CampaignEditor'), { ssr: false });
const OperatorGuides = dynamic(() => import('@/components/dashboard/OperatorGuides'), { ssr: false });
const VideoPlacements = dynamic(() => import('@/components/dashboard/VideoPlacements'), { ssr: false });
const PollControls = dynamic(() => import('@/components/dashboard/PollControls'), { ssr: false });
const PageMaintenance = dynamic(() => import('@/components/dashboard/PageMaintenance'), { ssr: false });
const NavigationEditor = dynamic(() => import('@/components/dashboard/NavigationEditor'), { ssr: false });
const SkinShopReview = dynamic(() => import('@/components/dashboard/SkinShopReview'), { ssr: false });
const SiteUpdates = dynamic(() => import('@/components/dashboard/SiteUpdates'), { ssr: false });
const OfflineEvents = dynamic(() => import('@/components/dashboard/OfflineEvents'), { ssr: false });
const SiteLanguages = dynamic(() => import('@/components/dashboard/SiteLanguages'), { ssr: false });
const AdminOverview = dynamic(() => import('@/components/dashboard/AdminOverview'), { ssr: false });
const MusicMetadata = dynamic(() => import('@/components/dashboard/MusicMetadata'), { ssr: false });

export interface DashboardProps { catalog: Catalog | null; historyId?: string; sample?: boolean; sampleReleases?: ReleaseQueueClient }

export default function CampaignDashboard({ catalog, historyId, sample = false, sampleReleases }: DashboardProps) {
  const router = useRouter();
  const current = resolveAdminView(router.query);
  // A view stays mounted once it has been opened, hidden while another is shown, so an
  // unsaved draft or release note is still there when the editor comes back to it.
  const [opened, setOpened] = useState<ReadonlySet<AdminViewKey>>(() => new Set([current]));
  useEffect(() => {
    setOpened(prev => (prev.has(current) ? prev : new Set(prev).add(current)));
  }, [current]);
  const [historyTarget, setHistoryTarget] = useState<{ id: string; seq: number } | null>(
    historyId ? { id: historyId, seq: 0 } : null,
  );

  const shown = (key: AdminViewKey) => current === key;
  const kept = (key: AdminViewKey) => current === key || opened.has(key);

  function selectView(key: AdminViewKey) {
    void router.replace({ pathname: router.pathname, query: adminViewQuery(key) }, undefined, { shallow: true, scroll: false });
  }

  function navigateQuery(query: Record<string, string>) {
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  }

  function openCampaignHistory(id: string) {
    setHistoryTarget(prev => ({ id, seq: (prev?.seq ?? 0) + 1 }));
    void router.replace(
      { pathname: router.pathname, query: { tab: 'campaigns', history: id } },
      undefined,
      { shallow: true, scroll: false },
    );
  }

  // Art resolves against the release the catalogue was read from; without one (the
  // sample) the page's own release context stays in force.
  const guides = <OperatorGuides sample={sample} onManageVideos={name => {
    void router.replace({ pathname: router.pathname, query: { tab: 'videos', target: 'operator:' + name } }, undefined, { shallow: true, scroll: false });
  }} />;

  const videos = <VideoPlacements
    initialTarget={typeof router.query.target === 'string' ? router.query.target : undefined}
    initialSection={router.query.section === 'channels' ? 'channels' : 'placements'}
    onSectionChange={section => {
      const query: Record<string, string> = { tab: 'videos' };
      if (section === 'channels') query.section = 'channels';
      else if (typeof router.query.target === 'string') query.target = router.query.target;
      void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    }}
    sample={sample}
  />;
  // A view that shows operator faces reads them from the release the catalogue came from.
  const inRelease = (view: JSX.Element) => (catalog?.release ? <ContentContext.Provider value={catalog.release}>{view}</ContentContext.Provider> : view);

  return <AdminShell title={sample ? 'Admin Preview' : 'Arkpedia admin'} current={current} pathname={router.pathname} onSelect={selectView} onNavigate={navigateQuery} sample={sample}
    banner={sample ? <p className="notice">This Preview uses sample data. Draft edits stay in this tab.</p> : undefined}>
    <div {...adminPanelProps('overview')} hidden={!shown('overview')}>
      {kept('overview') && inRelease(<AdminOverview active={shown('overview')} sample={sample} releases={sampleReleases} campaigns={catalog} />)}
    </div>
    <div {...adminPanelProps('queue')} hidden={!shown('queue')}>
      {kept('queue') && <ReleaseQueue client={sampleReleases} demo={sample} />}
    </div>
    <div {...adminPanelProps('announcements')} hidden={!shown('announcements')}>
      {kept('announcements') && <SiteUpdates active={shown('announcements')} sample={sample} />}
    </div>
    <div {...adminPanelProps('maintenance')} hidden={!shown('maintenance')}>
      {kept('maintenance') && <PageMaintenance active={shown('maintenance')} sample={sample} />}
    </div>
    <div {...adminPanelProps('guides')} hidden={!shown('guides')}>
      {kept('guides') && inRelease(guides)}
    </div>
    <div {...adminPanelProps('videos')} hidden={!shown('videos')}>
      {kept('videos') && inRelease(videos)}
    </div>
    <div {...adminPanelProps('music')} hidden={!shown('music')}>
      {kept('music') && inRelease(<MusicMetadata />)}
    </div>
    <div {...adminPanelProps('skin-planner')} hidden={!shown('skin-planner')}>
      {shown('skin-planner') && inRelease(<SkinShopReview sample={sample} />)}
    </div>
    <div {...adminPanelProps('offline-events')} hidden={!shown('offline-events')}>
      {kept('offline-events') && <OfflineEvents demo={sample} />}
    </div>
    <div {...adminPanelProps('polls')} hidden={!shown('polls')}>
      {kept('polls') && <PollControls sample={sample} />}
    </div>
    <div {...adminPanelProps('menu')} hidden={!shown('menu')}>
      {kept('menu') && <NavigationEditor sample={sample} />}
    </div>
    <div {...adminPanelProps('unlisted')} hidden={!shown('unlisted')}>
      {shown('unlisted') && <PageVisibility sample={sample} />}
    </div>
    <div {...adminPanelProps('languages')} hidden={!shown('languages')}>
      {kept('languages') && <SiteLanguages active={shown('languages')} sample={sample} />}
    </div>
    <div {...adminPanelProps('campaigns')} hidden={!shown('campaigns')}>
      {kept('campaigns') && (catalog ? <CampaignEditor initial={catalog} historyId={historyId} historyTarget={historyTarget} /> : <p role="alert">Campaign storage is unavailable.</p>)}
    </div>
    <div {...adminPanelProps('rotation')} hidden={!shown('rotation')}>
      {kept('rotation') && <CampaignRotations active={shown('rotation')} />}
    </div>
    <div {...adminPanelProps('recent')} hidden={!shown('recent')}>
      {shown('recent') && inRelease(<RecentCampaignChanges base={catalog?.base} edits={catalog?.edits} historyPath={router.pathname} onOpenHistory={openCampaignHistory} />)}
    </div>
  </AdminShell>;
}
