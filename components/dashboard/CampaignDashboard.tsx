import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { ContentContext } from '@/lib/content/context';
import { ICONS } from '@/components/layout/NavIcons';
import CampaignRotations from '@/components/dashboard/CampaignRotations';
import RecentCampaignChanges from '@/components/dashboard/RecentCampaignChanges';
import PageVisibility from '@/components/dashboard/PageVisibility';
import ReleaseQueue, { type ReleaseQueueClient } from '@/components/dashboard/ReleaseQueue';
import styles from '@/components/dashboard/CampaignEditor.module.css';
import navigationStyles from '@/components/dashboard/NavigationEditor.module.css';
import CampaignEditor, { type Catalog } from '@/components/dashboard/CampaignEditor';
import PageHeader from '@/components/ui/PageHeader';

const OperatorGuides = dynamic(() => import('@/components/dashboard/OperatorGuides'), { ssr: false });
const VideoPlacements = dynamic(() => import('@/components/dashboard/VideoPlacements'), { ssr: false });
const PollControls = dynamic(() => import('@/components/dashboard/PollControls'), { ssr: false });
const PageMaintenance = dynamic(() => import('@/components/dashboard/PageMaintenance'), { ssr: false });
const NavigationEditor = dynamic(() => import('@/components/dashboard/NavigationEditor'), { ssr: false });
const SkinShopReview = dynamic(() => import('@/components/dashboard/SkinShopReview'), { ssr: false });
const SiteUpdates = dynamic(() => import('@/components/dashboard/SiteUpdates'), { ssr: false });
const OfflineEvents = dynamic(() => import('@/components/dashboard/OfflineEvents'), { ssr: false });

export interface DashboardProps { catalog: Catalog | null; historyId?: string; sample?: boolean; sampleReleases?: ReleaseQueueClient }

const sections = [
  { value: 'campaigns', label: 'Ad Campaigns', icon: ICONS.grid },
  { value: 'guides', label: 'Operator guides', icon: ICONS.profile },
  { value: 'videos', label: 'Videos', icon: ICONS.world },
  { value: 'polls', label: 'Polls', icon: ICONS.polls },
  { value: 'navigation', label: 'Navigation', icon: ICONS.grid },
  { value: 'releases', label: 'Releases', icon: ICONS.history },
  { value: 'maintenance', label: 'Maintenance', icon: ICONS.base },
] as const;

const campaignViews = [
  { value: 'campaigns', label: 'Campaigns' },
  { value: 'rotation', label: 'Rotation' },
  { value: 'recent', label: 'Recent changes' },
] as const;

const releaseViews = [
  { value: 'queue', label: 'Queue' },
  { value: 'announcements', label: 'Announcements' },
  { value: 'skin-planner', label: 'Skin Planner' },
  { value: 'offline-events', label: 'Offline events' },
] as const;

const navigationViews = [{ value: 'menu', label: 'Menu layout' }, { value: 'unlisted', label: 'Unlisted pages' }] as const;

