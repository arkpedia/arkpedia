import { expect, test, type Locator, type Page } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires the local reference gallery');
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

const tray = (page: Page) => page.locator('[data-terra-references]');
const opener = (page: Page) => tray(page).locator('button:visible:has(img)').first();
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Story art gallery' });
const picture = (page: Page) => dialog(page).locator('[data-reference-main]');
const inspect = (page: Page) => page.locator('[data-inspect]');

async function loaded(image: Locator) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(image).toHaveAttribute('alt', /\S/);
}

test('art loads on inspection, opens at full size and returns to the same camera', async ({ page }) => {
  const requests: URL[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.includes('/references/')) requests.push(url);
  });
  await page.goto('/story?story=act30side');
  await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(tray(page)).toHaveCount(0);
  expect(requests).toHaveLength(0);
  const before = await page.locator('[data-node][aria-current]').boundingBox();
  await inspect(page).press('Enter');
  await expect(tray(page)).toHaveAttribute('data-terra-references', 'lake-silberneherze');
  await loaded(opener(page).locator('img:visible').first());
  expect(requests.every(url => url.pathname.endsWith('/art/45_g2_trainwalkway.webp') || url.pathname.endsWith('/lake-silberneherze.json'))).toBe(true);
  const camera = await inspect(page).boundingBox();
  await opener(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(picture(page)).toHaveAttribute('data-reference-main', '45_g2_trainwalkway.png');
  await loaded(picture(page).locator('img'));
  await expect(dialog(page)).toContainText('Hypergryph / Yostar');
  await page.keyboard.press('ArrowRight');
  await expect(picture(page)).toHaveAttribute('data-reference-main', '45_g7_lakescenery_n.png');
  await page.keyboard.press('=');
  await expect(picture(page)).toHaveAttribute('data-zoom', '1.25');
  await dialog(page).getByRole('button', { name: 'Fit artwork' }).click();
  await expect(picture(page)).toHaveAttribute('data-zoom', '1');
  await dialog(page).getByRole('button', { name: 'Next image' }).click();
  await expect(picture(page)).toHaveAttribute('data-reference-main', '45_g8_kjeragstreet.png');
  await loaded(picture(page).locator('img'));
  await dialog(page).getByRole('button', { name: 'Previous image' }).click();
  await expect(picture(page)).toHaveAttribute('data-reference-main', '45_g7_lakescenery_n.png');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => inspect(page).boundingBox()).toEqual(camera);
  await page.keyboard.press('Escape');
  await expect(inspect(page)).toBeFocused();
  await expect(tray(page)).toHaveCount(0);
  await expect.poll(() => page.locator('[data-node][aria-current]').boundingBox()).toEqual(before);
  expect(requests.every(url => url.origin === new URL(page.url()).origin)).toBe(true);
});

test('the searchable gallery has all sites and leaves the inspected story in place', async ({ page }) => {
  await page.goto('/story?story=main_10');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await inspect(page).press('Enter');
  await opener(page).click();
  await dialog(page).getByRole('button', { name: 'All stories' }).click();
  const search = dialog(page).getByRole('searchbox');
  await expect(search).toBeFocused();
  const results = dialog(page).locator('[data-reference-story]');
  await expect(results).toHaveCount(97);
  for (const site of ['blackflow-plantation', 'azure-dream']) {
    await expect(dialog(page).locator('[data-reference-story="' + site + '"]')).toHaveCount(1);
  }
  await search.fill('nonesuch');
  await expect(dialog(page)).toContainText('No matching stories');
  await search.fill('blesk');
  await expect(results).toContainText('The streets of Bresk');
  await search.fill('Jinda');
  await expect(results).toContainText('Mitsukue after dark');
  await search.fill('Infy Stargate');
  await expect(results).toHaveCount(1);
  await search.press('Enter');
  await expect(picture(page)).toHaveAttribute('data-reference-main', 'pic_rogue_3_kv1.png');
  await loaded(picture(page).locator('img'));
  await expect(dialog(page)).toContainText('Infy Icefield');
  await expect(dialog(page)).toContainText('The Stargate');
  await dialog(page).getByRole('button', { name: 'Close reference gallery' }).click();
  await expect(tray(page)).toHaveAttribute('data-terra-references', 'victoria');
  await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(opener(page)).toBeFocused();
});

test('stale data stays hidden, retry recovers and the reference controls clear the model', async ({ page }) => {
  await page.route('**/references/joklumarkar-gate.json*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), revision: 'expired' } });
  });
  await page.goto('/story?story=rogue_3');
  await inspect(page).press('Enter');
  await expect(tray(page)).toContainText('Artwork unavailable');
  await expect(tray(page).locator('img')).toHaveCount(0);
  await page.unroute('**/references/joklumarkar-gate.json*');
  await tray(page).getByRole('button', { name: 'Retry' }).click();
  await loaded(opener(page).locator('img:visible').first());
  for (const [width, height] of [[320, 568], [568, 320], [844, 390], [886, 560], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(tray(page)).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => tray(page).evaluate(el => {
      const box = el.getBoundingClientRect();
      const scene = el.closest('[data-inspecting]')!;
      return [...scene.querySelectorAll('[data-inspect], [data-region], :scope > div:first-child button')].every(target => {
        const other = target.getBoundingClientRect();
        return box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top;
      });
    }), { message: 'No overlap at ' + width + '×' + height }).toBe(true);
  }
});
