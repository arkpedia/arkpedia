import { expect, test, type Page } from '@playwright/test';
import type { Catalog } from '../../components/dashboard/CampaignEditor';
import type { MaintenanceStatus } from '../../lib/dashboard/refreshPages';
import type { AdminSummary, SummaryFeedRow } from '../../lib/dashboard/summary';
import { managedPages, type PageVisibilitySetting } from '../../lib/page-visibility/settings';
import type { ReleaseEntry, ReleaseQueueData } from '../../lib/release-queue/types';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';
import { adminNotices, expectAdminView, openAdmin } from './admin-shell';

const NOW = Date.parse('2026-12-07T12:00:00Z');
const campaign: SponsorCampaign = {
  id: 'sample-campaign', sponsor: 'Sample', status: 'active', url: '/',
  image: '/site-updates/tools-menu-desktop.png', alt: 'Sample artwork', width: 588, height: 602,
  placements: ['header'], startAt: null, endAt: null,
};
const catalog: Catalog = { base: [campaign], edits: [], events: [], banners: [], groups: {} };
const entry = (rest: Pick<ReleaseEntry, 'source' | 'pullRequest' | 'title' | 'state'> & Partial<ReleaseEntry>): ReleaseEntry => ({
  base: 'b'.repeat(40), fingerprint: 'c'.repeat(64), paths: ['/schedule'], note: null, target: null, revision: 1, ...rest,
});
const live = entry({ source: '1'.repeat(40), pullRequest: 301, title: 'Fixture schedule fixes', state: 'published', updatedAt: NOW - 86_400_000 });
const ready = entry({ source: '2'.repeat(40), pullRequest: 302, title: 'Fixture planner update', state: 'queued', version: 'fixture-version', updatedAt: NOW - 3_600_000 });
const queue: ReleaseQueueData = {
  entries: [ready, live], previewSource: ready.source, readySource: ready.source, liveSource: live.source, publicationEnabled: true, staged: true,
};
const pages: MaintenanceStatus = {
  published: 'a'.repeat(64), checkedAt: new Date(NOW).toISOString(), historyAvailable: true,
  pages: [
    { route: '/', href: 'https://www.arkpedia.net/', served: 'a'.repeat(64), lastRefresh: null },
    { route: '/schedule', href: 'https://www.arkpedia.net/schedule', served: 'f'.repeat(64), lastRefresh: null },
  ],
};
const feed: SummaryFeedRow[] = [
  { kind: 'guide-edited', at: NOW - 12 * 60_000, actor: 'Fixture editor', subject: 'Surtr', detail: 's3', operator: true },
  { kind: 'campaign-saved', at: NOW - 3 * 3_600_000, actor: 'Fixture editor', subject: campaign.id, campaign: campaign.id, detail: 'Page artwork' },
  { kind: 'release-published', at: NOW - 86_400_000, actor: 'Fixture editor', subject: live.title, detail: '#301' },
  { kind: 'rotation-saved', at: NOW - 2 * 86_400_000, actor: 'Fixture editor', subject: 'header' },
];

const pageData = (page: Page) => page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog }, __N_SSP: true } }));

/** A view's link in the sidebar, or in the Sections drawer where the sidebar is folded away. */
async function sidebarLink(page: Page, name: string) {
  const drawer = page.getByRole('button', { name: 'Sections', exact: true });
  if (await drawer.isVisible() && !(await page.getByRole('dialog', { name: 'Admin sections' }).isVisible())) await drawer.click();
  return page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name, exact: true });
}
async function closeDrawer(page: Page) {
  const close = page.getByRole('button', { name: 'Close sections', exact: true });
  if (await close.isVisible()) await close.click();
}