export default function CampaignDashboard({ catalog, historyId, sample = false, sampleReleases }: DashboardProps) {
  const router = useRouter();
  const view = router.query.tab;
  const options = sections;
  const tab = view === 'updates' ? 'releases' : view === 'visibility' ? 'navigation' : options.find(section => section.value === view)?.value ?? 'campaigns';
  const navigationView = view === 'visibility' || router.query.view === 'unlisted' ? 'unlisted' : 'menu';
  const campaignView = campaignViews.find(option => option.value === view)?.value ?? 'campaigns';
  const releaseView = view === 'updates' ? 'announcements' : releaseViews.find(option => option.value === router.query.view)?.value ?? 'queue';
  const announcementsActive = tab === 'releases' && releaseView === 'announcements';
  const queueActive = tab === 'releases' && releaseView === 'queue';
  const [openedGuides, setOpenedGuides] = useState(tab === 'guides');
  const [openedVideos, setOpenedVideos] = useState(tab === 'videos');
  const [openedPolls, setOpenedPolls] = useState(tab === 'polls');
  const [openedAnnouncements, setOpenedAnnouncements] = useState(announcementsActive);
  const offlineEventsActive = tab === 'releases' && releaseView === 'offline-events';
  const [openedOfflineEvents, setOpenedOfflineEvents] = useState(offlineEventsActive);
  const [openedQueue, setOpenedQueue] = useState(queueActive);
  const [openedMaintenance, setOpenedMaintenance] = useState(tab === 'maintenance');
  const [openedNavigation, setOpenedNavigation] = useState(tab === 'navigation' && navigationView === 'menu');
  const [historyTarget, setHistoryTarget] = useState<{ id: string; seq: number } | null>(
    historyId ? { id: historyId, seq: 0 } : null,
  );

  function selectView(value: string, subview?: string) {
    // Keep in-progress drafts and release notes when switching sections.
    if (tab === 'videos') setOpenedVideos(true);
    if (tab === 'polls') setOpenedPolls(true);
    if (announcementsActive) setOpenedAnnouncements(true);
    if (queueActive) setOpenedQueue(true);
    if (offlineEventsActive) setOpenedOfflineEvents(true);
    if (tab === 'navigation' && navigationView === 'menu') setOpenedNavigation(true);
    const query = subview && subview !== 'queue' ? { tab: value, view: subview } : { tab: value };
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

  const title = sample ? 'Admin Preview' : 'Arkpedia admin';
  return <div className={styles.dashboardShell}>
    <PageHeader eyebrow="Arkpedia // Editorial workspace" title={title} slim compact />
    {sample && <div className={styles.workspace}><p className="notice">This Preview uses sample data. Draft edits stay in this tab.</p></div>}
    <Tabs id="dashboard" label="Admin sections" className={styles.tabStrip} options={options} value={tab} onChange={value => {
      if (value === 'guides') setOpenedGuides(true);
      if (value === 'polls') setOpenedPolls(true);
      if (value === 'maintenance') setOpenedMaintenance(true);
      selectView(value);
    }} />
    <div {...tabPanelProps('dashboard', 'campaigns')} hidden={tab !== 'campaigns'}>
      <Tabs id="dashboard-campaigns" label="Ad campaign views" className={`${styles.tabStrip} ${styles.subTabs}`}
        options={campaignViews} value={campaignView} onChange={selectView} />
      <div {...tabPanelProps('dashboard-campaigns', 'campaigns')} hidden={campaignView !== 'campaigns'}>
        {catalog ? <CampaignEditor initial={catalog} historyId={historyId} historyTarget={historyTarget} /> : <p role="alert">Campaign storage is unavailable.</p>}
      </div>
      <div {...tabPanelProps('dashboard-campaigns', 'rotation')} hidden={campaignView !== 'rotation'}>
        <CampaignRotations active={tab === 'campaigns' && campaignView === 'rotation'} />
      </div>
      <div {...tabPanelProps('dashboard-campaigns', 'recent')} hidden={campaignView !== 'recent'}>
        {tab === 'campaigns' && campaignView === 'recent' && <RecentCampaignChanges base={catalog?.base} historyPath={router.pathname} onOpenHistory={openCampaignHistory} />}
      </div>
    </div>
    <div {...tabPanelProps('dashboard', 'guides')} hidden={tab !== 'guides'}>
      {(tab === 'guides' || openedGuides) && <ContentContext.Provider value={catalog?.release ?? null}><OperatorGuides sample={sample} onManageVideos={name => {
        setOpenedGuides(true); setOpenedVideos(true);
        void router.replace({ pathname: router.pathname, query: { tab: 'videos', target: 'operator:' + name } }, undefined, { shallow: true, scroll: false });
      }} /></ContentContext.Provider>}
    </div>
    <div {...tabPanelProps('dashboard', 'videos')} hidden={tab !== 'videos'}>
      {(tab === 'videos' || openedVideos) && <VideoPlacements initialTarget={typeof router.query.target === 'string' ? router.query.target : undefined} />}
    </div>
    <div {...tabPanelProps('dashboard', 'polls')} hidden={tab !== 'polls'}>
      {(tab === 'polls' || openedPolls) && <PollControls sample={sample} />}
    </div>
    <div {...tabPanelProps('dashboard', 'navigation')} hidden={tab !== 'navigation'}>
      <Tabs id="dashboard-navigation" label="Navigation views" className={`${styles.tabStrip} ${styles.subTabs}`}
        options={navigationViews} value={navigationView} onChange={value => selectView('navigation', value)} />
      <section {...tabPanelProps('dashboard-navigation', 'menu')} className={navigationStyles.workspace} hidden={navigationView !== 'menu'}>
        {(tab === 'navigation' && navigationView === 'menu' || openedNavigation) && <NavigationEditor sample={sample} />}
      </section>
      <section {...tabPanelProps('dashboard-navigation', 'unlisted')} className={navigationStyles.workspace} hidden={navigationView !== 'unlisted'}>
        {tab === 'navigation' && navigationView === 'unlisted' && <PageVisibility sample={sample} />}
      </section>
    </div>
    <div {...tabPanelProps('dashboard', 'releases')} hidden={tab !== 'releases'}>
      <Tabs id="dashboard-releases" label="Release views" className={`${styles.tabStrip} ${styles.subTabs}`}
        options={releaseViews} value={releaseView} onChange={value => selectView('releases', value)} />
      <div {...tabPanelProps('dashboard-releases', 'queue')} hidden={releaseView !== 'queue'}>
        {(queueActive || openedQueue) && <ReleaseQueue client={sampleReleases} demo={sample} />}
      </div>
      <div {...tabPanelProps('dashboard-releases', 'skin-planner')} hidden={releaseView !== 'skin-planner'}>
        {tab === 'releases' && releaseView === 'skin-planner' && <SkinShopReview />}
      </div>
      <div {...tabPanelProps('dashboard-releases', 'offline-events')} hidden={releaseView !== 'offline-events'}>
        {(offlineEventsActive || openedOfflineEvents) && <OfflineEvents demo={sample} />}
      </div>
      <div {...tabPanelProps('dashboard-releases', 'announcements')} hidden={releaseView !== 'announcements'}>
        {(announcementsActive || openedAnnouncements) && <SiteUpdates active={announcementsActive} />}
      </div>
    </div>
    <div {...tabPanelProps('dashboard', 'maintenance')} hidden={tab !== 'maintenance'}>
      {(tab === 'maintenance' || openedMaintenance) && <PageMaintenance active={tab === 'maintenance'} />}
    </div>
  </div>;
}
