import { expect, test, type Page } from '@playwright/test';
import { readOnly } from './census-routes';

/*
 * The operator artwork fetches the outfit on screen, and another only when the reader
 * switches to it (lazy-images, 2026-09-29). /operators/Amiya fetched all six of Amiya's
 * outfits at full size at load: the picker's 68x46 thumbnails were each outfit's full
 * artwork, beside the 768px rendition the carousel showed. The thumbnails are the 320px
 * renditions now (AVIF, or WebP), and pages/operators/[name].tsx fetches another
 * outfit's artwork only when the reader points at, focuses or presses the control that
 * shows it (or autoplay turns to it), into a hidden copy inside the artwork's box.
 *
 * Dedicated (one page, driven), not a census check. Autoplay turns every 8s, so it is
 * paused once the page has hydrated: what is fetched before the reader does anything is
 * then what the load asked for, however slow the load.
 */

/** The artwork at a size the carousel shows it: a 768 or 1280 rendition, or the full file
 *  (an original under <rarity>-star-skins/, or the lossless PNG). Not the 320 thumbnails. */
const FULL_ART = /\/variants\/(?:avif|webp)\/w(?:768|1280)\/|\/[0-9a-f]{40}\/[a-z]+-star-skins\/|\/originals\//;
const THUMB = /\/variants\/(?:avif|webp)\/w320\//;
const SKIN_ART = /-star-skins\//;
/** The Spine runtime's chunk, the animated artwork's, and any model file. */
const ANIMATED_ART = /spine|DynamicArtwork|arkpedia-l2d-assets|\/model\.json/i;

const shown = (page: Page) => page.locator('.op-carousel-img-enter img').evaluate((img: HTMLImageElement) => decodeURIComponent(img.currentSrc));
async function settledFrame(page: Page) {
  // The outgoing picture sits outside the zoom button. It can paint during the wipe
  // even when the button and its fully decoded picture have collapsed to zero.
  await expect(page.locator('.op-carousel-img-exit')).toHaveCount(0);
  const picture = page.locator('.op-carousel-main-btn img');
  await expect(picture).toBeVisible();
  await expect(picture).toHaveCSS('opacity', '1');
  const artwork = await page.locator('.op-carousel-main').boundingBox();
  expect(await picture.boundingBox(), 'the selected artwork fills the pane at rest').toEqual(artwork);
  return {
    artwork,
    picker: await page.getByRole('group', { name: 'Operator outfits', exact: true }).boundingBox(),
    document: await page.evaluate(() => document.documentElement.scrollHeight),
  };
}
const arrived = (page: Page) => expect.poll(() => page.locator('.op-carousel-img-enter img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 20_000 }).toBe(true);

test('the operator artwork fetches the outfit on screen, and another only when the reader switches to it', async ({ page }) => {
  test.setTimeout(90_000);
  await readOnly(page);
  const images: string[] = [];
  page.on('request', (request) => { if (request.resourceType() === 'image') images.push(decodeURIComponent(request.url())); });
  // Animated art (components/skins/DynamicArtwork.tsx) loads its runtime and model only when the
  // reader presses Animated in the focused view: never with the page, never on an outfit switch.
  const animated: string[] = [];
  page.on('request', (request) => { if (ANIMATED_ART.test(request.url())) animated.push(request.url()); });
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error' && /hydrat|did not match|Minified React error #(418|423|425)/i.test(msg.text())) errors.push(msg.text()); });
  const fullArt = () => [...new Set(images.filter((url) => FULL_ART.test(url)))];

  await page.goto('/operators/Amiya');
  // The app has hydrated once the image-arrival watch is on (pages/_app.tsx), and the
  // pause is then a real press, before autoplay's first turn at 8s.
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-image-arrivals'));
  const play = page.getByRole('button', { name: 'Pause outfit autoplay' });
  await play.click();
  await expect(page.getByRole('button', { name: 'Start outfit autoplay' })).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  await arrived(page);

  const first = await shown(page);
  expect(first, 'the first outfit is shown at a carousel size').toMatch(FULL_ART);
  expect(fullArt(), 'at load, the artwork of the outfit on screen and no other').toEqual([first]);
  const thumbnails = await page.locator('[aria-label="Operator outfits"] img').evaluateAll((imgs) => [...new Set(imgs.map((img) => decodeURIComponent((img as HTMLImageElement).currentSrc)).filter(Boolean))]);
  expect(thumbnails.length, 'the thumbnails on screen have loaded').toBeGreaterThan(1);
  // A thumbnail is its outfit's 320px rendition, or the artwork already fetched for the
  // outfit on screen: Chrome picks a cached candidate of the same picture when one fits
  // (the phone project in CI chose the hero's w1280 for its own thumbnail), which fetches
  // nothing more. Every other size is caught by the request list below.
  expect(thumbnails.filter((src) => !THUMB.test(src) && src !== first), 'every thumbnail is its outfit\'s 320px rendition, or the artwork already on screen').toEqual([]);
  expect(images.filter((url) => SKIN_ART.test(url) && !FULL_ART.test(url) && !THUMB.test(url)), 'no other size of any outfit').toEqual([]);
  // The renditions came in a <picture>, and its <source>s once drew boxes of their own: flex
  // items, so the tile's gap put every stamp 4px down. The stamp is the tile's first box.
  const stamps = await page.locator('[aria-label="Operator outfits"] button[aria-pressed]').evaluateAll((buttons) => buttons.map((button) => {
    const img = button.querySelector('img');
    if (!img) return `${button.getAttribute('aria-label')}: no stamp`;
    const cs = getComputedStyle(button);
    return Math.round(img.getBoundingClientRect().top - button.getBoundingClientRect().top - parseFloat(cs.borderTopWidth) - parseFloat(cs.paddingTop));
  }));
  expect([...new Set(stamps)], 'every thumbnail\'s stamp starts at its tile\'s top padding').toEqual([0]);
  const before = await settledFrame(page);

  // Model older Firefox's shrink-wrapped absolute buttons even on Chromium.
  // Zero specificity lets the page's explicit sizing win over this default.
  await page.addStyleTag({ content: ':where(.op-carousel-main-btn) { width: fit-content; height: fit-content; }' });

  // The reader moves to the next outfit: its artwork is fetched then, and only it.
  const next = page.getByRole('button', { name: 'Show next outfit' });
  await next.hover();
  await next.click();
  await expect.poll(() => shown(page), { timeout: 20_000 }).not.toBe(first);
  await arrived(page);
  const second = await shown(page);
  expect(fullArt(), 'switching fetches the new outfit\'s artwork, and nothing else').toEqual([first, second]);
  expect(await page.locator('[aria-label="Operator outfits"] button[aria-pressed="true"]').first().getAttribute('aria-label'), 'the picture shown is the outfit picked')
    .toBe(await page.locator('.op-carousel-img-enter img').getAttribute('alt'));
  // The switch keeps the frame: the artwork's box, the picker and the page's height.
  expect(await settledFrame(page), 'switching outfits moves no box and does not shorten the page').toEqual(before);

  // Back to the first: in the browser already, so nothing more is fetched.
  await page.getByRole('button', { name: 'Show previous outfit' }).click();
  await expect.poll(() => shown(page)).toBe(first);
  expect(await settledFrame(page)).toEqual(before);
  expect(fullArt(), 'going back fetches nothing').toEqual([first, second]);
  expect(animated, 'nothing of the animated art loads with the page or an outfit switch').toEqual([]);
  expect(errors, 'no hydration error').toEqual([]);
});
