import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import type { CampaignEdit } from '@/lib/dashboard/campaignStore';
import { PAGE_NAMES, type MaintenanceStatus } from '@/lib/dashboard/refreshPages';
import type { AdminSummary, SummaryFeedKind, SummaryFeedRow, SummarySection } from '@/lib/dashboard/summary';
import { RELEASE_STEPS, liveRelease, releaseCounts, releaseStanding, type ReleaseQueueData, type ReleaseStanding, type ReleaseStandingStep } from '@/lib/release-queue/types';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';
import { isRotationSlot, rotationLabels } from '@/lib/sponsors/rotation';
import { campaignLabel } from './campaignLabel';
import { publicSiteOrigin, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import { createAdminClient, type ReleaseQueueClient } from './releaseQueueClient';
import { ADMIN_ICON, EmptyState, IconAction, ShortHash, Skeleton, StatusPill, StepTrack, type PillTone, type TrackStep } from './admin/AdminKit';
import { useLatestNotice } from './admin/AdminNotifications';
import { AdminViewLink } from './admin/AdminShell';
import { useAdminSummary } from './admin/AdminSummary';
import { OperatorFace, useOperatorFaces } from './admin/OperatorFace';
import { adminView, type AdminViewKey } from './admin/adminViews';
import styles from './AdminOverview.module.css';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const TEXT = {
  refresh: 'Refresh overview',
  loading: 'Loading the overview…',
  live: {
    label: 'Currently live',
    heading: 'Live now',
    pill: 'Live now',
    pullRequest: (number: number) => `PR #${number}`,
    commit: 'Production commit',
    outside: 'This build is outside the recent release history.',
    unknown: 'The live build could not be read.',
    openSite: 'Open the site',
  },
  next: {
    label: 'Next release',
    heading: 'Next release',
    track: 'Release pipeline',
    open: 'Open the release queue',
    unavailable: 'The release queue is not read on this copy of the site.',
    failed: 'The release queue could not be read. Use Refresh to ask again.',
    build: (number: number, title: string) => `PR #${number} · ${title}`,
    step: {
      publishing: 'Publishing now', ready: 'Ready to publish', suggested: 'New build ready to queue',
      checking: 'Checks running', staging: 'Staging build', build_needs_review: 'Latest build needs review',
      queued: 'Queued for review', needs_review: 'Needs review', up_to_date: 'Up to date', unavailable: 'Status unavailable',
    } satisfies Record<ReleaseStandingStep, string>,
    body: {
      publishing: 'Cloudflare is activating it. Nothing to do until it lands.',
      ready: 'It is checked and staged. Review it and press Publish release in the queue.',
      suggested: 'It passed its checks and is staged, and it is not in the queue yet.',
      checking: 'GitHub Check is running on the latest merge. It can be queued when that finishes.',
      staging: 'Cloudflare is building the private review copy.',
      build_needs_review: 'Checks or staging did not finish cleanly for the latest merge.',
      queued: 'Open its review copy from the queue, then publish.',
      needs_review: 'A queued build cannot be published as it stands.',
      up_to_date: 'Every merged change is live. Nothing waits.',
      unavailable: 'Admin cannot check for staged builds while publication is disabled.',
    } satisfies Record<ReleaseStandingStep, string>,
  },
  attention: {
    label: 'What needs attention',
    heading: 'Needs attention',
    intro: 'What waits for an editor, across every section. Open a row to deal with it.',
    clearTitle: 'Nothing waits.',
    clearBody: 'No build waits to be published, no draft is unpublished and every checked page serves the live version.',
    partialTitle: 'Nothing waits in what could be read.',
    notRead: (names: string) => `Not read here: ${names}.`,
    countsUnavailable: 'The counts could not be read.',
    pagesChecking: 'Checking which version the public pages serve…',
    pagesUnavailable: 'The public pages’ versions were not checked.',
    stopped: 'Stopped',
    toQueue: 'To queue',
    toPublish: 'To publish',
    running: 'Running',
    outdated: 'Outdated',
    toReview: 'To review',
    held: 'Held',
    draft: 'Draft',
    scheduled: 'Scheduled',
    needsReview: (count: number) => `${plural(count, 'build needs', 'builds need')} review`,
    needsReviewDetail: 'It cannot be published as it stands.',
    buildStopped: 'The latest merge did not pass its checks',
    suggested: 'A checked build waits to be queued',
    queued: (count: number) => `${plural(count, 'build waits', 'builds wait')} to be published`,
    queuedDetail: 'Live only once Publish release is pressed.',
    publishing: 'A release is publishing',
    publishingDetail: 'Cloudflare is activating it.',
    stale: (count: number) => `${plural(count, 'public page serves', 'public pages serve')} an older version`,
    priceUpdate: 'A skin price update is not live',
    priceHeld: 'It is held, so it stays unpublished until it is released.',
    priceAuto: (when: string) => `Unless it is held, it publishes by itself on ${when}.`,
    announcementDrafts: (count: number) => `${plural(count, 'announcement is', 'announcements are')} not published`,
    eventDrafts: (count: number) => `${plural(count, 'offline event is', 'offline events are')} not published`,
    campaignDrafts: (count: number) => `${plural(count, 'campaign is a draft', 'campaigns are drafts')}`,
    campaignDraftsDetail: 'A draft campaign shows no banner.',
    scheduledPages: (count: number) => `${plural(count, 'page changes', 'pages change')} its listing on a schedule`,
  },
  feed: {
    label: 'Recent changes',
    heading: 'Recent changes',
    intro: 'The latest saves and publications across Admin, newest first.',
    emptyTitle: 'No changes recorded yet.',
    emptyBody: 'Saves and publications appear here with who made them and when.',
    unavailable: 'Recent changes could not be read.',
    limits: 'Saves to Polls, Unlisted pages and Menu layout record no time, so they are not listed.',
    untitled: 'Untitled',
    unnamed: 'An operator this release does not name',
    skill: (number: string) => `Skill ${number}`,
    guideVideo: 'Guide video caption',
    kind: {
      'release-published': 'Release published', 'release-queued': 'Build queued', 'release-publishing': 'Release publishing',
      'release-needs-review': 'Build needs review', 'release-superseded': 'Build superseded',
      'announcement-published': 'Announcement published', 'announcement-draft': 'Announcement draft saved',
      'event-published': 'Offline event published', 'event-draft': 'Offline event draft saved',
      'campaign-saved': 'Campaign saved', 'campaign-removed': 'Campaign removed', 'rotation-saved': 'Rotation saved',
      'guide-edited': 'Guide edited', 'guide-restored': 'Guide restored',
      'video-saved': 'Video placement saved', 'video-removed': 'Video removed',
    } satisfies Record<SummaryFeedKind, string>,
    justNow: 'Just now',
    minutes: (count: number) => `${count} min ago`,
    hours: (count: number) => `${count} h ago`,
    days: (count: number) => `${count} d ago`,
  },
  section: {
    releases: 'Release queue', announcements: 'Announcements', offlineEvents: 'Offline events',
    skinPlanner: 'Skin planner', campaigns: 'Campaigns', pages: 'Unlisted pages',
  } satisfies Record<SummarySection, string>,
} as const;

/** Where each kind of change was made, and how its mark is coloured: green landed, amber
 *  waits, red stopped, grey was taken away. */
const FEED_KIND: Record<SummaryFeedKind, { view: AdminViewKey; tone: 'done' | 'waiting' | 'danger' | 'muted' | 'saved' }> = {
  'release-published': { view: 'queue', tone: 'done' }, 'release-queued': { view: 'queue', tone: 'waiting' },
  'release-publishing': { view: 'queue', tone: 'saved' }, 'release-needs-review': { view: 'queue', tone: 'danger' },
  'release-superseded': { view: 'queue', tone: 'muted' },
  'announcement-published': { view: 'announcements', tone: 'done' }, 'announcement-draft': { view: 'announcements', tone: 'waiting' },
  'event-published': { view: 'offline-events', tone: 'done' }, 'event-draft': { view: 'offline-events', tone: 'waiting' },
  'campaign-saved': { view: 'campaigns', tone: 'saved' }, 'campaign-removed': { view: 'campaigns', tone: 'muted' },
  'rotation-saved': { view: 'rotation', tone: 'saved' },
  'guide-edited': { view: 'guides', tone: 'saved' }, 'guide-restored': { view: 'guides', tone: 'muted' },
  'video-saved': { view: 'videos', tone: 'saved' }, 'video-removed': { view: 'videos', tone: 'muted' },
};

/** The global release card colours (shared.css) for each standing. */
const STANDING_STATUS: Record<ReleaseStandingStep, string> = {
  publishing: 'publishing', ready: 'ready', suggested: 'ready', checking: 'checking', staging: 'staging',
  build_needs_review: 'needs_review', queued: 'queued', needs_review: 'needs_review', up_to_date: 'published', unavailable: 'unavailable',
};

const stamp = (at: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at));

