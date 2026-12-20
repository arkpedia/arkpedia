import { expect, test } from '@playwright/test';
import { closeFilters, openFilters } from './census-routes';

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
    await expect(page.getByText('Choose operators to compare')).toBeVisible();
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
    await expect(cell('HP', 0)).toHaveText('3,906');
    await expect(cell('HP', 0)).toHaveAttribute('data-comparison', 'neutral');
    await expect(cell('HP', 1)).toHaveAttribute('data-comparison', 'worse');
    await expect(cell('HP', 1)).toContainText('Worse than baseline.');
    await expect(cell('HP', 1)).toContainText('2,560');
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
    await expect(cell('HP', 1)).toContainText('-1,346');
    await expect(cell('ATK', 1)).toContainText('+358');
    await expect(cell('Attack interval', 1)).toContainText('+0.1 s slower');
    await expect(cell('DP cost', 1)).toContainText('+8');
    await expect(cell('DP cost', 4)).toContainText('-9');
    await expect(cell('Redeploy time', 4)).toContainText('+130 s');
    await expect(cell('Block count', 1)).toContainText('-1');
    await differences.uncheck();
    await expect(cell('ATK', 1)).not.toContainText('+358');
    await expect(cell('ATK', 1)).not.toHaveAttribute('data-comparison');
    await expect(cell('HP', 1)).toHaveText('2,560');
    await expect(cell('HP', 1)).toHaveAccessibleName('2,560');
    await expect(table.getByRole('columnheader')).toHaveCount(6);
    await expect(page).toHaveURL(url => url.searchParams.get('baseline') === 'Młynar'
      && url.searchParams.get('compare') === 'SilverAsh|Degenbrecher|Surtr|Lancet-2');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    if (isMobile) {
      const row = page.getByRole('region', { name: 'Operator stats' });
      const next = page.getByRole('button', { name: 'Scroll on through Operator stats' });
      const back = page.getByRole('button', { name: 'Scroll back through Operator stats' });
      await expect(next).toBeDisabled();
      await expect(table.getByRole('columnheader', { name: 'Lancet-2' })).toBeInViewport({ ratio: 0.95 });
      expect(await next.locator('svg').evaluate(svg => svg.getBoundingClientRect().width)).toBeGreaterThanOrEqual(18);
      await back.click();
      await expect.poll(() => row.evaluate(el => Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft))).toBeGreaterThan(0);
      await expect(table.getByRole('rowheader', { name: 'HP', exact: true })).toBeInViewport();
      await next.press('Enter');
      await expect(next).toBeDisabled();
      await expect(next).toBeFocused();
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
    // Without a baseline, the rest are ranked against each other.
    await expect(page.getByRole('button', { name: 'Each other' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('checkbox', { name: 'Mark best and worst' })).toBeChecked();
    await expect(table.getByRole('columnheader')).toHaveCount(3);
  });
}

test('the empty comparison offers six operators, and a keyboard pick moves on to the peers', async ({ page }) => {
  await page.goto('/tools/operator-comparison');
  const starters = page.getByRole('group', { name: 'Comparison operators', exact: true }).getByRole('button');
  await expect(starters).toHaveCount(6);
  await starters.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(starters.nth(1)).toBeFocused();
  const name = (await starters.nth(1).innerText()).trim();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('columnheader').filter({ hasText: name })).toBeVisible();
  await expect(starters).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Add comparison operator' })).toBeFocused();
  await expect(page).toHaveURL(url => !url.searchParams.has('baseline') && url.searchParams.get('compare') === name);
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

test('stat values stay aligned and focused peers clear the pinned baseline', async ({ page, isMobile }) => {
  await page.goto(path + '?baseline=M%C5%82ynar&compare=12F|Aciddrop|Akafuyu|Alanna');
  const table = page.getByRole('table');
  const hp = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'HP', exact: true }) });
  const baseline = hp.getByText('3,906', { exact: true });
  const peer = hp.getByText('1,461', { exact: true });
  await expect(peer).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const box = await peer.boundingBox();
  expect((await baseline.boundingBox())!.y).toBeCloseTo(box!.y);
  const toggle = page.getByRole('checkbox', { name: 'Show differences from baseline' });
  await toggle.uncheck();
  expect(await peer.boundingBox()).toEqual(box);
  if (!isMobile) return;

  const row = page.getByRole('region', { name: 'Operator stats' });
  const step = (await hp.getByRole('cell').nth(1).boundingBox())!.width;
  await page.getByRole('button', { name: 'Scroll on through Operator stats' }).click();
  await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBeCloseTo(step, 0);
  await page.getByRole('button', { name: 'Scroll back through Operator stats' }).click();
  await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBe(0);

  const clear = page.getByRole('button', { name: 'Clear baseline' });
  await clear.focus();
  for (const key of ['Tab', 'Shift+Tab']) {
    // Each column has one remove button and one link. A focused control can
    // be in the viewport yet obscured by either sticky column.
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press(key);
      await expect.poll(() => table.locator(':focus').evaluate(el => {
        const box = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      })).toBe(true);
    }
  }
  await expect(clear).toBeFocused();
  const rail = page.getByRole('region', { name: 'Base Stats' }).getByRole('slider');
  await rail.press('Home');
  await rail.press('ArrowRight');
  await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
});

