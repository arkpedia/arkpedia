import { expect, test } from '@playwright/test';

const MOCK_ART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600" fill="#234"/></svg>`;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
    version: 1,
    analytics: false,
    externalMedia: false,
    externalMediaChosen: true,
    savedAt: Date.now(),
  })));
});

test('Story Map wheel zoom stays centered around the cursor in embedded and full-screen modes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop wheel zoom check');
  await page.goto('/story?view=diagram');
  const viewport = page.locator('.story-map-viewport');
  const board = page.locator('.story-map-board');
  await expect(board).toBeVisible();
  // Begin the cursor test from the authored full-board overview. The default
  // opening size now keeps the smaller targets usable on all screens.
  const fit = page.getByRole('button', { name: 'Fit', exact: true });
  if (await fit.isEnabled()) await fit.click();
  await expect.poll(() => viewport.evaluate(el => el.querySelector('.story-map-board')!.getBoundingClientRect().width <= el.clientWidth)).toBe(true);

  // Start slightly zoomed in so both axes have scroll room (no edge clamping on tick 1).
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => viewport.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);

  const box = (await viewport.boundingBox())!;
  const cursor = { x: Math.round(box.x + box.width * 0.72), y: Math.round(box.y + box.height * 0.32) };

  const measureBoardPoint = async (clientX: number, clientY: number) => viewport.evaluate((el, pt) => {
    const r = el.getBoundingClientRect();
    const b = el.querySelector('.story-map-board')!.getBoundingClientRect();
    const vx = pt.x - r.left - el.clientLeft;
    const vy = pt.y - r.top - el.clientTop;
    return {
      width: b.width,
      height: b.height,
      vx,
      vy,
      rx: (el.scrollLeft + vx) / b.width,
      ry: (el.scrollTop + vy) / b.height,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  }, { x: clientX, y: clientY });

  const before = await measureBoardPoint(cursor.x, cursor.y);

  // Fire a rapid burst of Ctrl+wheel zoom-in ticks without pausing between events.
  await viewport.evaluate((el, pt) => {
    for (let i = 0; i < 6; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: -60,
      }));
    }
  }, cursor);

  const zoomedIn = await measureBoardPoint(cursor.x, cursor.y);
  expect(zoomedIn.width).toBeGreaterThan(before.width * 2);
  const driftInX = Math.abs(before.rx * zoomedIn.width - (zoomedIn.scrollLeft + zoomedIn.vx));
  const driftInY = Math.abs(before.ry * zoomedIn.height - (zoomedIn.scrollTop + zoomedIn.vy));
  expect(driftInX, 'embedded zoom-in X drift').toBeLessThanOrEqual(2);
  expect(driftInY, 'embedded zoom-in Y drift').toBeLessThanOrEqual(2);

  // Zoom back out partway at the same cursor position.
  await viewport.evaluate((el, pt) => {
    for (let i = 0; i < 3; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: 60,
      }));
    }
  }, cursor);

  const zoomedOut = await measureBoardPoint(cursor.x, cursor.y);
  expect(zoomedOut.width).toBeLessThan(zoomedIn.width * 0.8);
  expect(zoomedOut.width).toBeGreaterThan(before.width * 1.2);
  const driftOutX = Math.abs(before.rx * zoomedOut.width - (zoomedOut.scrollLeft + zoomedOut.vx));
  const driftOutY = Math.abs(before.ry * zoomedOut.height - (zoomedOut.scrollTop + zoomedOut.vy));
  expect(driftOutX, 'embedded zoom-out X drift').toBeLessThanOrEqual(2);
  expect(driftOutY, 'embedded zoom-out Y drift').toBeLessThanOrEqual(2);

  // In full-screen mode, plain wheel (no Ctrl/⌘) also zooms around the cursor.
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(page.locator('.story-map-frame')).toHaveClass(/is-full/);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => viewport.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);

  const fullBox = (await viewport.boundingBox())!;
  const fullCursor = { x: Math.round(fullBox.x + fullBox.width * 0.68), y: Math.round(fullBox.y + fullBox.height * 0.36) };
  const fullBefore = await measureBoardPoint(fullCursor.x, fullCursor.y);

  await viewport.evaluate((el, pt) => {
    for (let i = 0; i < 5; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: -60,
      }));
    }
  }, fullCursor);

  const fullAfter = await measureBoardPoint(fullCursor.x, fullCursor.y);
  expect(fullAfter.width).toBeGreaterThan(fullBefore.width * 1.8);
  const fullDriftX = Math.abs(fullBefore.rx * fullAfter.width - (fullAfter.scrollLeft + fullAfter.vx));
  const fullDriftY = Math.abs(fullBefore.ry * fullAfter.height - (fullAfter.scrollTop + fullAfter.vy));
  expect(fullDriftX, 'fullscreen zoom-in X drift').toBeLessThanOrEqual(2);
  expect(fullDriftY, 'fullscreen zoom-in Y drift').toBeLessThanOrEqual(2);
});

