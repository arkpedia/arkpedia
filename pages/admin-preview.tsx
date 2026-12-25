import { unpackPageProps } from '@/lib/content/pageRows';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import CampaignDashboard from '@/components/dashboard/CampaignDashboardClient';
import { DashboardRequest } from '@/components/dashboard/DashboardRequest';
import { skinShopReviewDemo } from '@/components/dashboard/skinShopReviewDemo';
import { releaseQueueDemo } from '@/components/dashboard/releaseQueueDemo';
import type { Catalog } from '@/components/dashboard/CampaignEditor';
import type { SponsorArtwork, SponsorCampaign } from '@/lib/sponsors/campaigns';
import type { RotationPlans, RotationSlot, RotationTurn } from '@/lib/sponsors/rotation';
import type { CampaignRevision } from '@/lib/dashboard/campaignStore';
import type { UpdateContent, UpdateDraft } from '@/lib/site-updates/types';
import { announcementEdits, announcementLines, isAnnouncementLanguage } from '@/lib/site-updates/translations';
import type { ContentTranslation } from '@/lib/i18n/guideText';
import { dashboardEnv } from '@/lib/dashboard/access';
import { guideFields, guideOperator, guideRoster, type GuideDocument, type GuideField, type GuideRosterRow, type GuideValue } from '@/lib/dashboard/operatorGuide';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { Operator } from '@/lib/operators/operatorTypes';
import { normalizeRefreshPath, REFRESH_PAGES, VERSION_CHECK_PAGES, type MaintenanceStatus } from '@/lib/dashboard/refreshPages';
import {
  isValidYouTubeChannelId,
  mergeYouTubeChannels,
  parseChannelInput,
  type YouTubeChannelEdit,
} from '@/lib/dashboard/youtubeChannels';
import { STORY_MAP_REFRESH_PATH, STORY_MAP_RUN_TITLE, storyMapPhaseMoving, type StoryMapPhase, type StoryMapRefreshStatus } from '@/lib/dashboard/storyMapRefresh';
import { defaultNavigation, type NavigationSettings } from '@/lib/nav/navigationSettings';
import { defaultPageVisibility, managedPages, type ManagedPage, type PageVisibilitySetting } from '@/lib/page-visibility/settings';
import { defaultPollSettings, type PollSettings } from '@/lib/polls/settings';
import { PREVIEW_ORIGIN } from '@/lib/release-queue/types';
import type { AdminSummary, SummaryFeedRow } from '@/lib/dashboard/summary';
import type { ShopReviewStatus } from '@/lib/skin-shop-review/model';
import { parseStreamSafeChange, type StreamSafeEdit } from '@/lib/dashboard/musicStreamSafe';

const campaign: SponsorCampaign = {
  id: 'lootbar-violet-orchid', sponsor: 'LootBar', status: 'active', url: 'https://www.lootbar.com/shop/kukkikaze',
  startAt: null, endAt: null, placements: ['home', 'header', 'support'],
  image: '/advertisements/lootbar/violet-orchid-page-banner.webp', alt: 'LootBar Violet Orchid page artwork', width: 1800, height: 400,
  mainArtwork: { image: '/advertisements/lootbar/violet-orchid-main.webp', alt: 'LootBar Violet Orchid main artwork', width: 1920, height: 640 },
  mobileArtwork: { image: '/advertisements/lootbar/violet-orchid-mobile.webp', alt: 'LootBar Violet Orchid mobile artwork', width: 900, height: 200 },
};
// A second banner in the page slot, so the sample's rotation has a loop to show.
const second: SponsorCampaign = {
  id: 'lootbar-azure-dream', bannerPoolId: 'SINGLE_EN_43_0_1', sponsor: 'LootBar', status: 'active', url: campaign.url, startAt: null, endAt: null, placements: ['header'],
  image: '/advertisements/lootbar/violet-orchid-main.webp', alt: 'LootBar Azure Dream page artwork', width: 1920, height: 640,
};
const change = { id: campaign.id, sponsor: campaign.sponsor, revision: 1, actor: 'Sample editor',
  updatedAt: '2026-11-27T12:00:00Z', cleared: false, changes: ['Page artwork'] };
