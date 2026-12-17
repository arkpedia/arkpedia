import { expect, test, type Page } from '@playwright/test';
import { readOnly } from './census-routes';

/*
 * A page laid out from part of its HTML has the layout it has with all of it.
 *
 * The browser paints a document while it streams in, so a rule that matches only once a
 * later element has arrived moves everything it touches during the load. It did on
 * /operators/<name>: `body:has([data-music-widget]) main` gave <main> 76px of room for the
 * floating music player, which is rendered after the page, so until the stream reached it
 * the viewport-bounded workspace was 84px taller (the information panel 789px, then 705),
 * and the artwork caption and outfit picker jumped up under the reader (picker y 851 ->
 * 767 at 1440x1000). With scripts off the finished page was steady; only a slow load
 * showed it, which is why tests/browser/motion.spec.ts caught it by timing, now and then.
 *
 * So the check cuts the document in two and compares: the same page served whole and
 * served up to its skills section, scripts off in both (hydration is not what is
 * measured, and would rebuild a truncated tree anyway). Every box above the cut stays put,
 * and on a desktop, where the workspace is bounded to the viewport, so do the workspace and
 * the panel. On a phone the page is a document and the panel holds the sections, so its
 * height is the content's: only the boxes above it are compared there.
 */
test.use({ javaScriptEnabled: false });

const ROUTES: { route: string; cut: string; boxes: Record<string, string>; bounded: Record<string, string> }[] = [
  {
    route: '/operators/Amiya',
    // The panel opens with the overview and the stats; everything after them (the other
    // sections, the music player, the scripts) is what a slow stream has not delivered yet.
    cut: 'id="operator-skills"',
    boxes: {
      artwork: '.op-carousel-main',
      'outfit picker': '[aria-label="Operator outfits"]',
    },
    bounded: {
      workspace: 'main',
      'information panel': '[class*="OperatorPage_details"]',
    },
  },
];

const measure = (page: Page, boxes: Record<string, string>) => page.evaluate((selectors) => Object.fromEntries(
  Object.entries(selectors).map(([name, selector]) => {
    const el = document.querySelector(selector);
    if (!el) return [name, 'missing'];
    const r = el.getBoundingClientRect();
    return [name, [r.left, r.top, r.width, r.height].map(Math.round).join(',')];
  }),
), boxes);

for (const { route, cut, boxes: above, bounded } of ROUTES) {
  test(`${route}: the first part of the streamed document is laid out as the whole one is`, async ({ page, isMobile }) => {
    const boxes = isMobile ? above : { ...above, ...bounded };
    await readOnly(page);
    await page.goto(route);
    await page.waitForLoadState('load');
    const whole = await measure(page, boxes);
    expect(Object.values(whole), 'every box is on the whole page').not.toContain('missing');

    await page.route((url) => url.pathname === route, async (served) => {
      const response = await served.fetch();
      const html = await response.text();
      const at = html.indexOf(cut);
      expect(at, `the document has ${cut} to cut at`).toBeGreaterThan(0);
      // The tag holding the marker is cut too: the rest is what has not arrived.
      await served.fulfill({ response, body: html.slice(0, html.lastIndexOf('<', at)) });
    });
    await page.goto(route);
    await page.waitForLoadState('load');
    const part = await measure(page, boxes);
    expect(part, 'the same boxes with part of the document as with all of it').toEqual(whole);
  });
}