test('SkinZoomOverlay wheel zoom stays centered around the cursor', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop wheel zoom check');
  // Provide a real 800x600 image so the artwork renders at full size even with ARKPEDIA_CONTENT_DISABLED=1.
  await page.route(/\.(png|webp|jpe?g)(\?.*)?$/i, route => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: MOCK_ART_SVG,
  }));
  await page.goto('/operators/Botani');
  await page.getByRole('button', { name: /Enlarge Botani artwork/ }).click();
  const viewer = page.getByRole('dialog', { name: /artwork$/ });
  const img = viewer.locator('.skin-zoom-image');
  await expect(img).toBeVisible();
  await expect.poll(async () => (await img.boundingBox())?.width ?? 0).toBeGreaterThan(200);

  const before = (await img.boundingBox())!;
  // Pick an off-center point on the artwork.
  const cursor = { x: Math.round(before.x + before.width * 0.72), y: Math.round(before.y + before.height * 0.28) };
  const rx = (cursor.x - before.x) / before.width;
  const ry = (cursor.y - before.y) / before.height;

  // Dispatch a rapid burst of wheel ticks at the off-center cursor.
  await viewer.evaluate((el, pt) => {
    for (let i = 0; i < 6; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: -80,
      }));
    }
  }, cursor);

  // Wait for the 50ms CSS transform transition to settle.
  await page.waitForTimeout(150);
  const after = (await img.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width * 2);
  expect(Math.abs((after.x + rx * after.width) - cursor.x), 'skin zoom-in X drift').toBeLessThanOrEqual(2);
  expect(Math.abs((after.y + ry * after.height) - cursor.y), 'skin zoom-in Y drift').toBeLessThanOrEqual(2);

  // Zoom all the way back out to MIN_SCALE and confirm it re-centers cleanly.
  await viewer.evaluate((el, pt) => {
    for (let i = 0; i < 12; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: 120,
      }));
    }
  }, cursor);
  await page.waitForTimeout(150);
  await expect(img).toHaveAttribute('style', /translate\(0px, 0px\) scale\(1\)/);
});

test('BaseMap Ctrl+wheel zoom stays centered around the cursor', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop wheel zoom check');
  await page.goto('/base');
  await page.locator('.base-setup-preset-card').first().click();
  await page.getByRole('button', { name: 'View base', exact: true }).click();
  const viewport = page.getByLabel('Zoomable base map', { exact: true });
  const content = viewport.locator('.base-map-content');
  await expect(content).toBeVisible();

  // Zoom in until the canvas overflows both viewport dimensions so scroll can anchor freely.
  const zoomInBtn = page.getByRole('button', { name: 'Zoom in', exact: true });
  for (let i = 0; i < 4; i++) {
    const overflows = await viewport.evaluate(el => el.scrollWidth > el.clientWidth + 40 && el.scrollHeight > el.clientHeight + 40);
    if (overflows) break;
    await zoomInBtn.click();
  }
  await expect.poll(() => viewport.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);

  const viewBox = (await viewport.boundingBox())!;
  const cursor = { x: Math.round(viewBox.x + viewBox.width * 0.68), y: Math.round(viewBox.y + viewBox.height * 0.36) };
  const before = (await content.boundingBox())!;
  const rx = (cursor.x - before.x) / before.width;
  const ry = (cursor.y - before.y) / before.height;

  await viewport.evaluate((el, pt) => {
    for (let i = 0; i < 5; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        clientX: pt.x,
        clientY: pt.y,
        deltaY: -60,
      }));
    }
  }, cursor);

  const after = (await content.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width * 1.4);
  expect(Math.abs((after.x + rx * after.width) - cursor.x), 'base map zoom-in X drift').toBeLessThanOrEqual(2);
  expect(Math.abs((after.y + ry * after.height) - cursor.y), 'base map zoom-in Y drift').toBeLessThanOrEqual(2);
});