const catalog: Catalog = {
  base: [campaign, second], edits: [{ id: campaign.id, revision: 1, followsRelease: true, campaign }],
  events: [], banners: [
    { id: 'LINKAGE_EN_42_0_5', name: 'Hunters of the Umbral Wilds', startAt: '2026-11-16T15:00:00Z', endAt: '2026-11-30T11:00:00Z', datamined: false },
    { id: 'SINGLE_EN_43_0_1', name: 'Deterministic Chaos', startAt: '2026-12-17T15:00:00Z', endAt: '2026-12-31T11:00:00Z', datamined: false },
  ], groups: { [campaign.id]: 'Live now', [second.id]: 'Live now' },
};

interface SampleCampaignSave {
  action?: string; slot?: RotationSlot; turns?: RotationTurn[]; id?: string; revision: number; campaign?: SponsorCampaign | null;
  followsRelease?: boolean; mainUpload?: string; desktopUpload?: string; mobileUpload?: string;
}

/** The sample's campaign storage: saves, removals and rotations kept in this tab, answered
 *  in the shapes the real route returns, so the editor's confirmations can be tried. */
function createSampleCampaigns() {
  let current = catalog;
  const plans: RotationPlans = {};
  const recent = new Map([[change.id, change]]);
  const history = new Map<string, CampaignRevision[]>([[campaign.id, [{ ...change, campaign }]]]);
  const uploaded = <T extends SponsorArtwork>(art: T, upload?: string): T => (upload ? { ...art, image: `data:image/webp;base64,${upload}` } : art);
  return (url: URL, init?: RequestInit): Response => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as SampleCampaignSave;
      if (body.action === 'rotation' && body.slot) {
        const revision = plans[body.slot]?.revision ?? 0;
        if (revision !== body.revision) return Response.json({ error: 'Another editor saved this rotation.' }, { status: 409 });
        const plan = { revision: revision + 1, turns: body.turns ?? [] };
        plans[body.slot] = plan;
        return Response.json(plan);
      }
      const id = body.id ?? '';
      const before = current.edits.find(edit => edit.id === id);
      if (!id || (before?.revision ?? 0) !== body.revision) {
        return Response.json({ error: 'This campaign changed in another session. Refresh before saving.' }, { status: 409 });
      }
      const saved = body.campaign ? {
        ...uploaded(body.campaign, body.desktopUpload),
        ...(body.campaign.mainArtwork && { mainArtwork: uploaded(body.campaign.mainArtwork, body.mainUpload) }),
        ...(body.campaign.mobileArtwork && { mobileArtwork: uploaded(body.campaign.mobileArtwork, body.mobileUpload) }),
      } : null;
      const revision = body.revision + 1;
      const groups = { ...current.groups };
      if (saved) groups[id] = saved.status === 'draft' ? 'Drafts' : saved.status === 'ended' ? 'Paused' : saved.eventActivityId ? 'Waiting for Global dates' : 'Live now';
      else if (current.base.some(row => row.id === id)) groups[id] = 'Live now';
      else delete groups[id];
      current = { ...current, groups, edits: [...current.edits.filter(edit => edit.id !== id), { id, revision, followsRelease: !!body.followsRelease, campaign: saved }] };
      const row = { id, sponsor: saved?.sponsor ?? before?.campaign?.sponsor ?? '', revision, actor: 'Sample editor',
        updatedAt: new Date().toISOString(), cleared: !saved, changes: [] };
      recent.set(id, row);
      history.set(id, [{ ...row, campaign: saved }, ...(history.get(id) ?? [])]);
      return Response.json(current);
    }
    if (url.searchParams.get('view') === 'rotation') {
      const live = current.base.map(row => current.edits.find(edit => edit.id === row.id)?.campaign ?? row)
        .concat(current.edits.flatMap(edit => (edit.campaign && !current.base.some(row => row.id === edit.id) ? [edit.campaign] : [])))
        // The sample rotation always demonstrates a loop, independent of today's date.
        .filter(row => row.status === 'active').map(({ bannerPoolId: _pool, ...row }) => row);
      return Response.json({ table: { version: 1, campaigns: live }, plans });
    }
    if (url.searchParams.get('view') === 'recent') {
      return Response.json([...recent.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    }
    const versions = history.get(url.searchParams.get('history') ?? '');
    if (versions) return Response.json({ versions, nextBefore: null });
    return url.searchParams.has('history') ? Response.json({ versions: [], nextBefore: null }) : Response.json(current);
  };
}

const SAMPLE_PUBLISHED_SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9011223344556677889900aabbccddeeff';
const SAMPLE_STALE_SHA = '00112233445566778899aabbccddeeffa1b2c3d4e5f60718293a4b5c6d7e8f90';