function ago(at: number, now: number): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return TEXT.feed.justNow;
  if (minutes < 60) return TEXT.feed.minutes(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return TEXT.feed.hours(hours);
  const days = Math.round(hours / 24);
  return days < 7 ? TEXT.feed.days(days) : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(at));
}

interface Waiting { key: string; view: AdminViewKey; tone: PillTone; pill: string; title: string; detail?: string }

/**
 * What waits for an editor, most pressing first. The counts come from the summary. A staged
 * build nobody queued and a build whose checks stopped are known only to the release queue's
 * own answer, and a page serving an older version only to Maintenance's.
 *
 * `releases` is the queue's own count of its rows where its answer is at hand, and the
 * summary's otherwise. The two can differ: the queue's answer also knows which build is on
 * the review copy, so it calls a queued build nobody can open "needs review", as the queue
 * view does. The rows here must agree with the standing drawn above them.
 */
export function waitingRows(summary: AdminSummary | null, releases: AdminSummary['releases'], standing: ReleaseStanding | null, pages: MaintenanceStatus | null): Waiting[] {
  const text = TEXT.attention;
  const rows: Waiting[] = [];
  if (releases?.needsReview) rows.push({ key: 'needs-review', view: 'queue', tone: 'danger', pill: text.stopped, title: text.needsReview(releases.needsReview), detail: text.needsReviewDetail });
  if (standing?.step === 'build_needs_review') rows.push({ key: 'build-stopped', view: 'queue', tone: 'danger', pill: text.stopped, title: text.buildStopped });
  if (standing?.suggested) {
    rows.push({ key: 'suggested', view: 'queue', tone: 'waiting', pill: text.toQueue, title: text.suggested,
      detail: TEXT.next.build(standing.suggested.pullRequest, standing.suggested.title) });
  }
  if (releases?.queued) {
    const entry = standing?.step === 'ready' || standing?.step === 'queued' ? standing.entry : undefined;
    rows.push({ key: 'queued', view: 'queue', tone: 'waiting', pill: text.toPublish, title: text.queued(releases.queued),
      detail: entry && releases.queued === 1 ? TEXT.next.build(entry.pullRequest, entry.title) : text.queuedDetail });
  }
  if (releases?.publishing) rows.push({ key: 'publishing', view: 'queue', tone: 'live', pill: text.running, title: text.publishing, detail: text.publishingDetail });
  const stale = pages?.published ? pages.pages.filter(page => page.served && page.served !== pages.published) : [];
  if (stale.length) {
    rows.push({ key: 'stale', view: 'maintenance', tone: 'waiting', pill: text.outdated, title: text.stale(stale.length),
      detail: stale.map(page => PAGE_NAMES[page.route]).join(', ') });
  }
  const review = summary?.skinPlanner;
  if (review?.pending) {
    rows.push({ key: 'prices', view: 'skin-planner', tone: 'waiting', pill: review.held ? text.held : text.toReview, title: text.priceUpdate,
      detail: review.held ? text.priceHeld : review.publishAt ? text.priceAuto(stamp(review.publishAt)) : undefined });
  }
  if (summary?.announcements?.drafts) rows.push({ key: 'announcements', view: 'announcements', tone: 'waiting', pill: text.draft, title: text.announcementDrafts(summary.announcements.drafts) });
  if (summary?.offlineEvents?.drafts) rows.push({ key: 'events', view: 'offline-events', tone: 'waiting', pill: text.draft, title: text.eventDrafts(summary.offlineEvents.drafts) });
  if (summary?.campaigns?.drafts) rows.push({ key: 'campaigns', view: 'campaigns', tone: 'waiting', pill: text.draft, title: text.campaignDrafts(summary.campaigns.drafts), detail: text.campaignDraftsDetail });
  if (summary?.pages?.scheduled) rows.push({ key: 'scheduled', view: 'unlisted', tone: 'muted', pill: text.scheduled, title: text.scheduledPages(summary.pages.scheduled) });
  return rows;
}

