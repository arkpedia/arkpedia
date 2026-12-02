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

test('enlarges the Aciddrop portrait with zoom and restores its fitted size', async ({ page, context, isMobile }) => {
  // Portrait delivery is independent of the chart. Measure a decoded image even when the asset CDN is unavailable.
  await page.route('**/Aciddrop%20-%20Base.webp', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="gray"/></svg>',
  }));
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/operator-trends?operator=Aciddrop', { waitUntil: 'domcontentloaded' });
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
  expect(size).toBeLessThanOrEqual(Math.min(64, Math.floor(Math.min(plotSize.width, plotSize.height) / 5)));
  await chart.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(portraitWidth).toBe(16);
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
});

test('keeps every pinned portrait outlined through selection, filtering and unpinning', async ({ page, isMobile }) => {
  await page.route(/\/(?:Delphine|Ebenholz)%20-%20Base\.webp$/, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="gray"/></svg>',
  }));
  await page.route('**/Aciddrop%20-%20Base.webp', route => route.fulfill({ status: 404 }));
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/operator-trends?y=atk&pins=delphn%3A0%2Cebnhlz%3A0&operator=Ebenholz', { waitUntil: 'domcontentloaded' });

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
  await page.goto('/tools/operator-trends?y=rarity', { waitUntil: 'domcontentloaded' });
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

test('opens the selected Greyy in the shared operator preview without disturbing the plot', async ({ page, isMobile }) => {
  const name = 'Greyy the Lightningbearer';
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/tools/operator-trends?operator=Greyy%20the%20Lightningbearer', { waitUntil: 'domcontentloaded' });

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
    if (process.env.ARKPEDIA_QA_CAPTURE) await chart.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/operator-trends-${info.project.name}-${theme}.png` });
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
  await page.goto('/tools/operator-trends?y=rarity&operator=SilverAsh', { waitUntil: 'domcontentloaded' });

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
  const markPosition = () => launch.evaluate(node => ['left', 'bottom'].map(key => node.style.getPropertyValue(key)));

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
  await page.goto('/tools/operator-trends?y=atk', { waitUntil: 'domcontentloaded' });

  const chart = page.getByRole('group', { name: 'Attack by Release date scatter plot' });
  const plot = chart.locator('[data-dragging]');
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const close = detail.getByRole('button', { name: 'Deselect operator' });
  const chartLayout = () => plot.evaluate(element => ({
    width: element.clientWidth,
    height: element.clientHeight,
    coordinates: Array.from(element.querySelectorAll<HTMLButtonElement>('button'), mark =>
      [mark.style.left, mark.style.bottom]),
  }));
  await expect(detail).toHaveCount(0);
  await expect(plot.locator('button').first()).toBeVisible();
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
  await expect.poll(chartLayout).toEqual(fitted);

  if (isMobile) {
    await expect(detail).toHaveCSS('position', 'fixed');
    const card = (await detail.boundingBox())!;
    const music = (await page.getByRole('button', { name: 'Expand player' }).boundingBox())!;
    expect(card.height).toBeLessThan(230);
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
