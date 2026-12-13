import { expect, test, type Page } from '@playwright/test';

// Sample rendered pixels underneath text, with its ink hidden for the capture.
// White/black art cover both extremes without relying on a particular CDN image.
async function readableText(page: Page, selectors: string) {
  const samples = await page.locator(selectors).evaluateAll(elements => elements.flatMap(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const result: { text: string; color: string; x: number; y: number }[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement!;
      if (!node.textContent?.trim() || parent.closest('.visually-hidden') || !parent.checkVisibility()) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      // Range rectangles include clipped text. In the phone's scrolling jump bar,
      // that part of the label would sample the Launch Time button or the gutter.
      const strip = parent.closest('.event-jump-nav')?.getBoundingClientRect();
      for (const rect of range.getClientRects()) {
        if (rect.height < 3 || rect.top < 0 || rect.bottom > innerHeight) continue;
        const left = Math.max(0, strip?.left ?? 0, rect.left);
        const right = Math.min(innerWidth, strip?.right ?? innerWidth, rect.right);
        if (right <= left) continue;
        for (const fraction of [.1, .5, .9]) {
          const x = left + (right - left) * fraction;
          result.push({ text: node.textContent.trim(), color: getComputedStyle(parent).color, x, y: rect.top + rect.height / 2 });
        }
      }
    }
    return result;
  }));
  expect(samples.length).toBeGreaterThan(10);
  const background = (await page.screenshot()).toString('base64');
  const measured = await page.evaluate(async ({ samples, background }) => {
    const image = new Image(); image.src = `data:image/png;base64,${background}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!; context.drawImage(image, 0, 0);
    const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const luminance = (rgb: number[]) => rgb.reduce((sum, value, index) => {
      const v = value / 255;
      return sum + [.2126, .7152, .0722][index] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    }, 0);
    return samples.map(sample => {
      ink.fillStyle = sample.color; ink.fillRect(0, 0, 1, 1);
      const foreground = luminance(Array.from(ink.getImageData(0, 0, 1, 1).data).slice(0, 3));
      const pixel = context.getImageData(Math.floor(sample.x * image.width / innerWidth), Math.floor(sample.y * image.height / innerHeight), 1, 1).data;
      const ground = luminance(Array.from(pixel).slice(0, 3));
      return { text: sample.text, ratio: (Math.max(foreground, ground) + .05) / (Math.min(foreground, ground) + .05) };
    });
  }, { samples, background });
  expect(measured.filter(sample => sample.ratio < 4.5), 'event text below 4.5:1 over artwork').toEqual([]);
}

for (const theme of ['dark', 'light']) test(`event text stays readable over bright and dark artwork (${theme})`, async ({ page }) => {
  // Four to six full-viewport captures and canvas reads per theme on shared CI runners.
  test.setTimeout(60_000);
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Both artwork extremes are painted below. Keep the image elements in layout,
  // without tying the pixel samples to dozens of unrelated CDN downloads.
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=', 'base64');
  await page.route('https://**/*', route => route.request().resourceType() === 'image'
    ? route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: pixel })
    : route.fallback());
  await page.goto('/events/' + encodeURIComponent("[Rerun] The Masses' Travels Rerun"));
  await expect(page.locator('.artwork-heading h1')).toBeVisible();
  await expect(page.locator('.event-jump-nav')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Hide ink once for all samples. Text fill leaves computed color and text
  // geometry intact without repainting the entire page between captures.
  await page.addStyleTag({ content: `
    .event-page-art img { visibility: hidden; }
    .artwork-page * { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }
  ` });
  for (const art of ['#fff', '#000']) {
    await page.locator('.event-page-art').evaluate((el, art) => { (el as HTMLElement).style.background = art; }, art);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const header = '.artwork-heading h1, .artwork-heading .sub, .artwork-heading .eyebrow, .event-jump-link, .event-detail-lineup h4, .event-detail-featured-op';
    const strip = page.locator('.event-jump-nav');
    // The scroll spy updates on the next animation frame. Sample the active
    // link's color and its background in the same state after each jump.
    await expect(strip.locator('.event-jump-link').first()).toHaveAttribute('aria-current', 'true');
    await strip.evaluate(el => { el.scrollLeft = 0; });
    await readableText(page, header);
    if (await strip.evaluate(el => el.scrollWidth > el.clientWidth)) {
      await strip.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      await expect(strip.locator('.event-jump-link').last()).toBeInViewport({ ratio: 0.95 });
      await readableText(page, header);
    }
    await page.locator('#event-section-panel-rewards').evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await expect(strip.locator('#event-section-tab-rewards')).toHaveAttribute('aria-current', 'true');
    const nav = await page.locator('.event-detail-sticky-nav').boundingBox();
    const heading = await page.locator('#event-section-panel-rewards .event-section-head h3').first().boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(nav!.y + nav!.height);
    await readableText(page, '#event-section-panel-rewards .event-section-head h3, #event-section-panel-rewards .artwork-glass > .hint, #event-section-panel-rewards .artwork-glass .tab, .reward-summary-group h4, .reward-summary-tile');
  }
});
