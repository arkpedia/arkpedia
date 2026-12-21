import { expect, test, type Page } from '@playwright/test';

/** Filters start collapsed: open them, and leave them open if a test already did. */
async function openFilters(page: Page) {
  const details = page.locator('details').filter({ has: page.locator('summary', { hasText: /^Filters/ }) });
  await expect(details).toBeVisible();
  if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) await details.locator('summary').click();
  await expect(details).toHaveAttribute('open', '');
}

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
  await expect(page).toHaveURL('/tools/trends?x=skill-dps&y=skill-hps&class=Guard');
  const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
  await expect(chart).toBeVisible();
  await openFilters(page);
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

test('enlarges the Aciddrop portrait with zoom and restores its fitted size', async ({ page, context, isMobile }) => {
  // Portrait delivery is independent of the chart. Measure a decoded image even when the asset CDN is unavailable.
  await page.route('**/Aciddrop%20-%20Base.webp', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="gray"/></svg>',
  }));
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?operator=Aciddrop', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
  const plot = chart.locator('[data-dragging]');
  const selected = plot.getByRole('button', { name: 'Aciddrop', exact: true });
  const image = selected.locator('img');
  const portraitWidth = () => image.evaluate((img: HTMLImageElement) =>
    img.naturalWidth && !img.hidden ? img.getBoundingClientRect().width : 0);
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(portraitWidth).toBe(16);
  await expect(plot.locator('[data-portrait="false"]').first()).toBeVisible();

  const portraitCenter = async () => {
    await image.scrollIntoViewIfNeeded();
    const box = (await image.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  if (isMobile) {
    await chart.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(portraitWidth).toBeGreaterThanOrEqual(20);

    await plot.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const session = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
      session.send('Input.dispatchTouchEvent', {
        type, touchPoints: points.map((point, id) => ({ ...point, id })),
      });
    // Pan Aciddrop above the selected operator sheet before pinching around the portrait.
    const box = (await plot.boundingBox())!;
    const panX = box.x + box.width / 2;
    await touch('touchStart', [{ x: panX, y: box.y + box.height * 0.4 }]);
    await touch('touchMove', [{ x: panX, y: box.y + box.height * 0.1 }]);
    await touch('touchEnd', []);

    const center = await portraitCenter();
    const fingers = (offset: number) => [-offset, offset].map(delta => ({ x: center.x + delta, y: center.y }));
    const start = fingers(10);
    const end = fingers(45);
    expect(await plot.evaluate((element, points) =>
      points.every(({ x, y }) => element.contains(document.elementFromPoint(x, y))), [...start, ...end])).toBe(true);
    await touch('touchStart', start);
    await touch('touchMove', end);
    await touch('touchEnd', []);
    await session.detach();
    await expect.poll(portraitWidth).toBeGreaterThanOrEqual(46);
  } else {
    const center = await portraitCenter();
    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -120);
    await expect.poll(portraitWidth).toBeGreaterThanOrEqual(19);
    await page.mouse.wheel(0, -620);
    await expect.poll(portraitWidth).toBeGreaterThanOrEqual(48);
  }

  const size = await portraitWidth();
  const plotSize = (await plot.boundingBox())!;
  // A rendered box can carry sub-pixel noise (49.0000076 for 49).
  expect(size).toBeLessThanOrEqual(Math.min(64, Math.floor(Math.min(plotSize.width, plotSize.height) / 5)) + 0.01);
  await chart.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(portraitWidth).toBe(16);
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
});

test('keeps the dot visible until the operator portrait can cover it', async ({ page }) => {
  const ready = Promise.withResolvers<void>();
  await page.route('**/Hoederer%20-%20Base.webp', async route => {
    await ready.promise;
    await route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><circle cx="90" cy="90" r="50" fill="gray"/></svg>' });
  });
  await page.goto('/tools/trends', { waitUntil: 'domcontentloaded' });
  const plot = page.locator('[data-trends-plot]');
  const marker = plot.getByRole('button', { name: 'Hoederer', exact: true });
  const portrait = marker.locator('img');
  await expect(portrait).toBeVisible();
  await plot.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect(marker.locator('span').first()).toBeVisible();
  await expect(portrait).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  ready.resolve();
  await expect(portrait).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // An opacity animation temporarily brings an otherwise obscured image to the front.
  await expect(portrait).not.toHaveAttribute('data-arrived', '');
  await expect.poll(() => portrait.evaluate(img => {
    const rect = img.getBoundingClientRect();
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === img;
  })).toBe(true);
  await marker.hover();
  await expect(portrait).toHaveCSS('outline-width', '2px');
});

test('keeps every pinned portrait outlined through selection, filtering and unpinning', async ({ page, isMobile }) => {
  await page.route(/\/(?:Delphine|Ebenholz)%20-%20Base\.webp$/, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="gray"/></svg>',
  }));
  await page.route('**/Aciddrop%20-%20Base.webp', route => route.fulfill({ status: 404 }));
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?y=atk&pins=delphn%3A0%2Cebnhlz%3A0&operator=Ebenholz', { waitUntil: 'domcontentloaded' });

  const chart = page.getByRole('group', { name: 'Attack by Release date scatter plot' });
  const plot = chart.locator('[data-dragging]');
  const marker = (name: string) => plot.getByRole('button', { name, exact: true });
  const delphine = marker('Delphine');
  const ebenholz = marker('Ebenholz');
  const assertPinnedPortrait = async (operator: typeof delphine) => {
    await expect(operator).toHaveAccessibleDescription('Pinned operator');
    const portrait = operator.locator('img:not([hidden])');
    await expect(portrait).toBeVisible();
    await expect(portrait).toHaveCSS('outline-width', '2px');
    await expect(portrait).toHaveCSS('outline-style', 'solid');
  };
  await expect(ebenholz).toHaveAttribute('aria-pressed', 'true');
  await assertPinnedPortrait(delphine);
  await assertPinnedPortrait(ebenholz);

  await page.getByRole('button', { name: 'Deselect operator' }).click();
  await expect(ebenholz).toHaveAttribute('aria-pressed', 'false');
  await assertPinnedPortrait(delphine);
  await assertPinnedPortrait(ebenholz);
  await chart.press('Home');
  await expect(plot.locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(ebenholz).toHaveAttribute('aria-pressed', 'false');
  await expect(delphine).toHaveAttribute('aria-pressed', 'false');
  await assertPinnedPortrait(delphine);
  await assertPinnedPortrait(ebenholz);

  await page.getByRole('button', { name: 'Pin operators (2)', exact: true }).click();
  await page.getByRole('combobox', { name: 'Pin an operator' }).fill('Aciddrop');
  await page.getByRole('option', { name: 'Aciddrop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pin operators (3)', exact: true })).toBeVisible();
  const aciddrop = marker('Aciddrop');
  await expect(aciddrop).toHaveAccessibleDescription('Pinned operator');
  await expect(aciddrop.locator('img[hidden]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Deselect operator' }).click();
  await expect(aciddrop).toHaveAttribute('aria-pressed', 'false');
  await expect(aciddrop.locator('span').first()).toHaveCSS('outline-width', '2px');

  const onlyPinned = page.getByRole('checkbox', { name: 'Only pinned operators' });
  await onlyPinned.check();
  await expect(plot.getByRole('button')).toHaveCount(3);
  await expect(page).toHaveURL(url => url.searchParams.get('pins')?.startsWith('delphn:0,ebnhlz:0,') === true
    && url.searchParams.get('onlyPinned') === '1');
  await onlyPinned.uncheck();
  await page.getByRole('button', { name: 'Unpin Delphine' }).click();
  await expect(delphine).not.toHaveAttribute('data-pinned', 'true');
  await expect(delphine.locator('span').first()).toHaveCSS('outline-style', 'none');
  await page.setViewportSize({ width: isMobile ? 360 : 1000, height: 850 });
  await assertPinnedPortrait(ebenholz);
  await expect(aciddrop.locator('span').first()).toHaveCSS('outline-width', '2px');
});

