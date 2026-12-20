import { expect, test } from '@playwright/test';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreFarmingPage } from '../../lib/farming/farmingPageData';

test('the randomized Azure Dream shop is omitted from Tier 3 farming recommendations', async ({ page }) => {
  // Each instant comes from the page's own event windows (pageProps.windows, from
  // event_materials.json): estimated dates move when they are confirmed, and which stage is
  // best for a material moves with the drop data, so neither is written here.
  await page.goto('/farming');
  const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  const { windows } = restoreFarmingPage(unpackPageProps(data.props.pageProps));
  if (!windows) throw new Error('The pinned farming page is missing its countdown windows.');
  const DAY = 86_400_000;
  const during = (name: RegExp, into: (w: { start: number; end: number }) => number) => {
    const window = [...windows.eventStore, ...Object.values(windows.materials).flat()].find(w => w.event && name.test(w.event));
    expect(window, `a window for ${name} in the pinned data`).toBeTruthy();
    return { at: new Date(into(window!)), event: window!.event! };
  };
  // Its third day: early, so no later store is close enough to count down to yet.
  const azure = during(/Thunder in the Azure Dream/, w => w.start + 3 * DAY);
  await page.clock.setFixedTime(azure.at);
  await page.goto('/farming');

  const tier3 = page.locator('#farming-tier-3');
  const eventStore = tier3.getByRole('button', { name: 'Event Store — show source' });
  // The randomized shop recommends nothing: Tier 3 points at stages only.
  await expect(tier3.getByRole('button', { name: /^[A-Z0-9]+(?:-[A-Z0-9]+)+ — show source$/ }).first()).toBeVisible();
  await expect(eventStore).toHaveCount(0);

  const flurry = during(/A Flurry to the Flame Rerun/, w => (w.start + w.end) / 2);
  await page.clock.setFixedTime(flurry.at);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(eventStore.first()).toBeVisible();
  await eventStore.first().click();
  await expect(page.getByRole('dialog')).toContainText('A Flurry to the Flame Rerun');
});

test('collapsed farming tiers leave keyboard order and source previews return focus', async ({ page }) => {
  await page.goto('/farming');
  const tier2 = page.getByRole('button', { name: 'Tier 2', exact: true });
  const tier1 = page.getByRole('button', { name: 'Tier 1', exact: true });
  await tier2.focus();
  await page.keyboard.press('Tab');
  await expect(tier1).toBeFocused();

  await tier2.press('Enter');
  await expect(tier2).toHaveAttribute('aria-expanded', 'true');
  await tier2.press('Tab');
  const source = page.locator('#farming-tier-2').getByRole('button').first();
  await expect(source).toBeFocused();
  await source.press('Enter');
  const popup = page.getByRole('dialog');
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await expect(source).toBeFocused();
  await expect(page).toHaveURL(/\/farming$/);

  await tier2.press('Enter');
  await expect(tier2).toHaveAttribute('aria-expanded', 'false');
  await tier2.press('Tab');
  await expect(tier1).toBeFocused();
});