type Read<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'unavailable' };

interface OverviewProps {
  /** Whether the overview is the open view: it reads only while it is looked at. */
  active: boolean;
  sample?: boolean;
  /** The sample's release queue; the real one is asked through the dashboard request. */
  releases?: ReleaseQueueClient;
  /** The campaigns a feed row can name, for their banners. */
  campaigns?: { base: SponsorCampaign[]; edits: CampaignEdit[] } | null;
}

/**
 * Admin's home: the build readers are served and where the next one stands, what waits for
 * an editor in every section, and the latest changes across them.
 *
 * It asks three things. The summary (counts and the feed) reads the account database and is
 * shared with the sidebar. The release queue's own answer and Maintenance's page check go
 * out to GitHub, Cloudflare and the public site, so they are asked when the overview is
 * opened and on Refresh, not after every save elsewhere. Each part draws without the others:
 * off production the queue answers nothing and the rest still shows.
 */
export default function AdminOverview({ active, sample = false, releases, campaigns }: OverviewProps) {
  const request = useDashboardRequest();
  const client = useMemo(() => releases ?? createAdminClient(request), [releases, request]);
  const { summary, feed, state, refresh } = useAdminSummary();
  const notice = useLatestNotice();
  const faces = useOperatorFaces();
  const [asked, setAsked] = useState(0);
  const [queue, setQueue] = useState<Read<ReleaseQueueData>>({ state: 'loading' });
  const [pages, setPages] = useState<Read<MaintenanceStatus>>({ state: 'loading' });

  // A publication reported by any view moves the build's standing, so the queue is asked
  // again after each notice; the page check is not, since no notice changes it but a
  // refresh in Maintenance, which the editor then sees there.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    client.load(controller.signal).then(
      // The snapshot marks superseded builds in memory only. Its counts feed
      // waitingRows below, so another database summary would repeat the same read.
      data => { if (!controller.signal.aborted) setQueue({ state: 'ready', data }); },
      () => { if (!controller.signal.aborted) setQueue(current => (current.state === 'ready' ? current : { state: 'unavailable' })); },
    );
    return () => controller.abort();
  }, [active, client, notice, asked]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await request('/api/dashboard/maintenance', { cache: 'no-store', signal: controller.signal });
        const body = await readDashboardJson<MaintenanceStatus>(response);
        if (controller.signal.aborted) return;
        setPages(response.ok && body && Array.isArray(body.pages) ? { state: 'ready', data: body } : { state: 'unavailable' });
      } catch {
        if (!controller.signal.aborted) setPages({ state: 'unavailable' });
      }
    })();
    return () => controller.abort();
  }, [active, request, asked]);

  const data = queue.state === 'ready' ? queue.data : null;
  const standing = useMemo(() => (data ? releaseStanding(data) : null), [data]);
  const live = useMemo(() => (data ? liveRelease(data) : null), [data]);
  const waiting = waitingRows(summary, data ? releaseCounts(data) : summary?.releases, standing, pages.state === 'ready' ? pages.data : null);
  // Off production the queue answers nothing, and the summary says so; any other failed
  // read is a failure, and Refresh may mend it.
  const queueMissing = summary?.unavailable.includes('releases') ? TEXT.next.unavailable : TEXT.next.failed;
  const now = summary?.checkedAt ?? 0;

  const notRead = [
    ...(summary?.unavailable ?? []).map(name => TEXT.section[name]),
    ...(queue.state === 'unavailable' && !summary?.unavailable.includes('releases') ? [TEXT.section.releases] : []),
  ];
  const settled = state !== 'loading' && queue.state !== 'loading' && pages.state !== 'loading';
  const everythingRead = state === 'ready' && !notRead.length && pages.state === 'ready' && standing?.step !== 'unavailable';

  const steps: TrackStep[] = RELEASE_STEPS.map((label, index) => ({
    label,
    state: !standing ? 'todo' : index < standing.at ? 'done' : index > standing.at ? 'todo'
      : standing.kind === 'running' ? 'current' : standing.kind === 'next' ? 'waiting' : 'failed',
  }));
  const subject = standing?.entry ? TEXT.next.build(standing.entry.pullRequest, standing.entry.title)
    : standing?.suggested ? TEXT.next.build(standing.suggested.pullRequest, standing.suggested.title) : null;

  function art(row: SummaryFeedRow, view: AdminViewKey): ReactNode {
    if (row.operator) return <OperatorFace record={faces.get(row.subject)} size={40} />;
    const campaign = row.campaign ? campaigns?.edits.find(edit => edit.id === row.campaign)?.campaign ?? campaigns?.base.find(item => item.id === row.campaign) : undefined;
    if (campaign?.image) {
      return <ContentImg className={styles.banner} src={campaign.image} alreadyPinned={campaign.image.startsWith('https://')} alt="" width={campaign.width} height={campaign.height} />;
    }
    return <span className={styles.glyph} aria-hidden="true">{adminView(view).icon}</span>;
  }

  function named(row: SummaryFeedRow): string {
    if (row.campaign) {
      const campaign = campaigns?.edits.find(edit => edit.id === row.campaign)?.campaign ?? campaigns?.base.find(item => item.id === row.campaign);
      return campaignLabel(campaign ?? { id: row.campaign, sponsor: '' });
    }
    if (row.kind === 'rotation-saved') return isRotationSlot(row.subject) ? rotationLabels[row.subject] : row.subject;
    if (row.subject) return row.subject;
    return row.kind.startsWith('guide-') || row.kind.startsWith('video-') ? TEXT.feed.unnamed : TEXT.feed.untitled;
  }

  function more(row: SummaryFeedRow): string | undefined {
    if (!row.detail || !row.kind.startsWith('guide-')) return row.detail;
    const skill = /^s(\d+)$/.exec(row.detail);
    return skill ? TEXT.feed.skill(skill[1]) : row.detail.startsWith('video:') ? TEXT.feed.guideVideo : row.detail;
  }

  return <section className={styles.root} aria-label="Overview">
    {!settled && <p role="status" className="visually-hidden">{TEXT.loading}</p>}

    <div className={styles.hero}>
      <section className={`panel release-status-panel ${styles.card}`} data-release-status={live || data?.liveSource ? 'published' : 'unavailable'} aria-label={TEXT.live.label}>
        <div className={styles.cardHead}>
          <h2 className="section-title">{TEXT.live.heading}</h2>
          {(live || data?.liveSource) && <span className="badge-live">{TEXT.live.pill}</span>}
        </div>
        {queue.state === 'loading' ? <Skeleton height={52} />
          : live ? <div className={styles.cardBody}>
            <p className={styles.cardTitle}>{live.title}</p>
            <p className={styles.meta}>
              <span>{TEXT.live.pullRequest(live.pullRequest)}</span>
              <ShortHash hash={live.source} />
              {live.updatedAt && <time dateTime={new Date(live.updatedAt).toISOString()}>{stamp(live.updatedAt)}</time>}
            </p>
          </div>
            : data?.liveSource ? <div className={styles.cardBody}>
              <p className={styles.cardTitle}>{TEXT.live.commit} <ShortHash hash={data.liveSource} /></p>
              <p className="sub">{TEXT.live.outside}</p>
            </div>
              : <p className="sub">{queue.state === 'unavailable' ? queueMissing : TEXT.live.unknown}</p>}
        <div className={styles.cardActions}>
          <a className="ghost btn-sm" href={publicSiteOrigin(sample)} target="_blank" rel="noreferrer">{TEXT.live.openSite} <ExternalLinkIcon /></a>
        </div>
      </section>

      <section className={`panel release-status-panel ${styles.card}`} data-release-status={standing ? STANDING_STATUS[standing.step] : undefined} aria-label={TEXT.next.label}>
        <div className={styles.cardHead}>
          <h2 className="section-title">{TEXT.next.heading}</h2>
          {standing && <strong className={styles.standing} data-kind={standing.kind}>{TEXT.next.step[standing.step]}</strong>}
        </div>
        <StepTrack label={TEXT.next.track} steps={steps} subject={standing?.entry?.pullRequest ?? standing?.suggested?.pullRequest ?? 'none'} />
        {queue.state === 'loading' ? <Skeleton height={40} />
          : standing ? <div className={styles.cardBody}>
            {subject && <p className={styles.cardTitle}>{subject}</p>}
            <p className="sub">{TEXT.next.body[standing.step]}</p>
          </div>
            : <p className="sub">{queueMissing}</p>}
        <div className={styles.cardActions}>
          <AdminViewLink view="queue" className="ghost btn-sm">{TEXT.next.open}</AdminViewLink>
        </div>
      </section>
    </div>

    <div className={styles.columns}>
      <section className={`panel ${styles.card}`} aria-label={TEXT.attention.label}>
        <div className={styles.cardHead}>
          <div>
            <h2 className="section-title">{TEXT.attention.heading}</h2>
            <p className="sub">{TEXT.attention.intro}</p>
          </div>
          <IconAction edge label={TEXT.refresh} tip="Refresh" icon={ADMIN_ICON.refresh} disabled={!settled}
            onClick={() => { setQueue({ state: 'loading' }); setPages({ state: 'loading' }); setAsked(count => count + 1); refresh(); }} />
        </div>
        {waiting.length > 0 && <ul className={styles.waiting}>
          {waiting.map(row => <li key={row.key} data-admin-entry>
            <AdminViewLink view={row.view} className={styles.waitingRow}>
              <span className={styles.glyph} data-tone={row.tone} aria-hidden="true">{adminView(row.view).icon}</span>
              <span className={styles.waitingText}>
                <strong>{row.title}</strong>
                {row.detail && <span>{row.detail}</span>}
              </span>
              <StatusPill tone={row.tone}>{row.pill}</StatusPill>
              <span className={styles.chevron} aria-hidden="true">{ADMIN_ICON.later}</span>
            </AdminViewLink>
          </li>)}
        </ul>}
        {!settled && !waiting.length && <div className={styles.waiting}><Skeleton height={56} /><Skeleton height={56} /></div>}
        {settled && !waiting.length && <EmptyState title={everythingRead ? TEXT.attention.clearTitle : TEXT.attention.partialTitle}
          art={<span className={styles.clear}>{CLEAR}</span>}>{everythingRead ? TEXT.attention.clearBody : undefined}</EmptyState>}
        <div className={styles.notes}>
          {pages.state === 'loading' && waiting.length > 0 && <p className="sub">{TEXT.attention.pagesChecking}</p>}
          {state === 'unavailable' && <p className="sub">{TEXT.attention.countsUnavailable}</p>}
          {notRead.length > 0 && <p className="sub">{TEXT.attention.notRead(notRead.join(', '))}</p>}
          {pages.state === 'unavailable' && <p className="sub">{TEXT.attention.pagesUnavailable}</p>}
        </div>
      </section>

      <section className={`panel ${styles.card}`} aria-label={TEXT.feed.label}>
        <div className={styles.cardHead}>
          <div>
            <h2 className="section-title">{TEXT.feed.heading}</h2>
            <p className="sub">{TEXT.feed.intro}</p>
          </div>
        </div>
        {!feed && state !== 'unavailable' && <div className={styles.changes}><Skeleton height={52} /><Skeleton height={52} /><Skeleton height={52} /></div>}
        {!feed && state === 'unavailable' && <p className="sub">{TEXT.feed.unavailable}</p>}
        {feed && !feed.length && <EmptyState title={TEXT.feed.emptyTitle}>{TEXT.feed.emptyBody}</EmptyState>}
        {feed && feed.length > 0 && <ul className={styles.changes}>
          {feed.map((row, index) => {
            const { view, tone } = FEED_KIND[row.kind];
            const detail = more(row);
            return <li key={`${row.kind}-${row.at}-${index}`} className={styles.change} data-tone={tone}>
              <span className={styles.changeArt}>{art(row, view)}</span>
              <span className={styles.changeWhat}>
                <AdminViewLink view={view} className={styles.changeName}>{named(row)}</AdminViewLink>
                <span><span className={styles.changeKind}>{TEXT.feed.kind[row.kind]}</span>{detail && ` · ${detail}`}</span>
              </span>
              <span className={styles.changeWho}>
                <span>{row.actor}</span>
                <time dateTime={new Date(row.at).toISOString()} title={stamp(row.at)}>{ago(row.at, now)}</time>
              </span>
            </li>;
          })}
        </ul>}
        <p className={`sub ${styles.limits}`}>{TEXT.feed.limits}</p>
      </section>
    </div>
  </section>;
}

const CLEAR = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9" /><path d="m8 12.500 3 3 5-6" />
</svg>;
