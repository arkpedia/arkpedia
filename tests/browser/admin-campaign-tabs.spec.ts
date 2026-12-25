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
  events: [], banners: [], groups: {},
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

test('picking a view while scrolled down opens it at its start, and the page stays where that put it', async ({ page }, info) => {
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog }, __N_SSP: true } }));
  await page.route('**/api/dashboard/campaigns?**', route => route.fulfill({ json: [change] }));
  await openAdmin(page, '?tab=campaigns');
  await expectAdminView(page, 'Campaigns');
  // Make the open view several windows tall, then go to the end of it.
  const before = await page.evaluate(() => {
    document.getElementById('admin-view-campaigns')!.style.minHeight = `${innerHeight * 3}px`;
    scrollTo(0, document.documentElement.scrollHeight);
    return scrollY;
  });
  expect(before).toBeGreaterThan(500);
  // On a phone the sidebar is a drawer whose button is in the view's first line, so
  // reaching it has already brought the reader to the start; at desktop width the sidebar
  // is beside the reader wherever they are, and the click itself has to move the page.
  const drawer = page.getByRole('button', { name: 'Sections', exact: true });
  if (await drawer.isVisible()) await drawer.click();
  const link = page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Recent changes', exact: true });
  await expect(link).toBeVisible();
  // Read where the click's own handler put the page, before the short view is drawn...
  const set = await link.evaluate(element => {
    (element as HTMLElement).click();
    return { y: scrollY, top: document.getElementById('admin-workspace')!.getBoundingClientRect().top, window: innerHeight };
  });
  await expectAdminView(page, 'Recent changes');
  // ...and again once the short view is laid out and any clamp would have landed.
  const settled = await page.evaluate(async () => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await new Promise(done => setTimeout(done, 400));
    return { y: scrollY, top: document.getElementById('admin-workspace')!.getBoundingClientRect().top, height: document.documentElement.scrollHeight };
  });
  info.annotations.push({ type: 'scroll', description: JSON.stringify({ before, set, settled }) });
  // The handler brought the workspace's start under the site header...
  expect(set.y).toBeLessThan(before);
  expect(set.top).toBeGreaterThanOrEqual(0);
  expect(set.top).toBeLessThan(set.window / 2);
  // ...and the shorter view moved nothing: a document too short for that position would
  // have been clamped, which shows as a different scroll position and a lower workspace.
  expect(Math.abs(settled.y - set.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(settled.top - set.top)).toBeLessThanOrEqual(1);
  await expect(page.locator('[data-admin-current]')).toBeInViewport();
});

test('the campaign rail lists what runs first and what ended last, and opens on the first', async ({ page }) => {
  const named = (id: string, sponsor: string): SponsorCampaign => ({ ...campaign, id, sponsor });
  // The catalogue's own order puts the ended campaign first.
  const mixed: Catalog = {
    base: [named('over', 'Over'), named('unlisted', 'Unlisted'), named('waiting', 'Waiting'), named('running', 'Running'), named('written', 'Written')], edits: [], events: [], banners: [],
    groups: { over: 'Ended', waiting: 'Waiting for Global dates', running: 'Live now', written: 'Drafts' },
  };
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: mixed }, __N_SSP: true } }));
  await page.route('**/api/dashboard/campaigns?**', route => route.fulfill({ json: { versions: [], nextBefore: null } }));
  await openAdmin(page, '?tab=campaigns');
  await expectAdminView(page, 'Campaigns');
  const rail = page.getByRole('region', { name: 'Campaigns', exact: true }).getByRole('list').getByRole('button');
  await expect(rail).toHaveText([/Running.*Live now/, /Waiting.*Waiting for Global dates/, /Written.*Drafts/, /Unlisted/, /Over.*Ended/]);
  await expect(rail.first()).toHaveAttribute('aria-pressed', 'true');
});

for (const theme of ['dark', 'light']) {
  test(`LootBar schedules use Global headhunting even for a duplicated event ad (${theme})`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    const ad = { ...campaign, id: 'lootbar-aphrissa', sponsor: 'Lootbar', url: 'https://www.lootbar.com/shop/kukkikaze', eventActivityId: 'act21mini' };
    const banners = [
      { id: 'SINGLE_EN_43_0_1', name: 'Deterministic Chaos', startAt: '2026-12-17T15:00:00Z', endAt: '2026-12-31T11:00:00Z', datamined: false },
      { id: 'SINGLE_EN_43_0_3', name: 'Dithyramb Unending Rerun', startAt: '2026-12-26T15:00:00Z', endAt: '2027-01-09T11:00:00Z', datamined: true },
    ];
    const sample: Catalog = { base: [ad], edits: [], events: [], banners, groups: { [ad.id]: 'Live now' } };
    await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: sample }, __N_SSP: true } }));
    await page.route('**/api/dashboard/campaigns', route => route.fulfill({ json: sample }));
    await openAdmin(page, '?tab=campaigns');
    const picker = page.getByRole('combobox', { name: 'Global headhunting banner' });
    await expect(picker).toContainText('Deterministic Chaos');
    await expect(page.getByText(/31 Dec 2026 11:00:00/)).toBeVisible();
    await page.getByRole('button', { name: 'Duplicate' }).click();
    await expect(picker).toContainText('Choose a banner');
    const save = page.getByRole('button', { name: 'Schedule campaign' });
    await expect(save).toBeDisabled();
    await picker.click();
    await page.getByRole('option', { name: 'Dithyramb Unending Rerun' }).click();
    await expect(page.getByText(/Datamined.*09 Jan 2027 11:00:00/)).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Global event' })).toHaveCount(0);
    const post = page.waitForRequest(request => request.url().endsWith('/api/dashboard/campaigns') && request.method() === 'POST');
    await save.click();
    const body = (await post).postDataJSON();
    expect(body.followsRelease).toBe(false);
    expect(body.campaign).toMatchObject({ bannerPoolId: banners[1].id, startAt: null, endAt: null, status: 'active' });
    expect(body.campaign.eventActivityId).toBeUndefined();
    expect(body.campaign.replacesCampaignId).toBeUndefined();
  });
}
