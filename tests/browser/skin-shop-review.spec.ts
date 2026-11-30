import { expect, test } from '@playwright/test';
import { setTheme } from './overlay-checks';
import fixture from '@/components/dashboard/skinShopReviewDemo.json';
import { nextZurichNoon, type ShopReviewStatus } from '@/lib/skin-shop-review/model';

test('review nightly CN prices, hold, resume and publish a candidate', async ({ page }, info) => {
  const state: ShopReviewStatus = {
    candidate: { ...fixture, preparedAt: new Date().toISOString() },
    liveId: null, held: false, publishAt: nextZurichNoon(Date.now()),
  };
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route =>
    route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/skin-shop-review', route => {
    if (route.request().method() === 'POST') {
      const { action, id } = route.request().postDataJSON();
      expect(id).toBe(fixture.id);
      if (action === 'hold') state.held = true;
      if (action === 'resume') state.held = false;
      if (action === 'publish') state.liveId = id;
    }
    return route.fulfill({ json: state });
  });
  await page.goto('/game-modes');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=releases&view=skin-planner'));
  const heading = page.getByRole('heading', { name: 'Skin Planner release' });
  await expect(heading).toBeVisible();
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  const review = page.getByRole('region', { name: 'Skin Planner release' });
  await expect(review.getByText('Tragodia · 真我自扼')).toBeVisible();
  await expect(review.getByText('Scheduled', { exact: true })).toBeVisible();
  await expect(review.locator('time')).toContainText('12:00 Zurich time');
  await review.getByText('Yet Another Wave · 2 batches').click();
  await expect(review.getByText('Tragodia / 真我自扼')).toBeVisible();
  await review.getByRole('button', { name: 'Hold update' }).click();
  await expect(review.getByText('On hold', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Refresh' }).click();
  await expect(review.getByText('On hold', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Resume auto-publish' }).click();
  await expect(review.getByText('Scheduled', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Publish now' }).click();
  await review.getByRole('button', { name: 'Cancel' }).click();
  await expect(review.getByText('Scheduled', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Publish now' }).click();
  await review.getByRole('button', { name: 'Confirm publish' }).click();
  await expect(review.getByText('Published', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