function createSampleGuide(name: string): GuideDocument {
  const s1Source: GuideValue = {
    kind: 'mastery',
    entries: [
      { mastery: 'm3', priority: 'main', order: '1st', explanation: 'Core skill for consistent DPS uptime.' },
    ],
  };
  const s2Source: GuideValue = { kind: 'mastery', entries: [] };
  const videoSource: GuideValue = {
    kind: 'video',
    label: `${name} Complete Guide & Mastery Showcase`,
    creator: 'Sample Guide Creator',
  };
  return {
    name,
    fields: [
      { key: 's1', title: 'Skill 1 · Tactical Chant γ', source: s1Source, value: s1Source, revision: 0, customized: false },
      { key: 's2', title: 'Skill 2 · Spirit Burst', source: s2Source, value: s2Source, revision: 0, customized: false },
      { key: 'video:dQw4w9WgXcQ', title: videoSource.label, source: videoSource, value: videoSource, revision: 0, customized: false },
    ],
  };
}

/** A public page's own data, as the reader's browser loads it: the sample's source for real records. */
async function publicPageProps<P extends object>(path: string): Promise<P | null> {
  try {
    const build = (window as unknown as { __NEXT_DATA__?: { buildId?: string } }).__NEXT_DATA__?.buildId;
    if (!build) return null;
    const response = await fetch(`/_next/data/${build}${path}.json`);
    if (!response.ok) return null;
    const { pageProps } = await response.json();
    return pageProps ? unpackPageProps<P>(pageProps) : null;
  } catch { return null; }
}

/** The operator's real skills and published recommendations, so the sample shows the
 *  editor as it is used. Falls back to an invented guide when the page data is unavailable. */
async function loadSampleGuide(name: string): Promise<GuideDocument> {
  const page = await publicPageProps<{ operator?: Operator }>(operatorHref(name, null));
  const op = page?.operator;
  return op?.name ? { name: op.name, operator: guideOperator(op), fields: guideFields(op, []) } : createSampleGuide(name);
}

const SAMPLE_ACTOR = 'Sample editor';
const MINUTE = 60_000;

/** The sample's recent changes: a few from before this tab opened, then whatever is saved in it. */
function sampleFeed(now: number): SummaryFeedRow[] {
  const row = (minutes: number, rest: Omit<SummaryFeedRow, 'at' | 'actor'>): SummaryFeedRow => ({ ...rest, at: now - minutes * MINUTE, actor: SAMPLE_ACTOR });
  return [
    row(12, { kind: 'guide-edited', subject: 'Surtr', detail: 's3', operator: true }),
    row(130, { kind: 'release-queued', subject: 'Sample planner and schedule update', detail: '#172' }),
    row(310, { kind: 'campaign-saved', subject: campaign.id, campaign: campaign.id, detail: 'Page artwork' }),
    row(26 * 60, { kind: 'release-published', subject: 'Skin Planner shop dates', detail: '#171' }),
    row(50 * 60, { kind: 'announcement-draft', subject: 'Sample site update' }),
    row(75 * 60, { kind: 'video-saved', subject: 'Exusiai', detail: 'Sample showcase', operator: true }),
    row(100 * 60, { kind: 'event-published', subject: 'Sample convention' }),
  ];
}