test('base stat caveats open on demand and Reset clears the selection', async ({ page }) => {
  await page.goto(path + '?baseline=M%C5%82ynar&compare=12F');
  const info = page.getByRole('button', { name: 'About base stats' });
  const caveat = page.getByText(/Młynar’s trait sets Block to 0/);
  await expect(caveat).toBeHidden();
  await info.press('Enter');
  await expect(caveat).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(info).toBeFocused();
  await expect(caveat).toBeHidden();
  await page.getByRole('checkbox', { name: 'Show differences from baseline' }).uncheck();
  await page.getByRole('main').getByRole('button', { name: 'Reset', exact: true }).press('Enter');
  await expect(page.getByRole('combobox', { name: 'Add comparison operator' })).toBeFocused();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByText('Choose operators to compare')).toBeVisible();
  await expect(page).toHaveURL(url => !url.searchParams.has('baseline') && !url.searchParams.has('compare'));
});

test('without a baseline, the best of each stat is marked green and the worst red', async ({ page }) => {
  await page.goto(path + '?compare=M%C5%82ynar|SilverAsh|Degenbrecher|Surtr|Lancet-2');
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveCount(6);
  await expect(table.locator('[data-baseline]')).toHaveCount(0);
  const ranks = (label: string) => table.getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell')
    .evaluateAll(cells => cells.map(cell => cell.getAttribute('data-comparison')));
  const mode = page.getByRole('group', { name: 'Compare with' });
  await expect(mode.getByRole('button', { name: 'Each other' })).toHaveAttribute('aria-pressed', 'true');
  // Higher is better, ties share the mark, and lower is better for the interval, DP and redeploy.
  await expect.poll(() => ranks('HP')).toEqual(['best', null, null, null, 'worst']);
  await expect.poll(() => ranks('RES')).toEqual(['best', null, 'worst', 'best', 'worst']);
  await expect.poll(() => ranks('Attack interval')).toEqual(['best', null, null, null, 'worst']);
  await expect.poll(() => ranks('DP cost')).toEqual([null, null, 'worst', null, 'best']);
  await expect.poll(() => ranks('Redeploy time')).toEqual(['best', 'best', 'best', 'best', 'worst']);
  // Block has no better value.
  await expect.poll(() => ranks('Block count')).toEqual([null, null, null, null, null]);
  const hp = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'HP', exact: true }) }).getByRole('cell');
  await expect(hp.nth(0)).toContainText('Best of the compared operators.');
  await expect(hp.nth(4)).toContainText('Worst of the compared operators.');
  const best = await hp.nth(0).locator('span').first().evaluate(el => getComputedStyle(el).color);
  const plain = await hp.nth(1).locator('span').first().evaluate(el => getComputedStyle(el).color);
  expect(best).not.toBe(plain);

  await page.getByRole('checkbox', { name: 'Mark best and worst' }).uncheck();
  await expect.poll(() => ranks('HP')).toEqual([null, null, null, null, null]);
  await expect(hp.nth(0)).toHaveText('3,906');
  await page.getByRole('checkbox', { name: 'Mark best and worst' }).check();

  // Switching keeps every column: the first becomes the baseline, and back.
  await mode.getByRole('button', { name: 'Baseline' }).click();
  await expect(table.getByRole('columnheader', { name: 'Młynar, baseline' })).toBeVisible();
  await expect(page).toHaveURL(url => url.searchParams.get('baseline') === 'Młynar'
    && url.searchParams.get('compare') === 'SilverAsh|Degenbrecher|Surtr|Lancet-2');
  await expect(hp.nth(1)).toHaveAttribute('data-comparison', 'worse');
  await expect(page.getByRole('checkbox', { name: 'Show differences from baseline' })).toBeChecked();
  await mode.getByRole('button', { name: 'Each other' }).click();
  await expect(table.getByRole('columnheader', { name: 'Młynar', exact: true })).toBeVisible();
  await expect(page).toHaveURL(url => !url.searchParams.has('baseline')
    && url.searchParams.get('compare') === 'Młynar|SilverAsh|Degenbrecher|Surtr|Lancet-2');
  await expect.poll(() => ranks('HP')).toEqual(['best', null, null, null, 'worst']);
});

test('rarity, class and subclass filters narrow both operator pickers', async ({ page }) => {
  await page.goto(path + '?compare=SilverAsh');
  const add = page.getByRole('combobox', { name: 'Add comparison operator' });
  await openFilters(page);
  await page.getByRole('group', { name: 'Rarity' }).getByRole('button', { name: '6-star', exact: true }).click();
  await page.getByRole('group', { name: 'Class' }).getByRole('button', { name: 'Guard', exact: true }).click();
  await closeFilters(page);
  await add.fill('Bla');
  await expect(page.getByRole('option', { name: 'Blaze', exact: true })).toBeVisible();
  await add.fill('Lappl');
  await expect(page.getByRole('option', { name: 'Lappland', exact: true })).toHaveCount(0);
  await add.fill('Eyja');
  await expect(page.getByRole('option', { name: 'Eyjafjalla', exact: true })).toHaveCount(0);
  const baseline = page.getByRole('combobox', { name: 'Baseline operator' });
  await baseline.fill('Eyja');
  await expect(page.getByRole('option', { name: 'Eyjafjalla', exact: true })).toHaveCount(0);
  await baseline.fill('');
  await add.fill('Bla');
  await page.getByRole('option', { name: 'Blaze', exact: true }).click();
  await expect(page.getByRole('table').getByRole('columnheader', { name: 'Blaze', exact: true })).toBeVisible();
});
