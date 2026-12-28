import { expect, test } from '@playwright/test';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreStoryProps } from '../../lib/story/storyPageData';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
});

test('the chapter cover stays whole beside the reading controls, including on phones', async ({ page }) => {
  await page.goto('/story?chapter=main_3');
  const dialog = page.locator('.story-chapter-dialog');
  const art = dialog.locator('.story-chapter-art');
  await expect(art).toBeVisible();
  await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await art.evaluate(img => getComputedStyle(img).objectFit), 'the cover is whole').toBe('contain');
  const [top, cover, head] = await Promise.all([dialog.locator('.story-chapter-top').boundingBox(), art.boundingBox(), dialog.locator('.story-chapter-head').boundingBox()]);
  expect(top && cover && head, 'all on screen').toBeTruthy();
  expect(Math.abs(cover!.x - top!.x), 'the cover starts at the edge').toBeLessThanOrEqual(1);
  expect(head!.x + head!.width, 'the chapter line reaches the other edge').toBeGreaterThanOrEqual(top!.x + top!.width - 1);
  expect(head!.x, 'the chapter line is beside the cover').toBeGreaterThanOrEqual(cover!.x + cover!.width);
  expect(Math.abs((head!.y + head!.height / 2) - (cover!.y + cover!.height / 2)), 'their middles are level').toBeLessThanOrEqual(2);
});

test('the newest chapters show a mirrored cover in the list and popup, the reader cover while off the story canvas', async ({ page }) => {
  await page.goto('/story?view=list&category=main');
  // Whether a chapter is on the canvas is the map's, which moves with the data: chapters 16 and
  // 17 had only reader covers until the map drew them (pin of 2026-12-11). Read it from the
  // page. The off-canvas rule itself is held by scripts/tests/test-story-library.ts with a map
  // of its own, whatever the live map draws.
  const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  const props = restoreStoryProps(unpackPageProps(data.props.pageProps));
  const onCanvas = new Set(props.map.elements.flatMap(element => element.type === 'picture' && element.image && element.link?.story ? [element.link.story] : []));
  for (const chapter of [16, 17]) {
    const card = page.locator(`.story-list-card[href="/story?chapter=main_${chapter}"]`);
    const cover = onCanvas.has(`main_${chapter}`)
      ? /^https:\/\/assets\.arkpedia\.net\/arkpedia\/arkpedia-image-assets\/[a-f0-9]{40}\/[^?#]+\.webp$/
      : new RegExp(`^https://assets\\.arkpedia\\.net/arkpedia/arkpedia-image-assets/[a-f0-9]{40}/story-map/timo-main_${chapter}-[a-f0-9]+\\.webp$`);
    await expect(card.locator('img')).toHaveAttribute('src', cover);
    await card.click();
    const dialog = page.locator('.story-chapter-dialog');
    const image = dialog.locator('.story-chapter-art');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', cover);
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await image.evaluate(img => getComputedStyle(img).objectFit)).toBe('contain');
    await expect(dialog.getByRole('link', { name: /Start reading/ })).toHaveAttribute('href', `/story/read?chapter=main_${chapter}&part=0`);
    await expect(dialog.getByRole('link', { name: "Timo's Story Reader" })).toHaveAttribute('href', new RegExp(`#main&main_${chapter}&0$`));
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  }
});

test('synopsis and read state are independent and accessible with the keyboard', async ({ page }) => {
  await page.goto('/story?chapter=main_0');
  const part = page.locator('.story-chapter-dialog .story-chapter-part').first();
  const synopsis = part.locator('summary');
  await synopsis.press('Enter');
  await expect(part.locator('details p')).toBeVisible();
  const bookmark = part.getByRole('button', { name: /Mark .* as read/ });
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await bookmark.press('Space');
  await expect(part.locator('.story-read-check')).toHaveAttribute('aria-pressed', 'true');
  await expect(part.locator('details p')).toBeVisible();
});

test('a saved line resumes the first unread episode without marking it complete', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('arkpedia.story-reader-place.v1.act11d0.0', '4'));
  await page.goto('/story?view=list&chapter=act11d0');
  const dialog = page.locator('.story-chapter-dialog');
  await expect(dialog.getByRole('status')).toHaveText('In progress');
  await expect(dialog.getByRole('link', { name: 'Continue reading' })).toHaveAttribute('href', '/story/read?chapter=act11d0&part=0');
  await expect(dialog.locator('.story-chapter-part').nth(2).locator('.story-chapter-name')).toBeInViewport();
  await dialog.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(dialog.getByRole('link', { name: 'Read again' })).toHaveAttribute('href', '/story/read?chapter=act11d0&part=0');
});
