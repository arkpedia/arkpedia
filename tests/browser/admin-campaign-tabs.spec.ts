import { expect, test } from '@playwright/test';
import type { Catalog } from '../../components/dashboard/CampaignEditor';
import type { RecentCampaignChange } from '../../lib/dashboard/campaignStore';
import type { SponsorCampaign } from '../../lib/sponsors/campaigns';
import { expectAdminView, openAdmin, pickAdminView, pushAdmin } from './admin-shell';

const campaign: SponsorCampaign = {
  id: 'sample-campaign', sponsor: 'Sample', status: 'active', url: '/',
  image: '/site-updates/tools-menu-desktop.png', alt: 'Sample artwork', width: 588, height: 602,
  placements: ['header'], startAt: null, endAt: null,
};
const catalog: Catalog = {
  base: [campaign], edits: [{ id: campaign.id, revision: 1, followsRelease: true, campaign }],
  events: [], groups: {},
};
const change: RecentCampaignChange = {
  id: campaign.id, sponsor: campaign.sponsor, revision: 1, actor: 'Fixture editor',
  updatedAt: '2026-11-26T16:00:00Z', cleared: false, changes: ['Page artwork'],
};

for (const theme of ['dark', 'light']) {
  test(`the Admin sidebar opens each view, keeps drafts and honours old addresses (${theme})`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.route('**/_next/data/**/dashboard/campaigns.json*', route => {
      const history = new URL(route.request().url()).searchParams.get('history');
      const pageProps = { catalog, ...(history === campaign.id && { historyId: history }) };
      return route.fulfill({ json: { pageProps, __N_SSP: true } });
    });
    await page.route('**/api/dashboard/campaigns?**', route => {
      const view = new URL(route.request().url()).searchParams.get('view');
      if (view === 'recent') return route.fulfill({ json: [change] });
      if (view === 'rotation') return route.fulfill({ json: { table: { version: 1, campaigns: [campaign] }, plans: {} } });
      return route.fulfill({ json: { versions: [], nextBefore: null } });
    });
    await openAdmin(page, '?tab=recent');

    // One list of views, grouped by task: no second strip of tabs inside a view.
    await expectAdminView(page, 'Recent changes');
    await expect(page.getByRole('tablist', { name: /admin sections|ad campaign views/i })).toHaveCount(0);
    const historyLink = page.getByRole('link', { name: 'Sample Campaign' });
    const historyPath = `/dashboard/campaigns?history=${campaign.id}`;
    await expect(historyLink).toHaveAttribute('href', historyPath);
    await pushAdmin(page, `?history=${campaign.id}`);
    await expectAdminView(page, 'Campaigns');
    await expect(page.getByRole('heading', { name: 'Campaign history' })).toBeVisible();
    await page.goBack();
    await expectAdminView(page, 'Recent changes');

    // A draft survives a visit to another view and back.
    await pickAdminView(page, 'Campaigns');
    const description = page.getByLabel('Image description');
    const support = page.getByRole('checkbox', { name: 'Support page (Page artwork)' });
    await description.fill('Unsaved description');
    await support.check();
    await pickAdminView(page, 'Rotation');
    await expect(page).toHaveURL(/\?tab=rotation$/);
    await expect(page.getByRole('region', { name: 'Page banner rotation' }).getByText('Sample Campaign')).toBeVisible();
    await pickAdminView(page, 'Menu layout');
    await expect(description).toBeHidden();
    await pickAdminView(page, 'Campaigns');
    await expect(description).toHaveValue('Unsaved description');
    await expect(support).toBeChecked();

    // Addresses from before the sidebar still open their view.
    for (const [query, name] of [['?tab=visibility', 'Unlisted pages'], ['?tab=updates', 'Announcements'], ['?tab=releases&view=offline-events', 'Offline events'], ['?tab=navigation', 'Menu layout']]) {
      await pushAdmin(page, query);
      await expectAdminView(page, name);
    }

    // The frame fits the window at this width.
    await page.evaluate(() => scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
}

test('picking a view while scrolled down opens it at its start and never clamps the page', async ({ page }) => {
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog }, __N_SSP: true } }));
  await page.route('**/api/dashboard/campaigns?**', route => route.fulfill({ json: [change] }));
  await openAdmin(page, '?tab=campaigns');
  await expectAdminView(page, 'Campaigns');
  // Make the open view several windows tall, then go to the end of it.
  await page.evaluate(() => {
    const panel = document.getElementById('admin-view-campaigns')!;
    panel.style.minHeight = `${innerHeight * 3}px`;
    scrollTo(0, document.documentElement.scrollHeight);
  });
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
  await pickAdminView(page, 'Recent changes');
  // The view's first line (the top bar that names it) is on screen under the site header,
  // and the document still reaches the bottom of the window: the browser had nothing to clamp.
  await expect(page.locator('[data-admin-current]')).toBeInViewport();
  const after = await page.evaluate(() => ({
    top: document.getElementById('admin-workspace')!.getBoundingClientRect().top,
    room: document.documentElement.scrollHeight - (scrollY + innerHeight),
  }));
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.room).toBeGreaterThanOrEqual(0);
});
