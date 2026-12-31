import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires the local Terra review');

async function checkExploration(page: Page) {
  await expect(page.locator('[data-story-caption], [data-story-place], [data-site-title]')).toHaveCount(0);
  await expect(page.locator('[data-landmark][title], [data-landmark]:not([aria-label]), [data-landmark][aria-label=""]')).toHaveCount(0);
  await expect(page.locator('[data-node], [data-route], [data-terra-intro]')).toHaveCount(0);
}

test('only country names remain visible while exploring, including pointer hover and keyboard focus', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('arkpedia.story-progress.v1', '{"main_0":[0]}'));
  await page.goto('/story?place=lungmen');
  const model = page.locator('[data-landmark="lungmen"]');
  const pin = page.locator('[data-pin="lungmen"]');
  const atlas = page.locator('[data-terra-motion="atlas"]');
  await expect(model).toBeInViewport();
  await expect(model).toHaveAccessibleName('Necessary Solutions');
  await expect(pin).toBeInViewport();
  await expect(pin).toHaveText('Lungmen');
  await checkExploration(page);
  if (!isMobile) {
    await page.waitForTimeout(200);
    await model.hover();
    await expect(model.locator('svg')).toBeVisible();
    await checkExploration(page);
    await page.mouse.move(0, 0);
  }
  await page.keyboard.press('Tab');
  await model.focus();
  await expect(model.locator('svg')).toBeVisible();
  await checkExploration(page);
  const before = await atlas.boundingBox();
  if (isMobile) await model.tap();
  else await model.press('Enter');
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'main_5');
  await expect(page.getByRole('combobox', { name: 'Storyline' })).toContainText('Arc · Chernobog');
  await expect(page.locator('[data-region]')).toHaveText('Lungmen');
  await expect(page.locator('#terra-selected-title')).toHaveText('Necessary Solutions');
  await page.keyboard.press('Escape');
  await expect(model).toBeInViewport();
  await checkExploration(page);
  expect(await atlas.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.story-progress.v1'))).toBe('{"main_0":[0]}');
});

test('tightly grouped miniatures remain independently selectable at phone zoom without tags', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [id, key] of [['act49side', 'sky-mirror-pavilion'], ['act19mini', 'mangshan-market'], ['act15d5', 'no-sequel']]) {
    await page.goto('/story?place=' + id);
    const model = page.locator('[data-landmark="' + key + '"]');
    await expect(model).toBeInViewport();
    const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
    await zoom.click();
    await zoom.click();
    await expect(model).toBeInViewport();
    await checkExploration(page);
    await model.click();
    await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', id);
  }
});

test('library-only landmarks open a clickable cover before explicit inspection', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [id, key] of [['act21mini', 'blackflow-plantation'], ['act50side', 'azure-dream']]) {
    await page.goto('/story?place=' + id);
    const model = page.locator('[data-landmark="' + key + '"]');
    await expect(model).toBeInViewport();
    await checkExploration(page);
    if (isMobile) await model.tap();
    else await model.click();
    await expect(page.locator('[data-selected-story]')).toHaveAttribute('data-selected-story', id);
    const card = page.locator('[data-node][aria-current]');
    await expect(page.locator('[data-inspecting="false"]')).toBeVisible();
    await expect(card).toHaveAttribute('data-story-id', id);
    await expect(page.locator('[data-route], [data-terra-model]')).toHaveCount(0);
    if (isMobile) await card.tap();
    else await card.click();
    await expect(page.locator('.story-chapter-dialog')).toBeVisible();
    await expect(page).toHaveURL(new RegExp('chapter=' + id));
    await page.keyboard.press('Escape');
    await expect(card).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open story' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(model).toBeVisible();
    await checkExploration(page);
  }
});

test('map markers have a named control and can be enabled without bringing back story tags', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?place=main_10');
  const trigger = page.getByRole('button', { name: 'Map markers', exact: true });
  await expect(trigger).toHaveAttribute('title', 'Map markers');
  await expect(trigger).toHaveText('Markers');
  await expect(page.locator('[data-landmark="victoria"]')).toBeInViewport();
  await expect(page.locator('[data-landmark="glasgow-gym"]')).toBeInViewport();
  await checkExploration(page);
  await trigger.click();
  const panel = page.getByRole('region', { name: 'Map markers' });
  await panel.getByRole('switch', { name: 'Story types' }).click();
  await panel.getByRole('button', { name: 'Close markers' }).click();
  await expect(page.locator('[data-layer-type]').first()).toBeAttached();
  await checkExploration(page);
});