test('chooses any operator at the same release date and rarity from one plotted point', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?y=rarity', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'Rarity by Release date scatter plot' });
  const group = chart.getByRole('button', { name: '10 overlapping operators', exact: true })
    .and(chart.locator('[title*="16 Jan 2020"]'));
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const chooser = chart.getByRole('region', { name: '10 operators at this point' });
  const choose = (name: string) => chooser.getByRole('button', { name, exact: true });
  await expect(group.getByText('10', { exact: true })).toBeVisible();
  await group.getByText('10', { exact: true }).click();
  await choose('SilverAsh').click();
  await expect(detail.getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
  await expect(group).toHaveCount(1);
  await expect(group.locator('img')).toHaveAttribute('src', /SilverAsh/);
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(chart.getByRole('button', { name: 'Angelina', exact: true })).toHaveCount(0);

  const count = group.getByText('10', { exact: true });
  await expect(count).toBeVisible();
  await count.click();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await expect(chooser.getByRole('heading')).toBeFocused();
  for (const name of ['Angelina', 'Exusiai', 'Eyjafjalla', 'Hoshiguma', 'Ifrit', 'Nightingale', 'Saria', 'Shining', 'Siege', 'SilverAsh']) {
    await expect(choose(name)).toBeVisible();
  }
  await expect(choose('SilverAsh')).toHaveAttribute('aria-pressed', 'true');
  await choose('Angelina').click();
  await expect(chooser).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Angelina', exact: true })).toBeVisible();
  await expect(group.locator('img')).toHaveAttribute('src', /Angelina/);

  await chart.press('Enter');
  await expect(chooser.getByRole('heading')).toBeFocused();
  await chooser.getByRole('heading').press('Escape');
  await expect(chooser).toHaveCount(0);
  await expect(chart).toBeFocused();
  await expect(detail.getByRole('button', { name: 'Angelina', exact: true })).toBeVisible();

  await group.press('Enter');
  await choose('SilverAsh').click();
  await detail.getByRole('button', { name: 'Pin operator', exact: true }).click();
  await expect(group).toHaveAttribute('data-pinned', 'true');
  await expect(group).toHaveAccessibleDescription('Contains pinned operators');
  await group.click();
  await expect(choose('SilverAsh')).toHaveAccessibleDescription('Pinned operator');
  await choose('Angelina').click();
  await expect(group.locator('img')).toHaveAttribute('src', /Angelina/);
  await detail.getByRole('button', { name: 'Deselect operator' }).click();
  await expect(group.locator('img')).toHaveAttribute('src', /SilverAsh/);

  const onlyPinned = page.getByRole('checkbox', { name: 'Only pinned operators' });
  await onlyPinned.check();
  await expect(group).toHaveCount(0);
  await chart.getByRole('button', { name: 'SilverAsh', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
  await onlyPinned.uncheck();
  await expect(group).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});

test('offers nearby choices for a crowded touch without changing the plot', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch selection');
  await page.goto('/tools/trends?view=enemies', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Introduction date scatter plot' });
  const plot = chart.locator('[data-trends-plot]');
  await expect(chart.getByText('Tap a point to inspect')).toBeVisible();
  await plot.scrollIntoViewIfNeeded();
  // Use two different values whose dots fall within one touch. The exact
  // pair varies with the available enemies, device pixels and chart size.
  const pair = await plot.evaluate(element => {
    const dots = Array.from(element.querySelectorAll('button[data-portrait="false"]:not([data-group])'), button => {
      const rect = button.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, name: button.getAttribute('aria-label')!, button };
    });
    for (const a of dots) {
      if (document.elementFromPoint(Math.round(a.x), Math.round(a.y))?.closest('button') !== a.button) continue;
      const b = dots.find(b => b.name !== a.name && Math.hypot(a.x - b.x, a.y - b.y) < 5);
      if (b) return { x: a.x, y: a.y, first: a.name, second: b.name };
    }
  });
  expect(pair).toBeTruthy();
  await page.touchscreen.tap(pair!.x, pair!.y);
  const chooser = chart.getByRole('region', { name: 'Nearby enemies' });
  await expect(chooser.getByRole('heading')).toBeFocused();
  await expect(chooser.getByText(pair!.first, { exact: true }).first()).toBeVisible();
  await chooser.getByText(pair!.second, { exact: true }).first().tap();
  await expect(chooser).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Selected enemy' })).toContainText(pair!.second);
});

test('opens the selected Greyy in the shared operator preview without disturbing the plot', async ({ page, isMobile }) => {
  const name = 'Greyy the Lightningbearer';
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?operator=Greyy%20the%20Lightningbearer', { waitUntil: 'domcontentloaded' });

  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const trigger = detail.getByRole('button', { name, exact: true });
  const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
  const modal = page.getByRole('dialog', { name, exact: true });
  const close = modal.getByRole('button', { name: 'Close operator preview' });
  const markStyles = () => chart.locator('[data-dragging] button').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('style')));
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await detail.getByRole('button', { name: 'Pin operator', exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get('operator') === name && !!url.searchParams.get('pins'));
  const pinnedUrl = page.url();
  const fitted = await markStyles();
  await chart.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(markStyles).not.toEqual(fitted);
  const zoomed = await markStyles();

  await trigger.press('Enter');
  await expect(modal).toBeVisible();
  await expect(close).toBeFocused();
  await expect(modal.getByRole('link', { name: /View operator page/ })).toHaveAttribute('href', '/operators/Greyy%20the%20Lightningbearer');
  const secondSkill = modal.getByRole('tab', { name: /^S2:/ });
  await secondSkill.click();
  await expect(secondSkill).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(pinnedUrl);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await close.click();
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(modal).toBeVisible();
  await modal.click({ position: { x: 4, y: 4 } });
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(pinnedUrl);
  await expect.poll(markStyles).toEqual(zoomed);
});

