import { expect, test } from '@playwright/test';
import { adminNotices } from './admin-shell';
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
  // A price is a picture card: the outfit's own art where the release has it, its owner's
  // face where it has none.
  const prices = review.getByRole('region', { name: /CN outfit prices/ }).getByRole('listitem');
  const withArt = prices.filter({ has: page.getByRole('link', { name: 'Tragodia · 真我自扼, 21 OP. Open price source' }) });
  await expect(withArt).toContainText('Tragodia');
  await expect(withArt.locator('img').first()).toHaveAttribute('src', /six-star-skins\/Tragodia/);
  const withFace = prices.filter({ has: page.getByRole('link', { name: /^Horn · / }) });
  await expect(withFace.locator('img').first()).toHaveAttribute('src', /star-icons\/Horn/);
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
  const track = review.getByRole('list', { name: 'Where this update stands' });
  await expect(track.locator('[aria-current]')).toContainText('In review');
  await review.getByRole('button', { name: 'Publish now' }).click();
  const confirm = page.getByRole('dialog', { name: 'Publish this Skin Planner update?' });
  await expect(confirm).toContainText(`${fixture.prices.length} outfit prices and ${fixture.entries.length} shop rotations`);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(review.getByText('Scheduled', { exact: true })).toBeVisible();
  expect(await adminNotices(page)).toEqual(['Auto-publish resumed', 'Auto-publish paused']);
  await review.getByRole('button', { name: 'Publish now' }).click();
  await confirm.getByRole('button', { name: 'Publish update' }).click();
  await expect(review.getByText('Published', { exact: true })).toBeVisible();
  // Announced once the answer says the update is live, and every step is behind it.
  expect((await adminNotices(page))[0]).toBe('Skin Planner update published');
  await expect(track.locator('[aria-current]')).toHaveCount(0);
  await expect(review.getByRole('button', { name: 'Publish now' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
