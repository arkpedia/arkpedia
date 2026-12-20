import { test, expect, type Page } from '@playwright/test';
import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreSkinArtwork } from '../../lib/skins/skinArtworkRows';

const EVENT = '[Story Collection] Bolívar Diagnosed';

function syntheticSkins(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    name: `Test Outfit ${i + 1}`,
    model: `Operator ${i + 1}`,
    series: 'Test Series',
    image: '',
    howToObtain: '18 OP',
  }));
}

async function stubLongSkinsEvent(page: Page) {
  await page.route(url => decodeURIComponent(url.pathname) === `/events/${EVENT}`, async route => {
    const html = await (await route.fetch()).text();
    const body = html.replace(/(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/, (_, open, json, close) => {
      const data = JSON.parse(json);
      data.props.pageProps = restoreSkinArtwork(unpackPageProps(data.props.pageProps));
      data.props.pageProps.skins = syntheticSkins(48);
      data.props.pageProps.outfitShops = [];
      data.props.pageProps.extras = {
        ...(data.props.pageProps.extras ?? { packs: [], furniture: [], notices: [], news: [], board: [] }),
        packs: [{
          title: 'Event Packs',
          source: 'https://example.invalid/packs',
          packs: Array.from({ length: 8 }, (_, i) => ({
            name: `Test Celebration Pack ${i + 1}`,
            start: '2026-09-16T15:00:00.000Z',
            end: null,
            contents: [{ name: 'Orundum', kind: 'currency', count: 600 }],
          })),
        }],
        news: [{
          title: 'Event Notice',
          source: 'https://example.invalid/news',
          published: '2026-09-16T15:00:00.000Z',
          lines: Array.from({ length: 12 }, (_, i) => `Detail line ${i + 1}: additional event announcement copy.`),
          art: [],
          postArt: null,
        }],
      };
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
}

test('clicking Packs jumps past a long Skins list without triggering lazy skin batches, and scrolling back up resumes loading', async ({ page }) => {
  await stubLongSkinsEvent(page);
  await page.goto(`/events/${encodeURIComponent(EVENT)}`);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });

  const skinItems = page.locator('.event-detail-skin-item');
  const packsTab = page.locator('#event-section-tab-packs');
  const packsPanel = page.locator('#event-section-panel-packs');

  await expect(packsTab).toBeVisible();
  await expect(skinItems).toHaveCount(12);

  await packsTab.click();

  // Wait for smooth scroll to settle on Packs and stay there without skin batches pushing it down.
  await expect.poll(async () => {
    const box = await packsPanel.boundingBox();
    return box ? Math.round(box.y) : 9999;
  }, { timeout: 5000 }).toBeLessThan(220);

  await page.waitForTimeout(600);

  await expect(packsTab).toHaveAttribute('aria-current', 'true');
  await expect(skinItems).toHaveCount(12);

  const landedBox = await packsPanel.boundingBox();
  expect(landedBox).not.toBeNull();
  expect(landedBox!.y).toBeGreaterThanOrEqual(40);
  expect(landedBox!.y).toBeLessThan(220);

  // Scrolling back up into Skins should flip activeSection back to skins and resume LoadOnScroll.
  await page.locator('#event-section-panel-skins').scrollIntoViewIfNeeded();
  await expect(page.locator('#event-section-tab-skins')).toHaveAttribute('aria-current', 'true');
  await page.locator('.load-on-scroll').scrollIntoViewIfNeeded();
  await expect.poll(async () => skinItems.count(), { timeout: 5000 }).toBeGreaterThan(12);
});

test('deep-linking #packs lands on Packs without triggering lazy skin batches', async ({ page }) => {
  await stubLongSkinsEvent(page);
  await page.goto(`/events/${encodeURIComponent(EVENT)}#packs`);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });

  const skinItems = page.locator('.event-detail-skin-item');
  const packsTab = page.locator('#event-section-tab-packs');
  const packsPanel = page.locator('#event-section-panel-packs');

  await expect(packsTab).toHaveAttribute('aria-current', 'true');
  await page.waitForTimeout(600);
  await expect(skinItems).toHaveCount(12);
  await expect(packsPanel).toBeInViewport();
});
