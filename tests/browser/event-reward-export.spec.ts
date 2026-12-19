import { createHash } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const event = '/events/' + encodeURIComponent('[Side Story – Crossover] Thunder in the Azure Dream') + '#rewards';

// Keep the full canvas export but isolate label, clipboard and gesture checks
// from artwork transfer and decoding. Quantity tests cover the art and its fallback.
async function fixtureRewardArtwork(page: Page) {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=', 'base64');
  await page.route('**/event-transitions/players/**/menu.webp', route => route.fulfill({ contentType: 'image/png', body: pixel }));
  await page.route(/\/arkpedia-(?:image|skin)-assets\//, route => route.request().resourceType() === 'image'
    ? route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: pixel })
    : route.fallback());
}

async function openImage(page: Page) {
  await page.getByRole('button', { name: 'View rewards image fullscreen', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save image', exact: true })).toBeEnabled();
}

async function overviewFits(page: Page) {
  const dialog = page.getByRole('dialog');
  const image = dialog.locator('.reward-image-preview img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
  await image.evaluate(el => (el as HTMLImageElement).decode());
  await expect(image).toHaveCSS('opacity', '1');
  const layout = await dialog.evaluate(el => {
    const preview = el.querySelector('.reward-image-preview')!;
    const image = preview.querySelector('img')!;
    const rect = image.getBoundingClientRect();
    const footer = el.querySelector('.reward-image-footer')!.getBoundingClientRect();
    return {
      containers: [el, el.querySelector('.account-dialog-body')!, preview].map(node => ({ x: node.scrollWidth - node.clientWidth, y: node.scrollHeight - node.clientHeight })),
      fit: getComputedStyle(image).objectFit,
      image: { top: rect.top, bottom: rect.bottom, height: rect.height },
      footer: { top: footer.top, bottom: footer.bottom },
      viewport: innerHeight,
      frameWidth: el.getBoundingClientRect().width,
      centerX: el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2,
      centerY: el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2,
      viewportWidth: document.documentElement.getBoundingClientRect().width,
      pageWidth: parseFloat(getComputedStyle(el).getPropertyValue('--frame-max')),
      mobile: innerWidth <= 720,
      footerGap: el.getBoundingClientRect().bottom - footer.bottom,
      footerInset: parseFloat(getComputedStyle(el.querySelector('.account-dialog-body')!).paddingBottom) + parseFloat(getComputedStyle(el).borderBottomWidth),
      fittedImageHeight: Math.min(image.naturalHeight, rect.width * image.naturalHeight / image.naturalWidth),
    };
  });
  for (const box of layout.containers) { expect(box.x).toBeLessThanOrEqual(1); expect(box.y).toBeLessThanOrEqual(1); }
  expect(['contain', 'scale-down']).toContain(layout.fit);
  expect(layout.frameWidth).toBeLessThanOrEqual(layout.pageWidth);
  // The root frame excludes the reserved scrollbar gutter, matching page content.
  expect(Math.abs(layout.centerX - layout.viewportWidth / 2), 'dialog is horizontally centered').toBeLessThanOrEqual(1);
  expect(Math.abs(layout.centerY - layout.viewport / 2), 'dialog is vertically centered').toBeLessThanOrEqual(1);
  if (layout.mobile) {
    expect(layout.image.height, 'mobile preview has no tall empty canvas around the poster').toBeLessThanOrEqual(layout.fittedImageHeight + 1);
    expect(layout.footerGap, 'mobile dialog ends below its actions without an empty lower panel').toBeLessThanOrEqual(layout.footerInset + 1);
  }
  expect(layout.image.height).toBeGreaterThan(0);
  expect(layout.image.top).toBeGreaterThanOrEqual(0);
  expect(layout.image.bottom).toBeLessThanOrEqual(layout.footer.top);
  expect(layout.footer.bottom).toBeLessThan(layout.viewport);
  await expect(dialog.getByRole('button', { name: 'Copy image', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save image', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Zoom rewards|Fit rewards/ })).toHaveCount(0);
}

for (const theme of ['dark', 'light']) {
  test(`reward image preserves every displayed quantity in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      const labels: string[] = [];
      const images: string[] = [];
      Object.assign(window, { rewardExportLabels: labels, rewardExportImages: images });
      const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
      Object.defineProperty(HTMLImageElement.prototype, 'src', { ...source, set(value: string) {
        images.push(value);
        source.set!.call(this, value);
      } });
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
        labels.push(text);
        if (maxWidth === undefined) draw.call(this, text, x, y);
        else draw.call(this, text, x, y, maxWidth);
      };
    }, theme);
    // Exercise a present menu and a missing-menu regional fallback without CDN
    // timing deciding which artwork is current when the export starts.
    await page.route('**/event-transitions/players/**/menu.webp', route => theme === 'light'
      ? route.fulfill({ status: 404, body: 'missing menu' })
      : route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=', 'base64') }));
    await page.goto(event);
    await page.locator('#event-section-tab-rewards').click();
    const expected = await page.locator('.reward-summary-tile b').allTextContents();
    expect(expected.length).toBeGreaterThan(10);
    const backdrop = page.locator('.event-page-art img');
    if (theme === 'light') await expect(backdrop).not.toHaveAttribute('src', /\/event-transitions\/players\//);
    const artwork = await backdrop.getAttribute('src');
    expect(artwork).toBeTruthy();
    await page.evaluate(() => { (window as unknown as { rewardExportImages: string[] }).rewardExportImages.length = 0; });
    // A missing CDN image must not remove its reward, quantity or the download.
    if (theme === 'light') await page.route('**/arkpedia-image-assets/**', route => route.abort());
    await openImage(page);
    const waiting = page.waitForEvent('download');
    const save = page.getByRole('button', { name: 'Save image', exact: true });
    await save.click();
    const download = await waiting;
    expect(await download.failure()).toBeNull();
    const png = await readFile((await download.path())!);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    const previewHash = await page.getByRole('dialog').locator('img').evaluate(async image => {
      const bytes = await (await fetch((image as HTMLImageElement).src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
    });
    expect(createHash('sha256').update(png).digest('hex')).toBe(previewHash);
    // The exporter chooses a wider canvas as live reward lists grow. Fitting the
    // preview must preserve those original pixels, never resize the saved PNG.
    expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(2880);
    expect(await page.getByRole('dialog').locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(png.readUInt32BE(16));
    expect(png.readUInt32BE(20)).toBeGreaterThan(800);
    const labels = await page.evaluate(() => (window as unknown as { rewardExportLabels: string[] }).rewardExportLabels);
    expect(labels.filter(text => text.startsWith('×') || text.startsWith('~')).sort()).toEqual(expected.sort());
    expect(labels).toContain('Originite Prime');
    expect(labels).toContain('EVENT REWARDS');
    expect(labels).toContain('FREE OPERATOR');
    expect(labels.some(text => /^Total [\d,.]+ EXP$/.test(text))).toBe(true);
    expect(labels.some(text => /^Total [\d,.]+ pulls/.test(text))).toBe(true);
    const images = await page.evaluate(() => (window as unknown as { rewardExportImages: string[] }).rewardExportImages);
    expect(images, 'download uses the displayed regional artwork, including Global replacements').toContain(artwork);
    expect(labels.join(' ')).not.toContain('Global dates and rewards await confirmation');
    await expect(save).toBeEnabled();
  });
}

for (const [title, operator, skin] of [
  ["[Side Story – Celebration] The Masses' Travels", true, true],
  ['Positional Football Championship', false, true],
  ['Lifestyle Aid', false, false],
] as const) {
  test(`reward image features only the available free rewards: ${title}`, async ({ page }) => {
    await page.addInitScript(() => {
      const labels: string[] = [];
      Object.assign(window, { rewardExportLabels: labels });
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
        labels.push(text);
        if (maxWidth === undefined) draw.call(this, text, x, y);
        else draw.call(this, text, x, y, maxWidth);
      };
    });
    await fixtureRewardArtwork(page);
    await page.goto('/events/' + encodeURIComponent(title));
    const navBtn = page.locator('#event-section-tab-rewards');
    if (await navBtn.count()) await navBtn.click();
    await expect(page.locator('.reward-summary-tile b').first()).toBeVisible();
    const expected = await page.locator('.reward-summary-tile b').allTextContents();
    expect(expected.length).toBeGreaterThan(0);
    await openImage(page);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save image', exact: true }).click();
    expect(await (await waiting).failure()).toBeNull();
    const labels = await page.evaluate(() => (window as unknown as { rewardExportLabels: string[] }).rewardExportLabels);
    expect(labels.includes('FREE OPERATOR')).toBe(operator);
    expect(labels.includes('FREE SKIN')).toBe(skin);
    expect(labels.filter(text => text.startsWith('×') || text.startsWith('~')).sort()).toEqual(expected.sort());
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const theme of ['dark', 'light']) {
  test(`Act or Die rerun features Miss.Christine's full artwork in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      const draws: { src: string; x: number; y: number; width: number; height: number }[] = [];
      const panels: { x: number; y: number; width: number; height: number }[] = [];
      const names: number[] = [];
      Object.assign(window, { welfareDraws: draws, welfarePanels: panels, welfareNames: names });
      const rect = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
        if (x > 0 && width > 200 && width < 700 && height > 150) panels.push({ x, y, width, height });
        return rect.call(this, x, y, width, height);
      };
      const text = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (label, x, y, maxWidth) {
        if (label === 'Miss.Christine') names.push(y);
        return maxWidth === undefined ? text.call(this, label, x, y) : text.call(this, label, x, y, maxWidth);
      };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source: CanvasImageSource, ...coordinates: number[]) {
        if (source instanceof HTMLImageElement && source.src.includes('five-star-skins/Miss.Christine')) {
          draws.push({ src: source.src, x: coordinates[0], y: coordinates[1], width: coordinates.length === 8 ? coordinates[6] : coordinates[2], height: coordinates.length === 8 ? coordinates[7] : coordinates[3] });
        }
        return Reflect.apply(draw, this, [source, ...coordinates]);
      };
    }, theme);
    // Stable dimensions prove the full-body image is drawn in the large feature slot.
    await page.route('**/five-star-skins/Miss.Christine*', route => route.fulfill({
      contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="872" height="1119"><rect width="872" height="1119" fill="teal"/></svg>',
    }));
    await page.goto('/events/' + encodeURIComponent('[Rerun] Act or Die Rerun'));
    await page.locator('#event-section-tab-rewards').click();
    await openImage(page);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save image', exact: true }).click();
    expect(await (await waiting).failure()).toBeNull();
    const { draws, panels, names } = await page.evaluate(() => {
      const w = window as unknown as { welfareDraws: { src: string; x: number; y: number; width: number; height: number }[]; welfarePanels: { x: number; y: number; width: number; height: number }[]; welfareNames: number[] };
      return { draws: w.welfareDraws, panels: w.welfarePanels, names: w.welfareNames };
    });
    expect(draws.length).toBeGreaterThan(0);
    expect(draws[0].width).toBeGreaterThan(200);
    expect(draws[0].height).toBeGreaterThan(300);
    const feature = panels.find(panel => panel.x <= draws[0].x && panel.y <= draws[0].y && panel.x + panel.width >= draws[0].x + draws[0].width && panel.y + panel.height >= draws[0].y + draws[0].height);
    expect(feature, 'feature art has a compact card rather than a page-height sidebar').toBeTruthy();
    expect(feature!.height).toBeLessThan(600);
    expect(names[0] - (draws[0].y + draws[0].height), 'name stays beside the artwork it describes').toBeLessThan(80);
  });
}


// Use the same export minimums as the quantity checks. The reward list
// determines the exact dimensions independently of the reader's viewport.
async function fullPosterSize(page: Page) {
  const size = await page.getByRole('dialog').locator('img').evaluate((image: HTMLImageElement) => ({
    width: image.naturalWidth, height: image.naturalHeight,
  }));
  expect(size.width).toBeGreaterThanOrEqual(2880);
  expect(size.height).toBeGreaterThan(800);
  return size;
}

test('Copy image puts the PNG on the clipboard; image links reopen the view and Escape restores the page', async ({ page }) => {
  await fixtureRewardArtwork(page);
  await page.addInitScript(() => {
    class FakeClipboardItem { constructor(readonly items: Record<string, Blob>) {} }
    Object.defineProperty(window, 'ClipboardItem', { value: FakeClipboardItem, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { write: async (items: FakeClipboardItem[]) => {
      const blob = items[0].items['image/png'];
      // Read the PNG header without decoding the entire poster a second time.
      const header = new DataView(await blob.slice(0, 24).arrayBuffer());
      Object.assign(window, { copiedReward: {
        types: Object.keys(items[0].items), type: blob.type, size: blob.size,
        dimensions: { width: header.getUint32(16), height: header.getUint32(20) },
      } });
    } } });
  });
  await page.goto(event);
  const trigger = page.getByRole('button', { name: 'View rewards image fullscreen', exact: true });
  await expect(page.locator('.reward-summary-actions').getByRole('button')).toHaveCount(1);
  await openImage(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('img')).toBeVisible();
  await dialog.getByRole('button', { name: 'Copy image', exact: true }).click();
  await expect(dialog.getByText('Image copied', { exact: true })).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as {
    copiedReward: { types: string[]; type: string; size: number; dimensions: { width: number; height: number } };
  }).copiedReward);
  expect(copied.types).toEqual(['image/png']);
  expect(copied.type).toBe('image/png');
  expect(copied.size).toBeGreaterThan(10_000);
  const link = new URL(page.url());
  link.hash = 'rewards/image';
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(new URL(page.url()).hash).toBe('#rewards');
  await page.goto(link.href);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').locator('img')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save image', exact: true })).toBeEnabled();
  await overviewFits(page);
  expect(copied.dimensions).toEqual(await fullPosterSize(page));
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const theme of ['dark', 'light']) {
  test(`dense celebrations export wide without losing rewards in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      const labels: { text: string; y: number }[] = [];
      Object.assign(window, { denseRewardLabels: labels });
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
        labels.push({ text, y });
        return maxWidth === undefined ? draw.call(this, text, x, y) : draw.call(this, text, x, y, maxWidth);
      };
    }, theme);
    await page.goto('/events/' + encodeURIComponent('[Celebration] Critical Phase Transition') + '#rewards');
    await expect(page.locator('.reward-summary-tile b').first()).toBeVisible();
    const expected = await page.locator('.reward-summary-tile b').allTextContents();
    expect(expected.length).toBeGreaterThan(40);
    await openImage(page);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save image', exact: true }).click();
    const png = await readFile((await (await waiting).path())!);
    expect(png.readUInt32BE(16), 'dense rewards use a wide composition').toBeGreaterThan(png.readUInt32BE(20));
    const labels = await page.evaluate(() => (window as unknown as { denseRewardLabels: { text: string; y: number }[] }).denseRewardLabels);
    expect(labels.filter(label => label.text.startsWith('×') || label.text.startsWith('~')).map(label => label.text).sort()).toEqual(expected.sort());
    const features = labels.filter(label => ['FREE OPERATOR', 'FREE SKIN'].includes(label.text));
    expect(features).toHaveLength(5);
    expect(new Set(features.map(label => label.y)).size, 'all five featured rewards share one row').toBe(1);
    await overviewFits(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const theme of ['dark', 'light']) test(`the entire reward overview fits without scrolling in ${theme}`, async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  await page.goto('/events/' + encodeURIComponent('[Story Collection] Bolívar Diagnosed') + '#rewards');
  await openImage(page);
  await overviewFits(page);
  await page.setViewportSize({ width: 900, height: 420 });
  await overviewFits(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await overviewFits(page);
  const preview = page.locator('.reward-image-preview');
  await preview.evaluate(el => { el.scrollTop = 1000; el.scrollLeft = 1000; });
  expect(await preview.evaluate(el => ({ x: el.scrollLeft, y: el.scrollTop }))).toEqual({ x: 0, y: 0 });
});

for (const theme of ['dark', 'light']) {
  test(`purchasable pack contents stay accessible in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/events/' + encodeURIComponent('[Crossover] Languid Sentiment'));
    const packsBtn = page.locator('#event-section-tab-packs');
    await packsBtn.click();
    await expect(page).toHaveURL(/#packs$/);
    const pack = page.locator('.event-pack-card').filter({ has: page.locator('.event-pack-card-name', { hasText: /^Fluffy and Warm Pack$/ }) });
    await expect(pack).toBeVisible();
    await pack.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Fluffy and Warm Pack', exact: true })).toBeVisible();
    await expect(dialog.getByText('Orundum', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close Fluffy and Warm Pack', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(pack).toBeFocused();
  });
}

for (const theme of ['dark', 'light']) test(`reward image zooms, pans and resets without moving its actions (${theme})`, async ({page}) => {
  // Generating the poster and checking its full layout three times can exceed
  // 30s on shared runners. Keep each interaction's normal assertion deadline.
  test.setTimeout(60_000);
  await fixtureRewardArtwork(page);
  await page.addInitScript(theme=>localStorage.setItem('theme',theme),theme);
  await page.goto(event); await openImage(page); await overviewFits(page);
  const viewer=page.getByRole('group',{name:'Rewards image viewer',exact:true});
  const image=viewer.locator('img');
  const save=page.getByRole('button',{name:'Save image',exact:true});
  const before=await save.boundingBox();
  await page.getByRole('button',{name:'Zoom in',exact:true}).click();
  await expect(viewer).toHaveAttribute('data-zoom','1.5');
  await viewer.focus(); await page.keyboard.press('+');
  const box=(await viewer.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down(); await page.mouse.move(box.x+box.width/2-50,box.y+box.height/2-70,{steps:5}); await page.mouse.up();
  const translation=await image.evaluate(el=>{const m=new DOMMatrix(getComputedStyle(el).transform);return Math.abs(m.m41)+Math.abs(m.m42)});
  expect(translation).toBeGreaterThan(1);
  expect(await save.boundingBox()).toEqual(before);
  await expect(save).toBeVisible();
  await page.getByRole('button',{name:'Fit image',exact:true}).click();
  await expect(viewer).toHaveAttribute('data-zoom','1'); await overviewFits(page);
  await viewer.hover(); await page.mouse.wheel(0,-200); await expect.poll(async()=>Number(await viewer.getAttribute('data-zoom'))).toBeGreaterThan(1);
  await viewer.focus(); await page.keyboard.press('0'); await overviewFits(page);
  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeHidden();
});


test('reward image accepts a two-finger pinch and touch pan',async({page},info)=>{
  test.skip(info.project.name!=='mobile','touch device journey');
  await fixtureRewardArtwork(page);
  await page.goto(event); await openImage(page); await overviewFits(page);
  await fullPosterSize(page);
  const viewer=page.getByRole('group',{name:'Rewards image viewer',exact:true});
  const box=(await viewer.boundingBox())!,x=box.x+box.width/2,y=box.y+box.height/2;
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-30,y,id:1},{x:x+30,y,id:2}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-60,y:y-15,id:1},{x:x+60,y:y+15,id:2}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(async()=>Number(await viewer.getAttribute('data-zoom'))).toBeGreaterThan(1.5);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:3}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-40,y:y-60,id:3}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const offset=await viewer.locator('img').evaluate(el=>{const m=new DOMMatrix(getComputedStyle(el).transform);return Math.abs(m.m41)+Math.abs(m.m42)});
  expect(offset).toBeGreaterThan(1);
  await page.getByRole('button',{name:'Fit image',exact:true}).click(); await overviewFits(page);
  await expect(page.getByRole('button',{name:'Save image',exact:true})).toBeVisible();
});