test('Admin opens on the overview: the live build, what waits and the latest changes', async ({ page }) => {
  let summary: AdminSummary = {
    checkedAt: NOW, releases: { queued: 1, publishing: 0, needsReview: 0 }, announcements: { drafts: 2 }, offlineEvents: { drafts: 0 },
    skinPlanner: { pending: false, held: false, publishAt: null }, campaigns: { drafts: 0 }, pages: { scheduled: 0 }, unavailable: [],
  };
  const asked: string[] = [];
  await pageData(page);
  await page.route('**/api/dashboard/summary*', route => {
    const withFeed = new URL(route.request().url()).searchParams.get('feed') === '1';
    asked.push(withFeed ? 'feed' : 'counts');
    return route.fulfill({ json: withFeed ? { ...summary, feed } : summary });
  });
  await page.route('**/api/dashboard/releases', route => route.fulfill({ json: queue }));
  await page.route('**/api/dashboard/maintenance', route => route.fulfill({ json: pages }));
  await page.route('**/api/dashboard/site-updates*', route => route.fulfill({ json: [] }));

  // The bare address is Admin's home.
  await openAdmin(page, '');
  await expectAdminView(page, 'Overview');

  const liveCard = page.getByRole('region', { name: 'Currently live' });
  await expect(liveCard).toContainText(live.title);
  await expect(liveCard).toContainText('PR #301');
  const next = page.getByRole('region', { name: 'Next release' });
  await expect(next).toContainText('Ready to publish');
  await expect(next).toContainText('PR #302 · Fixture planner update');
  await expect(next.getByRole('list', { name: 'Release pipeline' }).locator('[aria-current="step"]')).toContainText('Live, on hold');

  // What waits: the summary's counts, and the stale page only Maintenance knows of.
  const waiting = page.getByRole('region', { name: 'What needs attention' });
  await expect(waiting.getByRole('link')).toHaveText([
    /1 build waits to be published.*PR #302 · Fixture planner update.*To publish/,
    /1 public page serves an older version.*Schedule.*Outdated/,
    /2 announcements are not published.*Draft/,
  ]);
  await expect(waiting.getByText('Not read here')).toHaveCount(0);

  // The feed names what each table stores as an id: a rotation slot, a campaign, a guide field.
  const changes = page.getByRole('region', { name: 'Recent changes' }).getByRole('listitem');
  await expect(changes).toHaveText([
    /Surtr.*Guide edited · Skill 3.*Fixture editor.*12 min ago/,
    /Sample.*Campaign saved · Page artwork.*3 h ago/,
    /Fixture schedule fixes.*Release published · #301.*1 d ago/,
    /Page banner.*Rotation saved.*2 d ago/,
  ]);
  await expect(changes.nth(1).locator('img')).toHaveAttribute('src', /tools-menu-desktop/);

  // A badge is the link's description: the link keeps its name.
  await expect(await sidebarLink(page, 'Release queue')).toHaveAccessibleDescription('1 build waits to be published');
  await expect(await sidebarLink(page, 'Announcements')).toHaveAccessibleDescription('2 unpublished drafts');
  await expect(await sidebarLink(page, 'Offline events')).toHaveAccessibleDescription('');
  await closeDrawer(page);
  expect(asked).toEqual(['feed']);
  // Reading is not an outcome: opening Admin announces nothing.
  expect(await adminNotices(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

  // A row opens its view, and the counts are asked again there, without the feed.
  summary = { ...summary, announcements: { drafts: 1 } };
  await waiting.getByRole('link', { name: /2 announcements are not published/ }).click();
  await expectAdminView(page, 'Announcements');
  await expect(await sidebarLink(page, 'Announcements')).toHaveAccessibleDescription('1 unpublished draft');
  expect(asked.at(-1)).toBe('counts');
  await closeDrawer(page);

  // Old addresses still mean what they meant.
  await page.goBack();
  await openAdmin(page, '?tab=releases');
  await expectAdminView(page, 'Release queue');
});

test('a save in a view is counted again, and the badge follows it', async ({ page }) => {
  let setting: PageVisibilitySetting = { id: 'ccb', mode: 'scheduled', showAt: Date.now() + 86_400_000, hideAt: null, revision: 1 };
  await pageData(page);
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed: [], refreshAfterMs: 60_000 } }));
  await page.route('**/api/dashboard/summary*', route => route.fulfill({ json: {
    checkedAt: Date.now(), pages: { scheduled: setting.mode === 'scheduled' ? 1 : 0 }, unavailable: ['releases', 'skinPlanner'],
  } satisfies AdminSummary }));
  await page.route('**/api/dashboard/page-visibility', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [setting] });
    const draft: PageVisibilitySetting = route.request().postDataJSON();
    setting = { ...draft, revision: draft.revision + 1 };
    return route.fulfill({ json: setting });
  });
  await openAdmin(page, '?tab=visibility');
  await expectAdminView(page, 'Unlisted pages');
  await expect(await sidebarLink(page, 'Unlisted pages')).toHaveAccessibleDescription('1 page changes on a schedule');
  await closeDrawer(page);

  const editor = page.getByRole('form', { name: managedPages.ccb.title });
  await editor.getByRole('combobox', { name: 'Listing' }).click();
  await page.getByRole('option', { name: 'Listed', exact: true }).click();
  await editor.getByRole('button', { name: 'Save visibility' }).click();
  await expect.poll(() => adminNotices(page)).toHaveLength(1);
  await expect(await sidebarLink(page, 'Unlisted pages')).toHaveAccessibleDescription('');
});