for (const theme of ['dark', 'light']) {
  test(`pans and zooms Trends (${theme})`, async ({ page, context, isMobile }, info) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.goto('/tools/trends', { waitUntil: 'domcontentloaded' });
    const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
    const plot = chart.locator('[data-dragging]');
    await expect(plot.locator('[data-portrait="false"]').first()).toBeVisible();
    // HP replots once the build profiles load, so the starting layout is read after that.
    await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).not.toContainText('Loading');
    if (theme === 'light') await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const marks = () => plot.locator('button').evaluateAll(elements => elements.map(mark => [
      Number.parseFloat(mark.style.getPropertyValue('--x')).toFixed(3), Number.parseFloat(mark.style.getPropertyValue('--y')).toFixed(3),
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
    await expect(page.getByRole('complementary', { name: 'Selected operator' })).toHaveCount(0);

    await chart.getByRole('button', { name: 'Reset view' }).click();
    await expect.poll(marks).toEqual(original);
    await chart.press('+');
    await expect.poll(marks).not.toEqual(original);
    await chart.press('Shift+ArrowLeft');
    await chart.press('0');
    await chart.press('ArrowRight');
    await expect(page.getByRole('complementary', { name: 'Selected operator' }).locator('button[aria-haspopup="dialog"]')).toBeVisible();
    await chart.press('Escape');
    await expect(page.getByRole('complementary', { name: 'Selected operator' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
    if (process.env.ARKPEDIA_QA_CAPTURE) await chart.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/trends-${info.project.name}-${theme}.png` });
  });
}

test('fills the screen without resetting the Trends chart, pins, selection or point chooser', async ({ page, isMobile }) => {
  if (isMobile) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(() => {
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true, value: () => Promise.reject(new Error('Full screen denied')),
      });
    });
  }
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?y=rarity&operator=SilverAsh', { waitUntil: 'domcontentloaded' });

  const chart = page.getByRole('group', { name: 'Rarity by Release date scatter plot' });
  const plot = chart.locator('[data-dragging]');
  const frame = page.locator('[data-fullscreen-mode]');
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const selected = detail.getByRole('button', { name: 'SilverAsh', exact: true });
  const enter = chart.getByRole('button', { name: 'Full screen', exact: true });
  const exit = chart.getByRole('button', { name: 'Exit full screen', exact: true });
  const launch = chart.getByRole('button', { name: '10 overlapping operators', exact: true })
    .and(plot.locator('[title*="16 Jan 2020"]'));
  const chooser = chart.getByRole('region', { name: '10 operators at this point' });
  const markPosition = () => launch.evaluate(node => ['--x', '--y'].map(key => node.style.getPropertyValue(key)));

  await detail.getByRole('button', { name: 'Pin operator', exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get('operator') === 'SilverAsh' && !!url.searchParams.get('pins'));

  const fitted = await markPosition();
  await chart.press('Shift+ArrowLeft');
  await chart.press('Shift+ArrowUp');
  await chart.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(markPosition).not.toEqual(fitted);
  const pannedAndZoomed = await markPosition();
  const embeddedPlot = (await plot.boundingBox())!;

  await chart.press('Enter');
  await expect(chooser).toBeVisible();
  await enter.press('Enter');
  await expect(frame).toHaveAttribute('data-fullscreen-mode', isMobile ? 'window' : 'native');
  await expect(exit).toBeFocused();
  await expect.poll(() => frame.evaluate(target => {
    const rect = target.getBoundingClientRect();
    return Math.abs(rect.left) < 1 && Math.abs(rect.top) < 1 &&
      Math.abs(rect.width - window.innerWidth) < 1 && Math.abs(rect.height - window.innerHeight) < 1;
  })).toBe(true);
  if (isMobile) {
    await expect(frame).toHaveAttribute('aria-modal', 'true');
    const yAxis = page.getByRole('combobox', { name: 'Y axis' });
    await expect.poll(() => yAxis.evaluate(axis => !!axis.closest('[inert]'))).toBe(true);
    await yAxis.evaluate(axis => axis.focus());
    await expect(exit).toBeFocused();
  } else {
    expect(await frame.evaluate(target => document.fullscreenElement === target)).toBe(true);
  }
  await expect(chooser.getByRole('button', { name: 'Angelina' })).toBeVisible();
  await expect.poll(markPosition).toEqual(pannedAndZoomed);
  await expect(launch).toHaveAttribute('data-pinned', 'true');
  await chooser.getByRole('heading').press('Escape');
  await expect(chooser).toHaveCount(0);
  await expect(exit).toBeVisible();
  await expect.poll(async () => (await plot.boundingBox())!.height).toBeGreaterThan(embeddedPlot.height);
  await expect(selected).toBeVisible();

  await detail.getByText('Edit operator build', { exact: true }).click();
  const modulePicker = detail.getByRole('combobox', { name: 'Operator module' });
  await modulePicker.click();
  const moduleMenu = frame.getByRole('listbox', { name: 'Operator module' });
  await expect(moduleMenu).toBeVisible();
  await moduleMenu.getByRole('option', { name: 'No module' }).click();
  await expect(modulePicker).toHaveText('No module');
  await expect(page).toHaveURL(url => url.searchParams.get('operator') === 'SilverAsh' &&
    !!url.searchParams.get('pins') && url.searchParams.get('modules') === 'svrash:none');
  const editedUrl = page.url();

  await selected.click();
  const preview = page.getByRole('dialog', { name: 'SilverAsh', exact: true });
  await expect(preview.getByRole('link', { name: /View operator page/ })).toHaveAttribute('href', '/operators/SilverAsh');
  await preview.getByRole('button', { name: 'Close operator preview' }).click();
  await expect(preview).toHaveCount(0);
  await expect(selected).toBeFocused();

  if (isMobile) await chart.press('Escape');
  else await page.evaluate(() => document.exitFullscreen());
  await expect(frame).toHaveCount(0);
  await expect(enter).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'Y axis' })).toBeVisible();
  await expect(page).toHaveURL(editedUrl);
  await expect(launch).toHaveAttribute('data-selected', 'true');
  await expect(launch).toHaveAttribute('data-pinned', 'true');
  await expect.poll(markPosition).toEqual(pannedAndZoomed);
});

test('keeps the full plot geometry while opening and closing selected operator details', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/trends?y=atk', { waitUntil: 'domcontentloaded' });

  const chart = page.getByRole('group', { name: 'Attack by Release date scatter plot' });
  const plot = chart.locator('[data-dragging]');
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const close = detail.getByRole('button', { name: 'Deselect operator' });
  const chartLayout = () => plot.evaluate(element => ({
    width: element.clientWidth,
    height: element.clientHeight,
    coordinates: Array.from(element.querySelectorAll<HTMLButtonElement>('button'), mark =>
      [mark.style.getPropertyValue('--x'), mark.style.getPropertyValue('--y')]),
  }));
  await expect(detail).toHaveCount(0);
  await expect(plot.locator('button').first()).toBeVisible();
  // Stat axes replot once the build profiles load, so the fitted layout is read after that.
  await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).not.toContainText('Loading');
  const fitted = await chartLayout();

  const search = page.getByRole('combobox', { name: 'Find operator' });
  await search.fill('Ebenholz');
  const suggestion = page.getByRole('option', { name: 'Ebenholz', exact: true });
  if (isMobile) {
    await suggestion.tap();
    await expect(chart).toBeFocused();
  } else await suggestion.click();
  const preview = detail.getByRole('button', { name: 'Ebenholz', exact: true });
  await expect(preview).toBeInViewport();
  await expect(detail).toContainText('Attack');
  await expect(detail).toContainText('Release date');
  await expect(detail.getByText('Edit operator build', { exact: true })).toBeVisible();
  if (isMobile) {
    await expect(detail.getByRole('button', { name: 'Pin operator' })).toBeInViewport({ ratio: 1 });
    await expect(detail.getByRole('button', { name: 'Exclude' })).toBeInViewport({ ratio: 1 });
    const toggle = detail.getByText('Skill details', { exact: true });
    // Tap the visible summary without Playwright first scrolling it to the centre.
    const tapVisibleSummary = async () => {
      await expect(toggle).toBeInViewport({ ratio: 1 });
      const box = (await toggle.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    await tapVisibleSummary();
    const auto = detail.getByRole('button', { name: 'Auto', exact: true });
    await expect(auto).toBeInViewport({ ratio: 1 });
    await tapVisibleSummary();
    await expect(auto).toBeHidden();
  }
  await expect.poll(chartLayout).toEqual(fitted);

  if (isMobile) {
    const card = (await detail.boundingBox())!;
    const area = (await plot.boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(area.y + area.height);
    await expect(plot).toBeInViewport({ ratio: 1 });
    const music = (await page.getByRole('button', { name: 'Expand player' }).boundingBox())!;
    // Capped at 240px (Trends.module.css): a taller card, such as one with the skill picker, scrolls inside.
    expect(card.height).toBeLessThanOrEqual(240.5);
    expect(card.y + card.height).toBeLessThan(music.y);
  } else {
    await expect(detail).toHaveCSS('position', 'absolute');
    const marker = (await plot.getByRole('button', { name: 'Ebenholz', exact: true }).boundingBox())!;
    const card = (await detail.boundingBox())!;
    expect(card.x + card.width < marker.x || card.x > marker.x + marker.width).toBe(true);
  }

  await close.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(chart).toBeFocused();
  await expect(page).toHaveURL(url => !url.searchParams.has('operator'));
  await expect.poll(chartLayout).toEqual(fitted);

  await page.getByText('Plotted operators', { exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find plotted operator' }).fill('Delphine');
  await page.getByRole('table').getByRole('button', { name: 'Delphine', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Delphine', exact: true })).toBeInViewport();
  const changed = await chartLayout();
  expect(changed.coordinates).toEqual(fitted.coordinates);
  await close.click();
  await expect(detail).toHaveCount(0);
  await expect.poll(chartLayout).toEqual(fitted);
});

test('forwards the former Operator Trends address with its settings', async ({ page }) => {
  await page.goto('/tools/operator-trends?y=atk&class=Guard&operator=SilverAsh&pins=svrash%3A0', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL('/tools/trends?y=atk&class=Guard&operator=SilverAsh&pins=svrash%3A0');
  await expect(page.getByRole('heading', { name: 'Trends', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Operators' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('group', { name: 'Attack by Release date scatter plot' })).toBeVisible();
  await openFilters(page);
  await expect(page.getByRole('combobox', { name: 'Class', exact: true })).toHaveText('Guard');
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(detail.getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pin operators (1)' })).toBeVisible();
});

test('plots a stat with each operator’s best skill and names the skill', async ({ page }) => {
  await page.goto('/tools/trends?y=atk&operator=SilverAsh', { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(detail).toContainText('E2 Lv 90');
  await expect(detail.locator('dd').last()).toHaveText('763');
  await openFilters(page);
  const skills = page.getByRole('combobox', { name: 'Skill bonuses' });
  await expect(skills).toHaveText('No skill');
  await skills.click();
  await page.getByRole('option', { name: 'Highest Attack skill', exact: true }).click();
  await expect(page).toHaveURL(/[?&]skills=best(?:&|$)/);
  await expect(page.getByRole('group', { name: 'Attack with skills by Release date scatter plot' })).toBeVisible();
  // 763 ATK at E2 Lv 90 with full trust; Truesilver Slash M3 adds 200%.
  await expect(detail.locator('dd').last()).toHaveText('2,289 from 763');
  await expect(detail).toContainText('With S3 Truesilver Slash · M3 active');

  await page.getByText('Plotted operators', { exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find plotted operator' }).fill('Saria');
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: 'Skill', exact: true })).toBeVisible();
  await table.getByRole('button', { name: 'Saria', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Saria', exact: true })).toBeVisible();
  await expect(detail).toContainText('No skill raises this stat');
  await expect(detail.locator('dd').last()).toHaveText('535');

  // The mode belongs to stats a skill can raise. Another axis hides it and plots plain values.
  const yAxis = page.getByRole('combobox', { name: 'Y axis' });
  await yAxis.click();
  await page.getByRole('listbox', { name: 'Y axis' }).getByRole('option', { name: 'DP cost', exact: true }).click();
  await expect(page.getByRole('group', { name: 'DP cost by Release date scatter plot' })).toBeVisible();
  await expect(skills).toHaveCount(0);
  await expect(detail).not.toContainText('No skill raises');

  // A shared address restores the mode and its value.
  await page.goto('/tools/trends?y=hp&skills=best&operator=Surtr', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('group', { name: 'HP with skills by Release date scatter plot' })).toBeVisible();
  await expect(detail.locator('dd').last()).toHaveText('7,916 from 2,916');
  await expect(detail).toContainText('With S3 Twilight · M3 active');
});

test('filters operators by the damage they deal and shows the empty state', async ({ page }) => {
  await page.goto('/tools/trends', { waitUntil: 'domcontentloaded' });
  const status = page.getByRole('status').filter({ hasText: 'operators plotted' });
  await expect(status).toContainText(/^\d{3} of \d{3} operators plotted/);
  await openFilters(page);
  const damage = page.getByRole('combobox', { name: 'Damage type' });
  await damage.click();
  await page.getByRole('option', { name: 'True', exact: true }).click();
  await expect(page).toHaveURL(/[?&]damage=True(?:&|$)/);
  await expect(status).toHaveText(/^(\d{1,2}) of \1 operators plotted$/);
  await page.getByText('Plotted operators', { exact: true }).click();
  const table = page.getByRole('table');
  await expect(table.getByRole('button', { name: 'Kal\'tsit', exact: true })).toBeVisible();
  await expect(table.getByRole('button', { name: 'Nearl the Radiant Knight', exact: true })).toBeVisible();
  await expect(table.getByRole('button', { name: 'SilverAsh', exact: true })).toHaveCount(0);

  await damage.click();
  await page.getByRole('option', { name: 'Arts', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Surtr', exact: true })).toBeVisible();
  await expect(table.getByRole('button', { name: 'SilverAsh', exact: true })).toHaveCount(0);

  // No Vanguard deals True damage.
  await page.goto('/tools/trends?class=Vanguard&damage=True', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('No operators have values for both axes with these settings.')).toBeVisible();
  await expect(status).toHaveText('0 of 0 operators plotted');
});

for (const theme of ['dark', 'light'] as const) {
  test(`plots, filters, selects and pins enemies in the Enemies view (${theme})`, async ({ page, isMobile }, info) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/tools/trends?y=atk&operator=SilverAsh', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('group', { name: 'Attack by Release date scatter plot' })).toBeVisible();
    await page.getByRole('tab', { name: 'Enemies' }).click();
    await expect(page).toHaveURL(/[?&]view=enemies(?:&|$)/);
    const chart = page.getByRole('group', { name: 'HP by Introduction date scatter plot' });
    await expect(chart).toBeVisible();
    const status = page.getByRole('status').filter({ hasText: 'enemies plotted' });
    await expect(status).toHaveText(/^\d{4} of \d{4} enemies plotted$/);
    // Operator-only controls leave the page with their view.
    for (const name of ['Class', 'Branch', 'Rarity', 'Damage type', 'Default modules', 'Skill bonuses']) {
      await expect(page.getByRole('combobox', { name, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /^Pin operators/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Import account' })).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Selected operator' })).toHaveCount(0);

    await openFilters(page);
    const rank = page.getByRole('combobox', { name: 'Rank', exact: true });
    await rank.click();
    await page.getByRole('option', { name: 'Boss', exact: true }).click();
    await expect(status).toHaveText(/^\d{2,3} of \d{2,3} enemies plotted$/);
    const yAxis = page.getByRole('combobox', { name: 'Y axis' });
    await yAxis.click();
    await page.getByRole('listbox', { name: 'Y axis' }).getByRole('option', { name: 'Defense', exact: true }).click();
    const bosses = page.getByRole('group', { name: 'Defense by Introduction date scatter plot' });
    await expect(bosses).toBeVisible();

    const finder = page.getByRole('combobox', { name: 'Find enemy', exact: true });
    await finder.fill('Patriot');
    await page.getByRole('option', { name: /Patriot/ }).first().click();
    const detail = page.getByRole('complementary', { name: 'Selected enemy' });
    await expect(detail.getByRole('button', { name: /Patriot/ })).toBeVisible();
    await expect(detail).toContainText('Boss');
    await expect(detail).toContainText('Introduced in');
    await expect(detail.locator('dt').last()).toHaveText('Defense');
    await expect(detail.getByRole('link', { name: 'Open in Enemy handbook' })).toHaveAttribute('href', /^\/enemies\?e=/);
    await expect(page).toHaveURL(/[?&]enemy=[^&]+/);
    await expect(bosses.locator('[data-trends-marker]:is([aria-pressed="true"], [data-selected="true"])')).toHaveCount(1);

    await detail.getByRole('button', { name: 'Pin enemy' }).click();
    await expect(detail.getByRole('button', { name: 'Pin enemy' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pinned enemies (1)' })).toBeVisible();
    await expect(bosses.locator('[data-pinned="true"]')).toHaveCount(1);
    await page.getByRole('checkbox', { name: 'Only pinned enemies' }).check();
    await expect(status).toHaveText('1 of 1 pinned enemies plotted');
    await expect(page).toHaveURL(/[?&]epins=[^&]+/);
    if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/trends-enemy-card-${info.project.name}-${theme}.png` });

    // The handbook record opens over the chart and closing it keeps the selection.
    await detail.getByRole('button', { name: /Patriot/ }).click();
    const record = page.getByRole('dialog');
    await expect(record).toContainText('Patriot');
    await page.keyboard.press('Escape');
    await expect(record).toHaveCount(0);
    await expect(detail).toBeVisible();

    await page.getByRole('checkbox', { name: 'Only pinned enemies' }).uncheck();
    await bosses.getByRole('button', { name: 'Full screen', exact: true }).click();
    await expect(bosses.getByRole('button', { name: 'Exit full screen', exact: true })).toBeFocused();
    await expect(detail).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bosses.getByRole('button', { name: 'Full screen', exact: true })).toBeFocused();
    await expect(detail).toBeVisible();

    await page.getByText('Plotted enemies', { exact: true }).click();
    await page.getByRole('searchbox', { name: 'Find plotted enemy' }).fill('Patriot');
    // Opening the table is a press outside the chart, which clears the selection like any other.
    await expect(detail).toHaveCount(0);
    const row = page.getByRole('table').getByRole('button', { name: 'Patriot', exact: true }).first();
    await row.click();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByRole('button', { name: /Patriot/ })).toBeVisible();

    // A shared address restores the view, and the Operators tab still holds its own settings.
    await page.waitForTimeout(400);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('tab', { name: 'Enemies' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('group', { name: 'Defense by Introduction date scatter plot' })).toBeVisible();
    await openFilters(page);
    await expect(rank).toHaveText('Boss');
    await expect(detail.getByRole('button', { name: /Patriot/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pinned enemies (1)' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    await page.getByRole('tab', { name: 'Operators' }).click();
    await expect(page.getByRole('group', { name: 'Attack by Release date scatter plot' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Selected operator' }).getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]view=/);
    void isMobile;
  });
}

test('shows the enemy empty state and recovers when the enemy index fails once', async ({ page }) => {
  let requests = 0;
  await page.route('**/enemies-index.json*', route => ++requests === 1 ? route.fulfill({ status: 503, body: '' }) : route.fallback());
  await page.goto('/tools/trends?view=enemies&rank=Boss&movement=Flying&attack=Healing', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Enemies could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry enemies' }).click();
  await expect(page.getByText('Enemies could not be loaded.')).toHaveCount(0);
  await expect(page.getByText('No enemies have values for both axes with these filters.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'enemies plotted' })).toHaveText('0 of 0 enemies plotted');
  await openFilters(page);
  await expect(page.getByRole('combobox', { name: 'Attack type' })).toHaveText('Healing');
  const movement = page.getByRole('combobox', { name: 'Movement' });
  await movement.click();
  await page.getByRole('option', { name: 'Any movement', exact: true }).click();
  await page.getByRole('combobox', { name: 'Rank', exact: true }).click();
  await page.getByRole('option', { name: 'All ranks', exact: true }).click();
  await expect(page.getByRole('group', { name: 'HP by Introduction date scatter plot' })).toBeVisible();
});

test('names what a stacked or later-activation skill value assumes', async ({ page }) => {
  // Thorns E2 Lv 90 has 741 ATK. Destreza M3 gives ATK +60%, doubled from its second activation.
  await page.goto('/tools/trends?y=atk&skills=best&operator=Thorns', { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(detail.locator('dd').last()).toHaveText('1,630.2 from 741');
  await expect(detail).toContainText('With S3 Destreza · M3 active, with its bonus doubled');
  // Zima is a Vanguard, so her own "All Vanguard Operators" bonus counts for her.
  await page.goto('/tools/trends?y=def&skills=best&operator=Zima', { waitUntil: 'domcontentloaded' });
  await expect(detail).toContainText('With S2');
  // Nian's S3 gives DEF to nearby allies only, so her own DEF comes from S2.
  await page.goto('/tools/trends?y=def&skills=best&operator=Nian', { waitUntil: 'domcontentloaded' });
  await expect(detail.locator('dd').last()).toHaveText('1,830.8 from 796');
  await expect(detail).toContainText('With S2 Copper Seal · M3 active');
  await page.goto('/tools/trends?y=atk&skills=best&operator=Pepe', { waitUntil: 'domcontentloaded' });
  await expect(detail).toContainText('at max stacks');
});

test('plots enemy stats on a log scale by default and switches each axis to linear', async ({ page }) => {
  await page.goto('/tools/trends?view=enemies', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Introduction date scatter plot' });
  await expect(chart).toBeVisible();
  // The date axis stays a timeline and offers no log scale. The stat axis is logarithmic, with its
  // Log toggle beside the axis's title.
  await expect(chart).toHaveAttribute('data-x-scale', 'linear');
  await expect(chart).toHaveAttribute('data-y-scale', 'log');
  await expect(page.getByRole('checkbox', { name: 'Log scale for Introduction date' })).toHaveCount(0);
  const yLog = chart.getByRole('checkbox', { name: 'Log scale for HP' });
  await expect(yLog).toBeChecked();
  const ticks = () => chart.locator('[class*="yTick"] span').allTextContents();
  await expect.poll(async () => (await ticks()).join(' ')).toMatch(/(^| )0( |$).*1K.*100K/);
  // On the log scale most enemies sit well above the axis; on a linear one a 100M outlier flattens them.
  const spread = async () => chart.locator('[data-dragging] button').evaluateAll(marks => {
    const tops = marks.map(mark => mark.getBoundingClientRect().top);
    return Math.max(...tops) - tops.sort((a, b) => a - b)[Math.floor(tops.length / 2)];
  });
  const logSpread = await spread();
  expect(logSpread).toBeGreaterThan(60);

  await chart.focus();
  await chart.press('+');
  await chart.press('Shift+ArrowUp');
  await chart.press('0');
  await yLog.uncheck();
  await expect(page).toHaveURL(/[?&]eys=linear(?:&|$)/);
  await expect(chart).toHaveAttribute('data-y-scale', 'linear');
  await expect.poll(async () => (await ticks()).join(' ')).toMatch(/25M.*50M/);
  await expect.poll(spread).toBeLessThan(logSpread / 3);

  // Both axes numeric: zero DEF and RES keep a place at the start of each log axis.
  await page.goto('/tools/trends?view=enemies&ex=def&ey=res', { waitUntil: 'domcontentloaded' });
  const stats = page.getByRole('group', { name: 'Resistance by Defense scatter plot' });
  await expect(stats).toHaveAttribute('data-x-scale', 'log');
  await expect(stats).toHaveAttribute('data-y-scale', 'log');
  // The group of enemies with no DEF and no RES, in the plot's corner.
  const zero = stats.locator('[data-group="true"][title$=" · 0 · 0"]');
  await expect(zero).toBeVisible();
  await zero.click();
  await expect(page.getByRole('heading', { name: /enemies at this point/ })).toBeVisible();
  // Each axis keeps its own scale.
  await stats.getByRole('checkbox', { name: 'Log scale for Defense' }).uncheck();
  await expect(stats).toHaveAttribute('data-x-scale', 'linear');
  await expect(stats).toHaveAttribute('data-y-scale', 'log');
  await expect(page).toHaveURL(/[?&]exs=linear(?:&|$)/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('checkbox', { name: 'Log scale for Defense' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Log scale for Resistance' })).toBeChecked();

  // The single Stat scale of earlier links still opens both axes linear.
  await page.goto('/tools/trends?view=enemies&ex=def&ey=res&escale=linear', { waitUntil: 'domcontentloaded' });
  await expect(stats).toHaveAttribute('data-x-scale', 'linear');
  await expect(stats).toHaveAttribute('data-y-scale', 'linear');
});

test('starts operator stats on a log scale, with a linear choice kept in the address', async ({ page }) => {
  await page.goto('/tools/trends?x=def&y=hp', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Defense scatter plot' });
  await expect(chart).toHaveAttribute('data-x-scale', 'log');
  await expect(chart).toHaveAttribute('data-y-scale', 'log');
  await chart.getByRole('checkbox', { name: 'Log scale for HP' }).uncheck();
  await expect(page).toHaveURL(/[?&]ys=linear(?:&|$)/);
  await expect(chart).toHaveAttribute('data-y-scale', 'linear');
  // Rarity is a step axis: no log scale. Block count starts linear and can switch to log.
  await page.goto('/tools/trends?x=rarity&y=block', { waitUntil: 'domcontentloaded' });
  const block = page.getByRole('group', { name: 'Block count by Rarity scatter plot' });
  await expect(block).toHaveAttribute('data-y-scale', 'linear');
  await expect(block.getByRole('checkbox', { name: 'Log scale for Rarity' })).toHaveCount(0);
  await expect(block.getByRole('checkbox', { name: 'Log scale for Block count' })).not.toBeChecked();
});

test('narrows operators by faction, how they are obtained, release years and a value range, and clears them', async ({ page }) => {
  await page.goto('/tools/trends?y=atk', { waitUntil: 'domcontentloaded' });
  const status = page.getByRole('status').filter({ hasText: /operators plotted/ });
  await expect(status).toContainText(/^(\d+) of \1 operators plotted/);
  const total = Number((await status.textContent())!.match(/of (\d+)/)![1]);
  await openFilters(page);
  const pick = async (name: string, option: string | RegExp) => {
    await page.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('listbox', { name }).getByRole('option', { name: option }).first().click();
  };
  await pick('Obtained by', 'Limited headhunting');
  await expect(page).toHaveURL(/[?&]obtain=limited(?:&|$)/);
  const active = page.getByRole('group', { name: 'Filters in force' });
  await expect(active).toContainText('Limited headhunting');
  const limited = Number((await status.textContent())!.match(/of (\d+)/)![1]);
  expect(limited).toBeLessThan(total);
  expect(limited).toBeGreaterThan(0);
  await pick('Released from', '2022');
  await expect(active).toContainText('From 2022');
  await page.getByRole('spinbutton', { name: 'Minimum Attack' }).fill('700');
  await expect(page).toHaveURL(/[?&]ymin=700(?:&|$)/);
  await expect(active).toContainText('Attack from 700');
  const values = await page.getByRole('group', { name: 'Attack by Release date scatter plot' }).locator('button[data-trends-marker]')
    .evaluateAll(marks => marks.map(mark => Number(mark.getAttribute('title')!.split(' · ').at(-1)!.replace(/,/g, ''))));
  expect(values.length).toBeGreaterThan(0);
  expect(values.every(value => value >= 700)).toBe(true);
  await active.getByRole('button', { name: 'Clear all' }).click();
  await expect(active).toHaveCount(0);
  await expect(status).toContainText(`${total} of ${total} operators plotted`);
  await expect(page).not.toHaveURL(/obtain=|from=|ymin=/);
});

test('colours operators by class, hides a class from the legend and draws a trend line per class', async ({ page }) => {
  await page.goto('/tools/trends?color=class&trend=group', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Release date scatter plot' });
  const legend = page.getByRole('group', { name: 'Class legend' });
  const lines = chart.locator('[data-trends-line]');
  await expect(legend.getByRole('button', { name: /^Caster/ })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => new Set(await lines.evaluateAll(all => all.map(line => line.getAttribute('data-trends-line')))).size).toBe(8);
  const casterColor = await legend.locator('[data-trends-legend="Caster"] span').first().evaluate(swatch => getComputedStyle(swatch).backgroundColor);
  await legend.getByRole('button', { name: /^Guard/ }).click();
  await expect(legend.getByRole('button', { name: /^Guard/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/[?&]off=Guard(?:&|$)/);
  await expect(chart.locator('[data-trends-line="Guard"]')).toHaveCount(0);
  // Hiding a class never repaints the others.
  await expect(legend.locator('[data-trends-legend="Caster"] span').first()).toHaveCSS('background-color', casterColor);
  await legend.getByRole('button', { name: 'Show all' }).click();
  await expect(chart.locator('[data-trends-line="Guard"]').first()).toBeAttached();
});

test('groups operators by rarity with a box for each group and keeps dots only clean', async ({ page }) => {
  await page.goto('/tools/trends?plot=groups&group=rarity&y=atk', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'Attack by Rarity scatter plot' });
  await expect(chart).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Group by' })).toHaveText('Rarity');
  await expect(chart.locator('[data-trends-box]')).toHaveCount(6);
  await expect(chart.locator('[class*="xTick"] span')).toHaveText(['1★', '2★', '3★', '4★', '5★', '6★']);
  // Group boxes take the trend line's place.
  await expect(page.getByRole('combobox', { name: 'Trend line' })).toBeDisabled();
  await expect(page.locator('#trends-chart-help')).toContainText(/6★: \d+ points, median/);
  await chart.getByRole('checkbox', { name: 'Dots only' }).check();
  await expect(page).toHaveURL(/[?&]dots=1(?:&|$)/);
  await expect(chart.locator('[data-trends-marker][data-portrait="true"]')).toHaveCount(0);
  await chart.getByRole('group', { name: 'Plot' }).getByRole('button', { name: 'Scatter' }).click();
  await expect(page.getByRole('group', { name: 'Attack by Release date scatter plot' })).toBeVisible();
});

/** A pick from the finder hands a phone's focus to the chart a frame later (EnemyTrends,
 *  selectFromList); typing the next name before that frame lost its suggestions. */
const afterPick = (page: Page) => page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));

test('offers attack interval and move speed only when the enemy index carries them', async ({ page }) => {
  // The published index has neither field yet: the axes are absent and a link naming one falls back.
  await page.goto('/tools/trends?view=enemies&ey=attack_interval', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('group', { name: 'HP by Introduction date scatter plot' })).toBeVisible();
  const yAxis = page.getByRole('combobox', { name: 'Y axis' });
  await yAxis.click();
  const menu = page.getByRole('listbox', { name: 'Y axis' });
  await expect(menu.getByRole('option', { name: 'Weight', exact: true })).toBeVisible();
  await expect(menu.getByRole('option', { name: 'Attack interval', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('option', { name: 'Move speed', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // An index from a data release that carries the fields.
  await page.route('**/enemies-index.json*', route => route.fulfill({ path: 'tests/fixtures/enemies-index-interval-speed.json', contentType: 'application/json' }));
  await page.goto('/tools/trends?view=enemies&ex=move_speed&ey=attack_interval', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'Attack interval by Move speed scatter plot' });
  await expect(chart).toBeVisible();
  // Ursus Civilian has no attack interval, so one enemy of the fixture stays off this plot.
  await expect(page.getByRole('status').filter({ hasText: 'enemies plotted' })).toHaveText(/^(\d+) of (?!\1 )\d+ enemies plotted$/);
  const finder = page.getByRole('combobox', { name: 'Find enemy', exact: true });
  await finder.fill('Patriot');
  await page.getByRole('option', { name: /Patriot/ }).first().click();
  await afterPick(page);
  const detail = page.getByRole('complementary', { name: 'Selected enemy' });
  await expect(detail.locator('dd').first()).toHaveText('0.4');
  await expect(detail.locator('dd').last()).toHaveText('4 s');
  await finder.fill('Big Bob');
  await page.getByRole('option', { name: /Big Bob/ }).first().click();
  await afterPick(page);
  await expect(detail.locator('dd').first()).toHaveText('0.5');
  await expect(detail.locator('dd').last()).toHaveText('6 s');
  await yAxis.click();
  await expect(menu.getByRole('option', { name: 'Attack interval', exact: true })).toBeVisible();
  await menu.getByRole('option', { name: 'HP', exact: true }).click();
  await finder.fill('Ursus Civilian');
  await page.getByRole('option', { name: /Ursus Civilian/ }).first().click();
  await expect(detail.locator('dd').first()).toHaveText('0.65');
});

const communityRoster = { contributors: 142, roster: [
  { operator: 'SilverAsh', owned: 120, builds: 120, e2: 100, m9: 20, m3: [3, 9, 62], unraised: 2, maxed: 30 },
  { operator: 'Hoshiguma', owned: 100, builds: 100, e2: 80, m9: 5, m3: [2, 41, 30], unraised: 1, maxed: 20 },
] };

test('offers default and highest skills, and lets the reader choose one operator’s skill', async ({ page }) => {
  let fail = false;
  await page.route('**/api/community/rankings?*', route => fail ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.fulfill({ json: communityRoster }));
  await page.goto('/tools/trends?y=def&operator=SilverAsh', { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const value = detail.locator('dd').last();
  await expect(value).toHaveText('447');
  // The skill setting names the axis it maximises, not a "best" skill.
  await openFilters(page);
  const skills = page.getByRole('combobox', { name: 'Skill bonuses' });
  await skills.click();
  const menu = page.getByRole('listbox', { name: 'Skill bonuses' });
  await expect(menu.getByRole('option')).toHaveText(['No skill', 'Default skills', 'Highest Defense skill']);
  await menu.getByRole('option', { name: 'Default skills', exact: true }).click();
  await expect(page).toHaveURL(/[?&]skills=default(?:&|$)/);
  await expect(page.getByRole('group', { name: 'Defense with skills by Release date scatter plot' })).toBeVisible();
  // 62 of 100 E2 builds hold Truesilver Slash at M3, and it lowers DEF by 70%.
  await expect(value).toHaveText('134.1 from 447');
  await expect(detail).toContainText('With S3 Truesilver Slash · M3 active (default skill)');
  await expect(detail).toContainText('Default · Most mastered: M3 on 62% of E2 builds');
  const picker = detail.getByRole('group', { name: 'Skill', exact: true });
  await expect(picker).toBeHidden();
  await detail.getByText('Skill details', { exact: true }).click();
  await expect(picker.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(detail.getByRole('listitem').filter({ hasText: 'Truesilver Slash' })).toContainText('Default');

  // Choosing a skill wins over the setting, marks the point and goes into the address.
  await picker.getByRole('button', { name: 'S2 Rules of Survival', exact: true }).click();
  await expect(value).toHaveText('894 from 447');
  await expect(detail).toContainText('With S2 Rules of Survival · M3 active (your choice)');
  await expect(page).toHaveURL(/[?&]os=svrash%3A2(?:&|$)/);
  const chart = page.getByRole('group', { name: 'Defense with skills by Release date scatter plot' });
  await expect(chart.locator('[data-chosen="true"]')).toHaveCount(1);
  await picker.getByRole('button', { name: 'S2 Rules of Survival', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(picker.getByRole('button', { name: 'S3 Truesilver Slash', exact: true })).toBeFocused();

  // The choice holds under every setting and survives a reload.
  await skills.click();
  await menu.getByRole('option', { name: 'No skill', exact: true }).click();
  await expect(value).toHaveText('894 from 447');
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(value).toHaveText('894 from 447');
  await detail.getByText('Skill details', { exact: true }).click();
  await expect(picker.getByRole('button', { name: 'S2 Rules of Survival', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Reset build returns the operator to the chart's setting.
  await detail.getByText('Edit operator build', { exact: true }).click();
  await detail.getByRole('button', { name: 'Reset build' }).click();
  await expect(value).toHaveText('447');
  await expect(page).not.toHaveURL(/[?&]os=/);
  await expect(picker.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Highest picks the skill with the highest value on the named axis.
  await openFilters(page);
  await skills.click();
  await menu.getByRole('option', { name: 'Highest Defense skill', exact: true }).click();
  await expect(value).toHaveText('894 from 447');
  await expect(detail).toContainText('With S2 Rules of Survival · M3 active (highest value)');

  // Without community data the last skill stands in, and the page says so.
  fail = true;
  await page.goto('/tools/trends?y=def&skills=default&operator=Hoshiguma', { waitUntil: 'domcontentloaded' });
  await expect(detail).toContainText('Default · Last skill: not enough community data yet');
  await expect(detail).toContainText('With S3 Saw of Strength · M3 active (default skill)');
  await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).toContainText('Community skill data unavailable');
});

test('an imported account uses its in-game default skill', async ({ page }) => {
  await page.route('**/api/community/rankings?*', route => route.fulfill({ json: communityRoster }));
  // Synthetic account: SilverAsh with the second skill set as default in game.
  const account = { version: 1, server: 'en', importedAt: '2026-12-01T12:00:00Z', doctor: null,
    operators: ['SilverAsh', 'Hoshiguma'], skins: [], cleared: [], operatorBuilds: {
      SilverAsh: { elite: 2, level: 90, skillLevel: 7, masteries: { 0: 3, 1: 3, 2: 3 }, potential: 1, trust: 100, defaultSkill: 1 },
      Hoshiguma: { elite: 2, level: 90, skillLevel: 7, masteries: { 1: 3 }, potential: 1, trust: 100 },
    } };
  await page.addInitScript(raw => localStorage.setItem('arkpediaAccount', raw), JSON.stringify(account));
  await page.goto('/tools/trends?y=def&skills=default&operator=SilverAsh', { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(detail).toContainText('Default · Most mastered: M3 on 62% of E2 builds');
  await page.getByRole('button', { name: 'Imported account', exact: true }).click();
  await expect(detail).toContainText('Default · Your in-game default');
  await expect(detail).toContainText('With S2 Rules of Survival · M3 active (default skill)');
  await expect(detail.locator('dd').last()).toHaveText('894 from 447');
  // An import without the field keeps the community default: 41 of 80 builds hold Thorns at M3.
  const finder = page.getByRole('combobox', { name: 'Find operator', exact: true });
  await finder.fill('Hoshiguma');
  await page.getByRole('option', { name: 'Hoshiguma', exact: true }).click();
  await expect(detail).toContainText('Default · Most mastered: M3 on 51% of E2 builds');
  await expect(detail).toContainText('With S2 Thorns');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`moves points to their new place ${motion === 'reduce' ? 'at once under reduced motion' : 'with a short glide'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('/tools/trends?y=atk&class=Guard', { waitUntil: 'domcontentloaded' });
    const chart = page.getByRole('group', { name: 'Attack by Release date scatter plot' });
    await expect(chart).toBeVisible();
    // The chart's name follows its axes, so the plot is found on its own: there is one per page.
    const plot = page.locator('[data-trends-plot]');
    await expect(plot).not.toHaveAttribute('data-instant', '');
    const marker = plot.getByRole('button', { name: 'SilverAsh', exact: true });
    await expect(marker).toBeVisible();
    // The same element must still be the marker afterwards: it moved, it was not replaced.
    await marker.evaluate(element => { (element as HTMLElement & { kept?: boolean }).kept = true; });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    // Centres measured against the plot: narrower Y tick labels move the plot sideways, and a
    // marker's box changes with its label.
    const place = async (target: typeof marker) => {
      const [mark, area] = [(await target.boundingBox())!, (await plot.boundingBox())!];
      return { x: mark.x + mark.width / 2 - area.x, y: mark.y + mark.height / 2 - area.y };
    };
    const before = await place(marker);
    const yAxis = page.getByRole('combobox', { name: 'Y axis' });
    await yAxis.click();
    await page.getByRole('listbox', { name: 'Y axis' }).getByRole('option', { name: 'Defense', exact: true }).click();
    const moved = page.getByRole('group', { name: 'Defense by Release date scatter plot' }).locator('[data-trends-plot]').getByRole('button', { name: 'SilverAsh', exact: true });
    const running = await moved.evaluate(element => element.getAnimations().length);
    if (motion === 'reduce') {
      expect(running).toBe(0);
      expect(await page.evaluate(() => document.getAnimations().filter(animation => (animation.effect as KeyframeEffect | null)?.target?.closest?.('[data-trends-chart], [data-trends-card], [data-trends-view]')).length)).toBe(0);
    } else {
      expect(running).toBeGreaterThan(0);
      // Only translate, scale and opacity animate, so the page is never laid out again.
      const properties = await moved.evaluate(element => element.getAnimations().flatMap(animation =>
        'transitionProperty' in animation ? [(animation as CSSTransition).transitionProperty] : []));
      expect(properties).toEqual(['translate']);
    }
    await expect.poll(async () => moved.evaluate(element => element.getAnimations().length)).toBe(0);
    expect(await moved.evaluate(element => (element as HTMLElement & { kept?: boolean }).kept)).toBe(true);
    const after = await place(moved);
    expect(Math.abs(after.y - before.y)).toBeGreaterThan(4);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);

    // A filter change removes points; none is left behind once the fade is over.
    await openFilters(page);
    await page.getByRole('combobox', { name: 'Rarity' }).click();
    await page.getByRole('option', { name: '6★', exact: true }).click();
    if (motion === 'reduce') await expect(plot.locator('[data-leaving]')).toHaveCount(0);
    await expect.poll(() => plot.locator('[data-leaving]').count()).toBe(0);
    await expect(moved).toBeVisible();

    // Wheel zoom follows the hand: no glide while steering, in either mode.
    // Over the marker, so the zoom keeps it in view on a narrow plot.
    await moved.hover();
    await page.mouse.wheel(0, -240);
    await expect(plot).toHaveAttribute('data-instant', 'true');
    expect(await moved.evaluate(element => element.getAnimations().length)).toBe(0);
    await expect(plot).not.toHaveAttribute('data-instant', 'true');

    // The card leaves at once under reduced motion and after a short fade otherwise.
    await moved.click({ force: true });
    const detail = page.getByRole('complementary', { name: 'Selected operator' });
    await expect(detail).toBeVisible();
    // Record whether the card ever enters its leaving state on the way out.
    await detail.evaluate(card => {
      const seen = window as Window & { cardLeft?: boolean };
      seen.cardLeft = false;
      new MutationObserver(() => { if (card.hasAttribute('data-leaving')) seen.cardLeft = true; })
        .observe(card, { attributes: true, attributeFilter: ['data-leaving'] });
    });
    await detail.getByRole('button', { name: 'Deselect operator' }).click();
    await expect(detail).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { cardLeft?: boolean }).cardLeft)).toBe(motion !== 'reduce');
  });
}

test('excludes outlier enemies from the plot and puts them back', async ({ page }) => {
  await page.goto('/tools/trends?view=enemies&escale=linear&enemy=the_boons_of_art', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Introduction date scatter plot' });
  const detail = page.getByRole('complementary', { name: 'Selected enemy' });
  const status = page.getByRole('status').filter({ hasText: 'enemies plotted' });
  const ticks = () => chart.locator('[class*="yTick"] span').allTextContents();
  await expect(detail.getByRole('button', { name: 'The Boons of Art!', exact: true })).toBeVisible();
  // Two April Fools' enemies with 100M HP set the linear scale.
  await expect.poll(async () => (await ticks()).join(' ')).toContain('100M');

  await detail.getByRole('button', { name: 'Exclude', exact: true }).click();
  await expect(detail).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]ehide=the_boons_of_art(?:&|$)/);
  await expect(status).toContainText('· 1 excluded');
  const finder = page.getByRole('combobox', { name: 'Find enemy', exact: true });
  await finder.fill('Clutchness of Art');
  await page.getByRole('option', { name: /The Clutchness of Art!/ }).first().click();
  await detail.getByRole('button', { name: 'Exclude', exact: true }).click();
  await expect(status).toContainText('· 2 excluded');
  // Without them the axis fits the rest of the enemies.
  await expect.poll(async () => (await ticks()).join(' ')).not.toMatch(/100M|75M/);

  const excluded = page.getByRole('group', { name: 'Excluded enemies' });
  await expect(excluded.getByRole('listitem')).toHaveText(['The Boons of Art!', 'The Clutchness of Art!']);
  await excluded.getByRole('button', { name: 'Show The Clutchness of Art! again' }).click();
  await expect(excluded.getByRole('listitem')).toHaveCount(1);
  await expect(page).toHaveURL(/[?&]ehide=the_boons_of_art(?:&|$)/);
  // The address keeps the exclusion; a selected excluded enemy can be put back from its card.
  await page.goto('/tools/trends?view=enemies&escale=linear&ehide=the_boons_of_art&enemy=the_boons_of_art', { waitUntil: 'domcontentloaded' });
  await expect(detail).toContainText('Excluded from the plot.');
  await detail.getByRole('button', { name: 'Show again', exact: true }).click();
  await expect(excluded).toHaveCount(0);
  await expect(status).not.toContainText('excluded');
});

test('fills the window when the browser never answers a full screen request', async ({ page }) => {
  // Some embedded browsers accept requestFullscreen and never settle it.
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: () => new Promise(() => {}) });
  });
  await page.goto('/tools/trends?view=enemies', { waitUntil: 'domcontentloaded' });
  const chart = page.getByRole('group', { name: 'HP by Introduction date scatter plot' });
  await chart.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(page.locator('[data-fullscreen-mode="window"]')).toBeVisible();
  await chart.getByRole('button', { name: 'Exit full screen', exact: true }).click();
  await expect(page.locator('[data-fullscreen-mode]')).toHaveCount(0);
});

test('excludes an operator from the plot and puts it back', async ({ page }) => {
  await page.goto('/tools/trends?y=rarity&operator=SilverAsh', { waitUntil: 'domcontentloaded' });
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const status = page.getByRole('status').filter({ hasText: 'operators plotted' });
  await expect(detail.getByRole('button', { name: 'SilverAsh', exact: true })).toBeVisible();
  const before = Number((await status.textContent())!.match(/^(\d+)/)![1]);
  await detail.getByRole('button', { name: 'Exclude', exact: true }).click();
  await expect(page).toHaveURL(/[?&]hide=SilverAsh(?:&|$)/);
  await expect(status).toContainText(`${before - 1} of`);
  await expect(status).toContainText('· 1 excluded');
  const excluded = page.getByRole('group', { name: 'Excluded operators' });
  await excluded.getByRole('button', { name: 'Show SilverAsh again' }).click();
  await expect(excluded).toHaveCount(0);
  await expect(status).toContainText(`${before} of`);
});