/** No Preview request reaches the private dashboard APIs. */
function createSampleRequest(): typeof fetch {
  let videos: ReturnType<typeof import('@/components/dashboard/videoPlacementsDemo').createVideoPlacementsDemo> | undefined;
  let languages: ReturnType<typeof import('@/components/dashboard/siteLanguagesDemo').createSiteLanguagesDemo> | undefined;
  let guideText: ReturnType<typeof import('@/components/dashboard/guideTextDemo').createGuideTextDemo> | undefined;
  const guideIds = new Map<string, string>();
  let navigation: NavigationSettings = { layout: defaultNavigation, revision: 0 };
  const visibility = new Map<PageVisibilitySetting['id'], PageVisibilitySetting>(
    (Object.keys(managedPages) as ManagedPage[]).map(id => [id, defaultPageVisibility(id)]),
  );
  let polls: PollSettings[] = defaultPollSettings();
  const guides = new Map<string, GuideDocument>();
  const announcementTranslations = new Map<string, ContentTranslation[]>();
  let roster: GuideRosterRow[] | null = null;
  // Stream-safe verdicts kept in this tab only: the Music tab's sample (no database here).
  const musicEdits = new Map<string, StreamSafeEdit>();
  const checkedSet = new Set<string>(VERSION_CHECK_PAGES);
  const maintenance: MaintenanceStatus = {
    published: SAMPLE_PUBLISHED_SHA,
    checkedAt: new Date().toISOString(),
    historyAvailable: true,
    pages: REFRESH_PAGES.map((route, idx) => ({
      route,
      href: `${PREVIEW_ORIGIN}${route}`,
      served: checkedSet.has(route) ? (idx === 1 ? SAMPLE_STALE_SHA : SAMPLE_PUBLISHED_SHA) : null,
      lastRefresh: idx === 0 ? new Date(Date.now() - 3_600_000).toISOString() : null,
      versionChecked: checkedSet.has(route),
    })),
  };
  const sampleBaseChannels = [
    { id: 'UC_sampleKyoStinV0000001', label: 'KyoStinV' },
    { id: 'UC_sampleEckogen00000002', label: 'Eckogen' },
    { id: 'UC_sampleKukkikaze000003', label: 'Kukkikaze' },
  ];
  const sampleChannelEdits = new Map<string, YouTubeChannelEdit>();
  // The story map refresh, simulated: a started run moves through import to waiting-compile,
  // and either the simulated watcher or a manual "Compile & release" compiles and publishes it.
  let storyMapRun: { createdAt: number; storyRefreshed: boolean } | null = null;
  let storyMapCompile: { createdAt: number; storyRefreshed: boolean } | null = null;
  const storyMapStatus = (): StoryMapRefreshStatus => {
    const now = Date.now();
    const checkedAt = new Date(now).toISOString();
    const base = { configured: true, compileConfigured: true, busy: null, published: SAMPLE_PUBLISHED_SHA, checkedAt };
    const importElapsed = storyMapRun ? now - storyMapRun.createdAt : Infinity;
    const importActive = !!storyMapRun && importElapsed < 25_000;
    const run = storyMapRun ? {
      id: 1,
      title: STORY_MAP_RUN_TITLE,
      status: importElapsed < 10_000 ? 'queued' : importElapsed < 25_000 ? 'in_progress' : 'completed',
      conclusion: importActive ? null : 'success',
      url: 'https://github.com/arkpedia/arkpedia-data/actions',
      createdAt: new Date(storyMapRun.createdAt).toISOString(),
      updatedAt: checkedAt,
      startedAt: new Date(storyMapRun.createdAt).toISOString(),
    } : null;
    // If no manual compile was started yet, simulate the watcher picking up the import after 20 s.
    const autoCompileStart = storyMapRun && importElapsed >= 45_000 ? storyMapRun.createdAt + 45_000 : null;
    const compileStart = storyMapCompile?.createdAt ?? autoCompileStart;
    const compileElapsed = compileStart !== null ? now - compileStart : Infinity;
    const compileRun = compileStart !== null ? {
      id: 2,
      title: 'Prepare content release',
      status: compileElapsed < 20_000 ? 'in_progress' : 'completed',
      conclusion: compileElapsed < 20_000 ? null : 'success',
      url: 'https://github.com/arkpedia/arkpedia/actions/workflows/prepare-content.yml',
      createdAt: new Date(compileStart).toISOString(),
      updatedAt: checkedAt,
      startedAt: new Date(compileStart).toISOString(),
    } : null;
    let phase: StoryMapPhase = 'idle';
    if (storyMapRun && importElapsed < 10_000) phase = 'queued';
    else if (storyMapRun && importElapsed < 25_000) phase = 'importing';
    else if (compileRun && compileRun.status !== 'completed') phase = 'compiling';
    else if (compileRun) {
      const refreshed = !!(storyMapCompile?.storyRefreshed || storyMapRun?.storyRefreshed);
      phase = refreshed || compileElapsed > 120_000 ? 'live' : 'published';
    } else if (storyMapRun) {
      phase = 'waiting-compile';
    }
    return {
      ...base,
      phase,
      run,
      compileRun,
      storyServed: phase === 'idle' || phase === 'live' ? SAMPLE_PUBLISHED_SHA : SAMPLE_STALE_SHA,
    };
  };
  const campaigns = createSampleCampaigns();
  const drafts: UpdateDraft[] = [{ id: 'sample-update', revision: 1, publishedAt: null, images: [], major: false,
    title: 'Sample site update', body: 'Review the draft and open its preview before publishing.' }];
  const feed = sampleFeed(Date.now());
  const record = (row: Omit<SummaryFeedRow, 'at' | 'actor'>) => { feed.unshift({ ...row, at: Date.now(), actor: SAMPLE_ACTOR }); };
  return async (input, init) => {
    const url = new URL(String(input), 'https://preview.arkpedia.net');
    // What waits in the sample, counted from the same in-tab state its views edit, so a
    // save in one moves the sidebar's badge and the overview. Offline events keep their
    // sample inside their own view, so the summary names them as not read.
    if (url.pathname === '/api/dashboard/summary') {
      const now = Date.now();
      const queue = await releaseQueueDemo.load();
      const builds = (state: string) => queue.entries.filter(entry => entry.state === state).length;
      const review = await skinShopReviewDemo().json() as ShopReviewStatus;
      const sponsors = await campaigns(new URL('/api/dashboard/campaigns', url)).json() as Catalog;
      const summary: AdminSummary = {
        checkedAt: now,
        releases: { queued: builds('queued'), publishing: builds('publishing'), needsReview: builds('needs_review') },
        announcements: { drafts: drafts.filter(draft => draft.publishedAt === null).length },
        skinPlanner: { pending: !!review.candidate && review.candidate.id !== review.liveId, held: review.held, publishAt: review.publishAt },
        campaigns: { drafts: sponsors.edits.filter(edit => edit.campaign?.status === 'draft').length },
        pages: { scheduled: [...visibility.values()].filter(row => row.mode === 'scheduled' && Math.max(row.showAt ?? 0, row.hideAt ?? 0) > now).length },
        unavailable: ['offlineEvents'],
        ...(url.searchParams.get('feed') === '1' && { feed: feed.slice(0, 40) }),
      };
      return Response.json(summary);
    }
    if (url.pathname === '/api/dashboard/languages') {
      languages ??= (await import('@/components/dashboard/siteLanguagesDemo')).createSiteLanguagesDemo();
      return languages(url, init);
    }
    if (url.pathname === '/api/dashboard/guide-text') {
      // The guide as this tab has it (edits included), with the operator's game id from its page.
      guideText ??= (await import('@/components/dashboard/guideTextDemo')).createGuideTextDemo(async name => {
        let doc = guides.get(name);
        if (!doc) { doc = await loadSampleGuide(name); guides.set(name, doc); }
        let id = guideIds.get(name);
        if (!id) {
          id = (await publicPageProps<{ operator?: Operator }>(operatorHref(name, null)))?.operator?.internalName ?? '';
          if (id) guideIds.set(name, id);
        }
        return id ? { id, fields: doc.fields } : null;
      });
      return guideText(url, init);
    }
    if (url.pathname === '/api/dashboard/videos') {
      videos ??= (await import('@/components/dashboard/videoPlacementsDemo')).createVideoPlacementsDemo();
      return videos(url, init);
    }
    if (url.pathname === '/api/dashboard/navigation') {
      if (init?.method === 'PUT') {
        const draft = JSON.parse(String(init.body)) as NavigationSettings;
        navigation = { ...draft, revision: draft.revision + 1 };
      }
      return Response.json(navigation);
    }
    if (url.pathname === '/api/dashboard/page-visibility') {
      if (init?.method === 'PUT') {
        const draft = JSON.parse(String(init.body)) as PageVisibilitySetting;
        const saved = { ...draft, revision: draft.revision + 1 };
        visibility.set(saved.id, saved);
        return Response.json(saved);
      }
      return Response.json([...visibility.values()]);
    }
    if (url.pathname === '/api/dashboard/polls') {
      if (init?.method === 'PUT') {
        const draft = JSON.parse(String(init.body)) as PollSettings;
        const current = polls.find(p => p.id === draft.id);
        if (!current || current.revision !== draft.revision) {
          return Response.json({ error: 'Another editor changed this poll. Reload its settings before saving.' }, { status: 409 });
        }
        const saved: PollSettings = { ...draft, revision: draft.revision + 1 };
        polls = polls.map(p => (p.id === saved.id ? saved : p));
        return Response.json(saved);
      }
      return Response.json(polls);
    }
    if (url.pathname === '/api/dashboard/operator-guides') {
      if (url.searchParams.get('view') === 'roster') {
        if (!roster) {
          const list = await publicPageProps<{ operators?: Parameters<typeof guideRoster>[0] }>('/operators');
          roster = Array.isArray(list?.operators) ? guideRoster(list.operators) : null;
        }
        if (!roster) return Response.json({ error: 'The operator list is unavailable.' }, { status: 503 });
        // The marks come from what was edited in this tab.
        const edited = new Map([...guides].map(([name, guide]) => [name, guide.fields.filter(field => field.customized && field.source.kind === 'mastery').length]));
        return Response.json(roster.map(row => (edited.get(row.name) ? { ...row, edited: edited.get(row.name) } : row)));
      }
      const name = url.searchParams.get('operator') ?? '';
      if (!name) return Response.json({ error: 'Operator name is required.' }, { status: 400 });
      let doc = guides.get(name);
      if (!doc) {
        doc = await loadSampleGuide(name);
        guides.set(name, doc);
      }
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { key: string; revision: number; source: GuideValue; value: GuideValue | null };
        const existing = doc.fields.find(f => f.key === body.key);
        if (!existing || existing.revision !== body.revision) {
          return Response.json({ error: 'This guide changed in another session. Reload before saving.' }, { status: 409 });
        }
        const updated: GuideField = {
          ...existing,
          value: body.value ?? existing.source,
          customized: body.value !== null,
          revision: existing.revision + 1,
        };
        doc = { ...doc, fields: doc.fields.map(f => (f.key === body.key ? updated : f)) };
        guides.set(name, doc);
        record({ kind: updated.customized ? 'guide-edited' : 'guide-restored', subject: name, detail: body.key, operator: true });
        return Response.json({ ...updated, refreshed: true });
      }
      return Response.json(doc);
    }
    if (url.pathname === '/api/dashboard/youtube-channels') {
      const merged = mergeYouTubeChannels(sampleBaseChannels, [...sampleChannelEdits.values()]);
      if (init?.method !== 'POST') {
        const counts = {
          active: merged.filter(ch => !ch.removed && ch.enabled).length,
          paused: merged.filter(ch => !ch.removed && !ch.enabled).length,
          removed: merged.filter(ch => ch.removed).length,
          total: merged.length,
        };
        return Response.json({ channels: merged, counts });
      }
      const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
      if (body.action === 'preview') {
        const parsed = parseChannelInput(String(body.input ?? ''));
        if (!parsed) return Response.json({ error: 'Enter a valid YouTube channel URL, @handle, or UC… channel ID.' }, { status: 400 });
        const channelId = parsed.kind === 'id' ? parsed.channelId : 'UC_samplePreviewChannel1';
        const label = parsed.kind === 'handle' ? parsed.handle.slice(1) : (merged.find(c => c.channelId === channelId)?.label ?? 'Sample Creator');
        return Response.json({
          preview: {
            channelId,
            label,
            feedOk: true,
            totalVideos: 3,
            arknightsCount: 2,
            videos: [
              { videoId: 'H3wLNgO_9UM', title: 'Arknights CCB #1 Low Rarity Guide', publishedAt: new Date().toISOString(), url: 'https://www.youtube.com/watch?v=H3wLNgO_9UM', matchesArknights: true },
              { videoId: 'fpMt0XkR1Sk', title: 'Arknights 7-18 Easy Clear', publishedAt: new Date().toISOString(), url: 'https://www.youtube.com/watch?v=fpMt0XkR1Sk', matchesArknights: true },
              { videoId: 'zr5CyrJvnq8', title: 'Channel Update Vlog', publishedAt: new Date().toISOString(), url: 'https://www.youtube.com/watch?v=zr5CyrJvnq8', matchesArknights: false },
            ],
          },
        });
      }
      const channelId = String(body.channelId ?? '');
      const revision = Number(body.revision ?? -1);
      if (!isValidYouTubeChannelId(channelId) || !Number.isSafeInteger(revision) || revision < 0) {
        return Response.json({ error: 'Check the channel ID and revision.' }, { status: 400 });
      }
      const existing = merged.find(ch => ch.channelId === channelId);
      if ((existing?.revision ?? 0) !== revision) {
        return Response.json({ error: 'Another editor changed this channel. Reload and try again.' }, { status: 409 });
      }
      if (body.action === 'revert') {
        sampleChannelEdits.delete(channelId);
        return Response.json({ reverted: true, pending: [] });
      }
      const next: YouTubeChannelEdit = {
        channelId,
        label: body.action === 'save' ? String(body.label ?? '').trim() : (existing?.label ?? channelId),
        enabled: body.action === 'save' ? Boolean(body.enabled) : (existing?.enabled ?? true),
        removed: body.action === 'remove' ? true : body.action === 'restore' ? false : (existing?.removed ?? false),
        revision: revision + 1,
        editor: SAMPLE_ACTOR,
        updatedAt: new Date().toISOString(),
      };
      sampleChannelEdits.set(channelId, next);
      return Response.json({ saved: next, pending: [] });
    }
    if (url.pathname === '/api/dashboard/maintenance') {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { action?: string; route?: string };
        if (body.action === 'refresh-release-routes') {
          const sampleSweep = [...VERSION_CHECK_PAGES, '/music', '/polls/tier-list', '/polls/chart-maker'];
          const nowIso = new Date().toISOString();
          for (const route of sampleSweep) {
            const page = maintenance.pages.find(p => p.route === route);
            if (page) {
              if (page.versionChecked) page.served = SAMPLE_PUBLISHED_SHA;
              page.lastRefresh = nowIso;
            }
          }
          maintenance.checkedAt = nowIso;
          return Response.json({ succeeded: sampleSweep, failed: [] });
        }
        const normalized = normalizeRefreshPath(body.route ?? '');
        if (!normalized) return Response.json({ error: 'Enter a valid root-relative public route to refresh.' }, { status: 400 });
        const page = maintenance.pages.find(p => p.route === normalized);
        const nowIso = new Date().toISOString();
        if (page) {
          if (page.versionChecked) page.served = SAMPLE_PUBLISHED_SHA;
          page.lastRefresh = nowIso;
        }
        if (normalized === '/story') {
          if (storyMapRun) storyMapRun.storyRefreshed = true;
          if (storyMapCompile) storyMapCompile.storyRefreshed = true;
        }
        maintenance.checkedAt = nowIso;
        return Response.json({ refreshed: normalized });
      }
      maintenance.checkedAt = new Date().toISOString();
      return Response.json({ ...maintenance, pages: maintenance.pages.map(p => ({ ...p })) });
    }
    if (url.pathname === STORY_MAP_REFRESH_PATH) {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as { action?: string };
        const current = storyMapStatus();
        if (body.action === 'compile') {
          if (current.phase === 'queued' || current.phase === 'importing') {
            return Response.json({ error: 'An import is currently running. Wait for it to finish before compiling.' }, { status: 409 });
          }
          if (current.phase === 'compiling') {
            return Response.json({ error: 'A content release compile is already running.' }, { status: 409 });
          }
          storyMapCompile = { createdAt: Date.now(), storyRefreshed: false };
          return Response.json({ started: true }, { status: 202 });
        }
        const moving = (storyMapRun || storyMapCompile) && storyMapPhaseMoving(current.phase);
        if (moving) return Response.json({ error: 'A story map refresh is already running.' }, { status: 409 });
        storyMapRun = { createdAt: Date.now(), storyRefreshed: false };
        storyMapCompile = null;
        return Response.json({ started: true }, { status: 202 });
      }
      return Response.json(storyMapStatus());
    }
    if (url.pathname === '/api/dashboard/skin-shop-review') return skinShopReviewDemo(init);
    if (url.pathname === '/api/dashboard/music') {
      if (init?.method === 'POST') {
        const change = parseStreamSafeChange(JSON.parse(String(init.body)));
        if (!change) return Response.json({ error: 'Choose a song and a Stream-safe setting.' }, { status: 400 });
        const existing = musicEdits.get(change.trackId);
        if ((existing?.revision ?? 0) !== change.revision) return Response.json({ error: 'Another editor changed this song. Reload and try again.' }, { status: 409 });
        const saved: StreamSafeEdit = { ...change, revision: change.revision + 1, editor: 'Sample editor', updatedAt: new Date().toISOString() };
        musicEdits.set(change.trackId, saved);
        return Response.json({ ...saved, refreshed: true });
      }
      return Response.json({ edits: [...musicEdits.values()] });
    }
    if (url.pathname === '/api/dashboard/site-updates') {
      if (init?.method === 'POST') {
        const command = JSON.parse(String(init.body)) as { action: string; id: string | null; revision: number; content: UpdateContent };
        if (command.action === 'translate') {
          const { id, revision, language, edits } = JSON.parse(String(init.body));
          const update = drafts.find(draft => draft.id === id && draft.publishedAt !== null);
          if (!update || update.revision !== revision || !isAnnouncementLanguage(language)) return Response.json({ error: 'Choose a published announcement and language.' }, { status: 409 });
          const changes = announcementEdits(id, update, edits);
          if (!changes) return Response.json({ error: 'Check the translated fields and their lengths.' }, { status: 400 });
          const key = `${id}:${language}`;
          const rows = new Map((announcementTranslations.get(key) ?? []).map(row => [row.key, row]));
          for (const change of changes) {
            if (change.value === null) rows.delete(change.key);
            else rows.set(change.key, { ...change, value: change.value });
          }
          const saved = [...rows.values()];
          announcementTranslations.set(key, saved);
          return Response.json({ lines: announcementLines(update, saved) });
        }
        if (command.action === 'delete' && command.id) {
          const idx = drafts.findIndex(d => d.id === command.id && d.revision === command.revision && d.publishedAt === null);
          if (idx === -1) return Response.json({ error: 'This draft changed.' }, { status: 409 });
          drafts.splice(idx, 1);
          return Response.json({ deleted: true });
        }
        if (command.action === 'publish' && command.id) {
          const idx = drafts.findIndex(d => d.id === command.id && d.revision === command.revision && d.publishedAt === null);
          if (idx === -1) return Response.json({ error: 'This draft changed.' }, { status: 409 });
          // Published in this tab only: the sample never writes to What's New.
          drafts[idx] = { ...drafts[idx], revision: command.revision + 1, publishedAt: Date.now() };
          record({ kind: 'announcement-published', subject: drafts[idx].title });
          return Response.json(drafts[idx]);
        }
        if (command.action !== 'save') return Response.json({ error: 'This action is unavailable in the sample.' }, { status: 403 });
        const existing = drafts.findIndex(draft => draft.id === command.id);
        const next: UpdateDraft = { ...command.content, id: command.id ?? crypto.randomUUID(), revision: command.revision + 1, publishedAt: null };
        if (existing === -1) drafts.unshift(next);
        else drafts[existing] = next;
        record({ kind: 'announcement-draft', subject: next.title });
        return Response.json(next);
      }
      const id = url.searchParams.get('id');
      const language = url.searchParams.get('language');
      const draft = drafts.find(row => row.id === id);
      if (language !== null) {
        if (draft?.publishedAt == null || !isAnnouncementLanguage(language)) return Response.json({ error: 'Published announcement or language not found.' }, { status: 404 });
        return Response.json({ lines: announcementLines(draft, announcementTranslations.get(`${id}:${language}`) ?? []) });
      }
      return id ? Response.json(draft ?? null)
        : Response.json(drafts.map(({ id, title, publishedAt }) => ({ id, title, publishedAt })));
    }
    if (url.pathname === '/api/dashboard/campaigns') {
      const response = campaigns(url, init);
      if (init?.method === 'POST' && response.ok) {
        const body = JSON.parse(String(init.body)) as SampleCampaignSave;
        if (body.action === 'rotation' && body.slot) record({ kind: 'rotation-saved', subject: body.slot });
        else if (body.id) record({ kind: body.campaign ? 'campaign-saved' : 'campaign-removed', subject: body.id, campaign: body.id });
      }
      return response;
    }
    return Response.json({ error: 'This action is unavailable in the sample.' }, { status: 404 });
  };
}

export default function AdminPreview() {
  const { query } = useRouter();
  const [request] = useState(createSampleRequest);
  return <DashboardRequest.Provider value={request}>
    <PageMeta title="Admin Preview" description="Review the sample campaign tools, release queue, and announcements." path="/admin-preview" noindex />
    <CampaignDashboard catalog={catalog} historyId={query.history === campaign.id ? campaign.id : undefined} sample sampleReleases={releaseQueueDemo} />
  </DashboardRequest.Provider>;
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const env = dashboardEnv();
  // The private Worker authenticates all requests before forwarding them to Next.
  const privateReview = env.ARKPEDIA_DEPLOYMENT_ROLE === 'staging' && !!env.ARKPEDIA_APP_REVIEW_KEY;
  if (!privateReview && process.env.ARKPEDIA_PREVIEW !== '1' && process.env.NODE_ENV !== 'development') return { notFound: true };
  // The sample draws real game art (operator faces, skill icons), so it resolves it
  // against the published release like a reader page does.
  const release = (await import('@/lib/content/release').then(content => content.loadRelease()).catch(() => null))?.pageContext;
  return { props: release ? { __contentRelease: release } : {} };
};