test('an overview that can read nothing says so once, quietly, and draws no badge', async ({ page }) => {
  await pageData(page);
  // Signed out, the summary answers 403 like every dashboard route.
  expect((await page.request.get('/api/dashboard/summary')).status()).toBe(403);
  expect((await page.request.post('/api/dashboard/summary', { data: {} })).status()).toBe(403);
  await page.route('**/api/dashboard/releases', route => route.fulfill({ status: 503, json: { error: 'Release management is unavailable here.' } }));
  await page.route('**/api/dashboard/maintenance', route => route.fulfill({ status: 403 }));

  let summary: AdminSummary | null = null;
  await page.route('**/api/dashboard/summary*', route => (summary ? route.fulfill({ json: { ...summary, feed: [] } }) : route.fulfill({ status: 403 })));

  await openAdmin(page, '?tab=overview');
  await expectAdminView(page, 'Overview');
  const waiting = page.getByRole('region', { name: 'What needs attention' });
  const next = page.getByRole('region', { name: 'Next release' });
  await expect(waiting).toContainText('The counts could not be read.');
  await expect(waiting).toContainText('Not read here: Release queue.');
  await expect(waiting).toContainText('The public pages’ versions were not checked.');
  // Nothing was read, so nothing may be called clear.
  await expect(waiting).toContainText('Nothing waits in what could be read.');
  // A failed read is a failure, not a property of this copy of the site.
  await expect(next).toContainText('The release queue could not be read. Use Refresh to ask again.');
  await expect(page.getByRole('region', { name: 'Recent changes' })).toContainText('Recent changes could not be read.');
  await expect(page.locator('[data-admin-badge]')).toHaveCount(0);
  await expect(page.locator('#admin-workspace').getByRole('alert')).toHaveCount(0);
  expect(await adminNotices(page)).toEqual([]);

  // Off production the summary names what does not exist there, and the overview says that.
  summary = { checkedAt: NOW, announcements: { drafts: 0 }, offlineEvents: { drafts: 0 }, campaigns: { drafts: 0 }, pages: { scheduled: 0 }, unavailable: ['releases', 'skinPlanner'] };
  await waiting.getByRole('button', { name: 'Refresh overview' }).click();
  await expect(next).toContainText('The release queue is not read on this copy of the site.');
  await expect(waiting).toContainText('Not read here: Release queue, Skin planner.');
  await expect(waiting).not.toContainText('The counts could not be read.');
  await expect(page.getByRole('region', { name: 'Recent changes' })).toContainText('No changes recorded yet.');
  await expect(page.locator('#admin-workspace').getByRole('alert')).toHaveCount(0);
});

test('Admin keeps the side margins of every page on a wide window', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await pageData(page);
  await page.route('**/api/dashboard/**', route => route.fulfill({ status: 503, json: {} }));
  await openAdmin(page, '');
  await expectAdminView(page, 'Overview');
  const edges = await page.evaluate(() => {
    const inner = (element: Element) => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)].map(Math.round);
    };
    return { header: inner(document.querySelector('.page-header')!), workspace: inner(document.querySelector('#admin-workspace')!) };
  });
  expect(edges.workspace).toEqual(edges.header);
});
