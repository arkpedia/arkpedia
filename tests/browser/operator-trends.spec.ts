import { expect, test } from '@playwright/test';

test('offers base and community axes and recovers from unavailable rankings', async ({ page }) => {
  let response = 0;
  await page.route('**/api/community/rankings?*', async route => {
    response++;
    if (response === 1) return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
    return route.fulfill({ json: { contributors: 20, roster: [
      { operator: 'Młynar', progress: { max: 75 } },
      { operator: 'SilverAsh', progress: { max: 25 } },
    ] } });
  });

  await page.goto('/guides/operator-trends?x=skill-dps&y=skill-hps&class=Guard', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL('/tools/operator-trends?x=skill-dps&y=skill-hps&class=Guard');
  const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
  await expect(chart).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Class', exact: true })).toHaveText('Guard');
  const yAxis = page.getByRole('combobox', { name: 'Y axis' });
  await yAxis.click();
  const menu = page.getByRole('listbox', { name: 'Y axis' });
  await expect(menu.getByRole('group')).toHaveCount(2);
  await expect(menu.getByRole('group', { name: 'Base Stats' }).getByRole('option', { name: 'HP' })).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Community Stats' }).getByRole('option', { name: 'Built %' })).toBeVisible();
  await yAxis.press('End');
  const maxLevel = menu.getByRole('option', { name: 'Max level %' });
  await expect(yAxis).toHaveAttribute('aria-activedescendant', (await maxLevel.getAttribute('id'))!);
  await yAxis.press('Enter');
  await expect(yAxis).toHaveText('Max level %');
  await expect(page.getByText('Community stats unavailable.')).toBeVisible();
  await expect(page.getByText('No operators have values for both axes')).toBeVisible();
  await page.getByRole('button', { name: 'Retry community stats' }).click();
  const community = page.getByRole('group', { name: 'Max level % by Release date scatter plot' });
  await expect(community.getByRole('button', { name: 'Młynar', exact: true })).toBeVisible();
  await expect(community.getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
  await expect(page.getByText('20 opted-in accounts')).toBeVisible();
});

for (const theme of ['dark', 'light']) {
  test(`pans and zooms Operator Trends (${theme})`, async ({ page, context, isMobile }, info) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.goto('/tools/operator-trends', { waitUntil: 'domcontentloaded' });
    const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
    const plot = chart.locator('[data-dragging]');
    await expect(plot.locator('[data-portrait="false"]').first()).toBeVisible();
    if (theme === 'light') await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const marks = () => plot.locator('button').evaluateAll(elements => elements.map(mark => [
      Number.parseFloat(mark.style.left).toFixed(3), Number.parseFloat(mark.style.bottom).toFixed(3),
    ]));
    const original = await marks();
    expect(original.length).toBeGreaterThan(100);

    if (isMobile) {
      const session = await context.newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', offsets: number[]) =>
        session.send('Input.dispatchTouchEvent', { type, touchPoints: offsets.map((offset, id) => ({ x: x + offset, y, id })) });
      await touch('touchStart', [-20, 20]);
      await touch('touchMove', [-55, 55]);
      await touch('touchEnd', []);
      await session.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -400);
    }
    await expect.poll(async () => (await marks()).length).toBeLessThan(original.length);
    const zoomed = await marks();

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y - 20, { steps: 4 });
    await page.mouse.up();
    await expect.poll(marks).not.toEqual(zoomed);
    await expect(page.getByText('Select a point for its values and build.')).toBeVisible();

    await chart.getByRole('button', { name: 'Reset view' }).click();
    await expect.poll(marks).toEqual(original);
    await chart.press('+');
    await expect.poll(marks).not.toEqual(original);
    await chart.press('Shift+ArrowLeft');
    await chart.press('0');
    await chart.press('ArrowRight');
    await expect(page.getByRole('complementary', { name: 'Selected operator' }).getByRole('link')).toBeVisible();
    await chart.press('Escape');
    await expect(page.getByText('Select a point for its values and build.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
    if (process.env.ARKPEDIA_QA_CAPTURE) await chart.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/operator-trends-${info.project.name}-${theme}.png` });
  });
}
