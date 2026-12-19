import { expect, test } from '@playwright/test';

const path = '/tools/operator-comparison';

test('unlisted operator tools open by direct link and stay out of public discovery', async ({ page }) => {
  await page.goto(path + '?baseline=M%C5%82ynar&compare=SilverAsh', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('columnheader', { name: 'Młynar, baseline' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'SilverAsh', exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

  await page.goto('/guides/operator-trends?y=atk', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL('/tools/trends?y=atk');
  await expect(page.getByRole('group', { name: 'Attack by Release date scatter plot' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  const sitemap = await page.request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).not.toMatch(/\/(?:tools|guides)\/(?:operator-(?:comparison|trends)|trends)<\/loc>/);

  await page.goto('/search', { waitUntil: 'domcontentloaded' });
  const search = page.getByRole('main').getByRole('searchbox', { name: 'Search Arkpedia' });
  const results = page.locator('.site-search-page-count');
  await search.fill('Operator Comparison');
  await expect(results).toContainText('“Operator Comparison”');
  await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0);
  await search.fill('Operator Trends');
  await expect(results).toContainText('“Operator Trends”');
  await expect(page.locator('a[href="/tools/trends"], a[href="/tools/operator-trends"]')).toHaveCount(0);
});

test('places both operator tools under Tools when listed', async ({ page, isMobile }) => {
  let listed: string[] = [];
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed, refreshAfterMs: 60_000 } }));
  async function openMenu(name: 'Guides' | 'Tools') {
    if (isMobile) await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('button', { name, exact: true }).click();
  }
  async function visitMenuOrigin() {
    const visibility = page.waitForResponse('**/api/page-visibility');
    await page.goto('/about', { waitUntil: 'domcontentloaded' });
    await visibility;
  }
  const comparison = page.getByRole('link', { name: 'Operator Comparison', exact: true });
  const trends = page.getByRole('link', { name: 'Trends', exact: true });

  await visitMenuOrigin();
  await openMenu('Tools');
  await expect(comparison).toHaveCount(0);
  await expect(trends).toHaveCount(0);

  listed = ['operator-comparison', 'operator-trends'];
  await visitMenuOrigin();
  await openMenu('Guides');
  await expect(page.getByRole('link', { name: 'Farming', exact: true })).toBeVisible();
  await expect(trends).toHaveCount(0);
  await expect(comparison).toHaveCount(0);

  await visitMenuOrigin();
  await openMenu('Tools');
  await expect(trends).toHaveAttribute('href', '/tools/trends');
  await expect(comparison).toHaveAttribute('href', path);
  await comparison.click();
  await expect(page.getByRole('heading', { name: 'Operator Comparison', level: 1 })).toBeVisible();
});

for (const theme of ['dark', 'light']) {
  test(`compares, replaces and removes operators (${theme})`, async ({ page, isMobile }, info) => {
    if (isMobile && theme === 'light') await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const table = page.getByRole('table');
    const baseline = page.getByRole('combobox', { name: 'Baseline operator' });
    const peer = page.getByRole('combobox', { name: 'Add comparison operator' });
    const choose = async (target: typeof baseline, text: string, name = text) => {
      await target.fill(text);
      await page.getByRole('option', { name, exact: true }).click();
    };
    await expect(page.getByText('Choose operators to compare their stats side by side.')).toBeVisible();
    if (theme === 'light') await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await choose(baseline, 'mlynr', 'Młynar');
    await expect(table.getByRole('columnheader', { name: 'Młynar, baseline' })).toBeVisible();
    await choose(peer, 'SilverAsh');
    await peer.fill('SilverAsh');
    await expect(page.getByRole('option', { name: 'SilverAsh', exact: true })).toHaveCount(0);
    await choose(peer, 'Degenbrecher');
    await choose(peer, 'Surtr');
    await choose(peer, 'Lancet-2');

    const cell = (label: string, index: number) => table.getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell').nth(index);
    const differences = page.getByRole('checkbox', { name: 'Show differences from baseline' });
    await expect(differences).toBeChecked();
    await differences.uncheck();
    await expect(cell('HP', 0)).toHaveText('3,906');
    await expect(cell('HP', 0)).toHaveAttribute('data-comparison', 'neutral');
    await expect(cell('HP', 1)).toHaveAttribute('data-comparison', 'worse');
    await expect(cell('HP', 1)).toContainText('Worse than baseline.');
    await expect(cell('HP', 1)).toContainText('2,560');
    await expect(cell('HP', 1)).not.toContainText('-1,346');
    await expect(cell('ATK', 1)).toHaveAttribute('data-comparison', 'better');
    await expect(cell('ATK', 1)).toContainText('Better than baseline.');
    await expect(cell('Attack interval', 1)).toHaveAttribute('data-comparison', 'worse');
    await expect(cell('Attack interval', 1)).toContainText('Worse than baseline.');
    await expect(cell('DP cost', 1)).toHaveAttribute('data-comparison', 'worse');
    await expect(cell('DP cost', 4)).toHaveAttribute('data-comparison', 'better');
    await expect(cell('Redeploy time', 1)).toHaveAttribute('data-comparison', 'neutral');
    await expect(cell('Redeploy time', 1)).toContainText('Equal to baseline.');
    await expect(cell('Redeploy time', 4)).toHaveAttribute('data-comparison', 'worse');
    await expect(cell('Block count', 1)).toHaveAttribute('data-comparison', 'neutral');
    const backgrounds = await Promise.all([cell('HP', 1), cell('ATK', 1), cell('Block count', 1)]
      .map(value => value.evaluate(el => getComputedStyle(el).backgroundColor)));
    expect(new Set(backgrounds).size).toBe(3);

    await differences.check();
    await expect(cell('HP', 1)).toContainText('-1,346');
    await expect(cell('ATK', 1)).toContainText('+358');
    await expect(cell('Attack interval', 1)).toContainText('+0.1 s slower');
    await expect(cell('DP cost', 1)).toContainText('+8');
    await expect(cell('DP cost', 4)).toContainText('-9');
    await expect(cell('Redeploy time', 4)).toContainText('+130 s');
    await expect(cell('Block count', 1)).toContainText('-1');
    await differences.uncheck();
    await expect(cell('ATK', 1)).not.toContainText('+358');
    await expect(cell('ATK', 1)).toHaveAttribute('data-comparison', 'better');
    await expect(table.getByRole('columnheader')).toHaveCount(6);
    await expect(page).toHaveURL(url => url.searchParams.get('baseline') === 'Młynar'
      && url.searchParams.get('compare') === 'SilverAsh|Degenbrecher|Surtr|Lancet-2');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    if (isMobile) {
      const row = page.getByRole('region', { name: 'Operator stats' });
      await page.getByRole('button', { name: 'Scroll on through Operator stats' }).click();
      await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      await expect(table.getByRole('rowheader', { name: 'HP', exact: true })).toBeInViewport();
      await page.getByRole('button', { name: 'Scroll back through Operator stats' }).click();
      await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBe(0);
    }
    if (process.env.ARKPEDIA_QA_CAPTURE) {
      await page.getByRole('region', { name: 'Base Stats' }).screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/operator-comparison-${info.project.name}-${theme}.png` });
    }

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(table.getByRole('columnheader', { name: 'Młynar, baseline' })).toBeVisible();
    await expect(table.getByRole('columnheader')).toHaveCount(6);
    await choose(baseline, 'SilverAsh');
    await expect(table.getByRole('columnheader', { name: 'SilverAsh, baseline' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'SilverAsh', exact: true })).toHaveCount(0);
    await expect(table.getByRole('columnheader')).toHaveCount(5);
    await page.getByRole('button', { name: 'Remove Surtr from comparison' }).click();
    await expect(table.getByRole('columnheader', { name: 'Surtr' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear baseline' }).press('Enter');
    await expect(baseline).toBeFocused();
    await expect(page.getByText('Choose a baseline to see stat differences.')).toBeVisible();
    await expect(table.getByRole('columnheader')).toHaveCount(3);
  });
}

test('the empty comparison offers six operators, and a keyboard pick moves on to the peers', async ({ page }) => {
  await page.goto('/tools/operator-comparison');
  const starters = page.getByRole('group', { name: 'Baseline operator', exact: true }).getByRole('button');
  await expect(starters).toHaveCount(6);
  await starters.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(starters.nth(1)).toBeFocused();
  const name = (await starters.nth(1).innerText()).trim();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('columnheader').filter({ hasText: name })).toBeVisible();
  await expect(starters).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Add comparison operator' })).toBeFocused();
  // The glyphs once asked for /essential-icons/, which has none of them.
  const masks = await page.locator('tbody th [role="img"]').evaluateAll(glyphs => glyphs.map(glyph => (glyph as HTMLElement).style.mask));
  expect(masks).toHaveLength(8);
  for (const mask of masks) expect(mask).toContain('/stat-icons/');
});

test('shorter intervals are faster and equal intervals stay neutral', async ({ page }) => {
  await page.goto(path + '?baseline=SilverAsh&compare=M%C5%82ynar|Lappland');
  const cells = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Attack interval' }) }).getByRole('cell');
  await expect(cells.nth(1)).toHaveAttribute('data-comparison', 'better');
  await expect(cells.nth(1)).toContainText('-0.1 s faster');
  await expect(cells.nth(2)).toHaveAttribute('data-comparison', 'neutral');
  await expect(cells.nth(2)).toContainText('Equal to baseline.');
});
