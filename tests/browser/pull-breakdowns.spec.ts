import { expect, test, type Locator } from '@playwright/test';
import type { PaidPack } from '../../lib/pulls/paidPacks';
import type { PullEventReward, UpcomingBanner } from '../../lib/pulls/pulls';
import { fixturePageProps } from './census-routes';

async function fits(dialog: Locator) {
  const overflow = await dialog.evaluate(root => [...root.querySelectorAll<HTMLElement>('*'), root as HTMLElement]
    .filter(el => el.clientWidth > 0 && getComputedStyle(el).position !== 'absolute')
    .filter(el => !el.closest('thead') || getComputedStyle(el.closest('thead')!).position !== 'absolute')
    .filter(el => el.scrollWidth > el.clientWidth + 1)
    .map(el => `${el.tagName}.${el.className}: ${el.scrollWidth}/${el.clientWidth}`));
  expect(overflow, 'all dialog content fits without horizontal scrolling').toEqual([]);
}

test('banner deadline, Income, calculation and plan balance use the same rewards and OP setting', async ({ page }) => {
  test.setTimeout(90000);
  const day = 86_400_000;
  const now = Date.now();
  const startAt = new Date(now - day).toISOString();
  const endAt = new Date(now + 7 * day).toISOString();
  const event: PullEventReward = {
    name: 'Deadline test event', event: 'Deadline test event', releaseTiming: 'datamined',
    start: startAt.slice(0, 10), end: endAt.slice(0, 10), startAt, endAt,
    rerun: false, op: 23, opSource: 'cn', inBacklog: false, hasShop: true, shopSource: 'cn',
    wishActId: null, wishDays: 0, wishOrundum: 0,
  };
  const banner: UpcomingBanner = {
    ...event, name: 'Deadline test banner', releaseTiming: 'cn-estimate', category: 'limited', days: 8,
    sixStars: [], alsoRatedUp: [], image: null, cnAct: null, poolId: null, ruleType: null,
    freeDaily: 0, freeTicket: 10, freePulls: 10,
  };
  await fixturePageProps(page, '/pull-planner', (props: { scheduledEvents: PullEventReward[]; scheduledBanners: UpcomingBanner[]; pollBannerNames: string[] }) => {
    props.scheduledEvents = [event];
    const skipped = { ...banner, name: 'Rerun at the same close', releaseTiming: 'confirmed' as const, rerun: true };
    props.scheduledBanners = [banner, skipped];
    props.pollBannerNames = [banner.name, skipped.name];
  });
  await page.goto('/pull-planner');
  const plan = {version: 1, orundum: '60300', originite: '60', permits: '10', reservedOP: '18', until: banner.end,
    manualEventDate: '', bannerName: banner.name, monthlyCard: true, includeBacklog: false, annihilationDone: false,
    doneEvents: [], doneKeys: [], clearedReruns: [], future: {},
    goals: [{banner: banner.name, spendOn: banner.end, bannerEndAt: banner.endAt, pulls: 40}]};
  await page.evaluate(plan => localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(plan)), plan);
  await page.reload();
  const row = page.locator('article').filter({has: page.getByRole('button', {name: `Edit ${banner.name}`, exact: true})});
  await expect(row).toContainText('Estimated (CN)');
  const available = row.getByRole('button', {name: /available pulls.*show breakdown/});
  const number = (value: string) => Number(value.replace(/[,\s]/g, '').replace('−', '-').replace(/pulls$/, ''));
  const calculation = page.getByRole('region', {name: 'Pull calculation'});
  const valueFor = (label: string) => calculation.locator('dl > div').filter({has: page.locator('dt', {hasText: new RegExp(`^${label}$`)})}).locator('dd');
  for (const useOP of [true, false]) {
    await page.getByRole('checkbox', {name: 'Use OP for pulls', exact: true}).setChecked(useOP);
    await available.click();
    const report = page.getByRole('dialog', {name: 'Available pulls', exact: true});
    const values = (await report.locator('tbody tr td:last-child').allTextContents()).map(number);
    expect(values.slice(0, -1).reduce((sum, value) => sum + value, 0)).toBe(values.at(-1));
    expect(await report.locator('.pulls-breakdown-resources img').count()).toBe(9);
    await expect(report.getByText(/Includes \d[\d,]* stage-clear OP/)).toBeVisible();
    if (!useOP) { await expect(report.getByText(/OP is shown but not converted/)).toBeVisible(); expect(values[3]).toBe(-0); }
    await expect(report.getByRole('row').filter({has: page.getByRole('rowheader', {name:'Earlier banners', exact:true})}).locator('td').last()).toHaveText('−0');
    await page.keyboard.press('Escape');
    await page.locator('#tab-income').click();
    const income = page.getByRole('dialog', {name: 'Income', exact: true});
    const sum = (label: string) => income.locator('tr.pulls-report-sum').filter({has: page.getByRole('rowheader', {name: label, exact: true})}).locator('td').last();
    expect(number(await sum('Income').innerText())).toBe(values[1]);
    expect(number(await sum('Event rewards').innerText())).toBe(values[2]);
    const eventRow = income.getByRole('row').filter({has: page.getByRole('rowheader', {name: event.name.replace(/^\[[^\]]*\]\s*/, ''), exact: true})});
    await expect(eventRow).toContainText('Datamined');
    await expect(eventRow).toContainText('Estimated OP and permits (CN)');
    await expect(eventRow.getByTitle('Originite Prime')).toContainText(`${event.op} OP`);
    await page.keyboard.press('Escape');
    expect(number(await valueFor('Income').innerText())).toBe(values[1]);
    expect(number(await valueFor('Event rewards').innerText())).toBe(values[2]);
    const beforeSpending = number(await valueFor('Before spending').innerText().then(text => text.replace('=', '')));
    expect(beforeSpending + values[5]).toBe(values.at(-1));
    expect(values[5]).toBe(10);
    const remaining = beforeSpending - 30;
    await expect(valueFor('Pulls spent').locator('[data-readout]')).toHaveText('30');
    await expect(valueFor('Remaining').locator('[data-readout]')).toHaveText(String(remaining));
    await expect(row.getByText('Left', {exact: true}).locator('..').locator('b')).toHaveText(String(remaining));
    await expect(page.getByRole('region', {name: 'Your banner plan'}).locator('footer strong')).toContainText(String(remaining));
  }

  // Overspending should show the same shortfall as the chart. Moving the
  // forecast date before the banner should remove only the planned debit.
  const amount = (label: string) => valueFor(label).locator('[data-readout]');
  const chart = calculation.getByRole('figure');
  const slider = chart.getByRole('slider');
  const zero = chart.locator('line[stroke-dasharray]');
  const spend = chart.locator('line:not([stroke-dasharray])');
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', /40 planned · 10 free · 30 from savings/);
  await expect(zero).toHaveAttribute('y1', '90');
  await expect(spend).toHaveCount(1);
  await expect(spend).toHaveAttribute('x1', '100');
  await expect(spend).toHaveAttribute('x2', '100');
  const marker = chart.getByRole('button', { name: /Deadline test banner/ });
  const skipped = chart.getByRole('button', { name: /Rerun at the same close · Skip/ });
  await expect(chart.getByRole('button')).toHaveCount(2);
  await expect(marker).toHaveAccessibleName(/Pull ×40/);
  await expect(marker).toHaveAttribute('data-spend', 'true');
  await skipped.click();
  await expect(chart.getByText('Rerun at the same close · Skip · Confirmed', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart.getByText('Rerun at the same close · Skip · Confirmed', { exact: true })).toHaveCount(0);
  await row.locator('[data-pull-budget]').fill('0');
  await expect(marker).toHaveAccessibleName(/Skip/);
  await expect(marker).not.toHaveAttribute('data-spend', 'true');
  await row.locator('[data-pull-budget]').fill('5');
  await expect(marker).toHaveAccessibleName(/Pull ×5/);
  await expect(marker).toHaveAttribute('data-spend', 'true');
  await expect(spend).toHaveCount(0);
  await row.locator('[data-pull-budget]').fill('500');
  await expect(amount('Pulls spent')).toHaveText('490');
  await expect(amount('Remaining')).toHaveText(String(number(await amount('Before spending').innerText()) - 490));
  // A last-instant drop spans the full domain when it joins peak and trough.
  await expect(spend).toHaveAttribute('y1', '10');
  await expect(spend).toHaveAttribute('y2', '90');
  expect(Number(await zero.getAttribute('y1'))).toBeLessThan(90);
  expect(Number(await zero.getAttribute('y1'))).toBeGreaterThan(10);
  await calculation.getByLabel('Until', { exact: true }).fill(new Date(now + day).toISOString().slice(0, 10));
  await expect(spend).toHaveCount(0);
  await expect(chart.getByRole('button')).toHaveCount(0);
  await expect(amount('Pulls spent')).toHaveText('0');
  await expect(amount('Remaining')).toHaveText(await amount('Before spending').innerText());
});

for (const theme of ['dark', 'light']) {
  test(`banner breakdown reconciles and income fits in ${theme}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/pull-planner');
    await expect(page.getByRole('heading', { name: 'Pull Planner' })).toBeVisible();
    const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
    const banners = (data.props.pageProps.scheduledBanners as { name: string; end: string; endAt?: string; freeTicket: number }[])
      .filter(b => Date.parse(b.endAt ?? `${b.end}T23:59:59Z`) > Date.now())
      .sort((a, b) => a.end.localeCompare(b.end));
    const later = banners.find((b, i) => i > 0 && b.freeTicket > 0)!;
    expect(later, 'a later banner with exclusive pulls').toBeTruthy();
    const earlier = banners[0];
    const plan = {
      version: 1, orundum: '60000', originite: '60', permits: '10', reservedOP: '18', until: banners.at(-1)!.end,
      manualEventDate: '', bannerName: '', monthlyCard: true, includeBacklog: false, annihilationDone: false,
      doneEvents: [], doneKeys: [], clearedReruns: [], future: {},
      goals: [earlier, later].map(b => ({ banner: b.name, spendOn: b.end, bannerEndAt: b.endAt, pulls: 40 })),
    };
    await page.evaluate(plan => localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(plan)), plan);
    await page.reload();
    const row = page.locator('article').filter({ has: page.getByRole('button', { name: `Edit ${later.name}`, exact: true }) });
    await row.getByRole('button', { name: `Edit ${later.name}`, exact: true }).click();
    await expect(row.getByText('Banner free pulls', { exact: false })).toHaveCount(0);
    await expect(row.getByText('From savings', { exact: false })).toHaveCount(0);
    await expect(row.getByText(/^\d+ Banner free$/)).toBeVisible();
    const available = row.getByRole('button', { name: /available pulls.*show breakdown/ });
    const total = Number(await available.innerText());
    await available.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Available pulls', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(later.name, { exact: true })).toBeVisible();
    const values = await dialog.locator('tbody tr td:last-child').allTextContents();
    const numbers = values.map(value => Number(value.replace(/,/g, '').replace('−', '-')));
    expect(numbers.at(-1)).toBe(total);
    expect(numbers.slice(0, -1).reduce((a, b) => a + b, 0)).toBe(total);
    expect(numbers[4], 'earlier paid budgets are deducted').toBeLessThan(0);
    expect(numbers[5], 'exclusive free pulls are included once').toBeGreaterThan(0);
    expect(numbers[3], 'skin reservation is included').toBeLessThan(0);
    const widths = info.project.name === 'mobile' ? [320, 390, 412] : [820, 1024, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: info.project.name === 'mobile' ? 844 : 1000 });
      await fits(dialog);
    }
    await page.screenshot({ path: info.outputPath(`available-${theme}.png`), scale: 'css' });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(available).toBeFocused();
    await page.locator('#tab-income').click();
    const income = page.getByRole('dialog', { name: 'Income', exact: true });
    await expect(income.locator('#forecast-date')).toHaveValue(plan.until);
    await expect(income.getByRole('rowheader', { name: 'Monthly card', exact: true })).toBeVisible();
    await expect(income.locator('.pulls-report-amounts').first()).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: info.project.name === 'mobile' ? 844 : 1000 });
      await fits(income);
    }
    await page.screenshot({ path: info.outputPath(`income-${theme}.png`), scale: 'css' });
    await income.locator('.pulls-report-sum').last().scrollIntoViewIfNeeded();
    await expect(income.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
    await income.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('#tab-income')).toBeFocused();
  });
}

test('paid packs persist with edited USD prices and keep restricted tickets out of ordinary savings', async ({ page }) => {
  const now = Date.now();
  await page.route('**/api/pull-packs', route => route.fulfill({ status: 503 }));
  await fixturePageProps(page, '/pull-planner', (props: { paidPacks: PaidPack[]; scheduledBanners: UpcomingBanner[] }) => {
    const offer = { start: now - 60_000, end: now + 86_400_000, limit: 2, orundum: 0, originitePrime: 0 };
    const banner = props.scheduledBanners.find(row => row.endAt && Date.parse(row.endAt) > now + 86_400_000)!;
    props.paidPacks = [
      { ...offer, banner: banner.name, expires: Date.parse(banner.endAt!), id: 'named', name: 'Named bundle', permits: 10, tenRolls: 1, priceUsdCents: 899 },
      { ...offer, limit: 1, expires: offer.end, id: 'general', name: 'General pack', permits: 2, tenRolls: 0 },
    ];
  });
  await page.goto('/pull-planner');
  const calculation = page.getByRole('region', { name: 'Pull calculation' });
  const total = calculation.locator('dl dd').last().locator('[data-readout]');
  await expect(page.locator('#pull-calculation-date')).toHaveValue(/^20/);
  await expect(calculation).not.toContainText('Wallet damage');
  await expect(calculation).not.toContainText('Without paid packs');
  const initial = Number((await total.innerText()).replaceAll(',', ''));
  await page.locator('#tab-income').click();
  const dialog = page.getByRole('dialog', { name: 'Income' });
  const summary = dialog.locator('summary').filter({ hasText: 'Paid packs' });
  await summary.press('Enter');
  for (const name of ['Named bundle', 'General pack']) {
    await dialog.getByRole('group', { name: 'Quantity of ' + name }).getByRole('button', { name: '1' }).click();
  }
  for (const value of ['0', '1']) {
    const buttons = dialog.getByRole('group', { name: /^Quantity of / }).getByRole('button', { name: value, exact: true });
    const positions = await buttons.evaluateAll(items => items.map(button => button.getBoundingClientRect().left));
    expect(positions).toHaveLength(2);
    expect(positions[0]).toBe(positions[1]);
  }
  await expect(summary).toContainText('unpriced');
  await expect(calculation).toContainText('Some prices missing');
  await expect(calculation).toContainText('2 pulls included in Income');
  await expect(calculation).toContainText('10 banner-only pulls');
  const without = calculation.locator('p').filter({ hasText: 'Without paid packs' }).locator('[data-readout]');
  await expect(without).toHaveText(String(initial));
  const general = dialog.getByRole('listitem').filter({ hasText: 'General pack' });
  await expect(general).toContainText('No price');
  await dialog.getByLabel('USD per General pack').fill('0.01');
  await expect(general).toContainText('$0.01');
  await dialog.getByLabel('USD per General pack').fill('0.99');
  await expect(general).toContainText('$0.50');
  await expect(summary).toContainText('Wallet damage $9.98');
  await expect(summary).toContainText('10 banner-only pulls');
  await fits(dialog);
  await page.keyboard.press('Escape');
  await expect(total).toHaveText(String(initial + 2));
  await page.reload();
  await expect(calculation).toContainText('Wallet damage $9.98');
  await expect(without).toHaveText(String(initial));
  await expect(calculation).not.toContainText('Some prices missing');
  await expect(total).toHaveText(String(initial + 2));
});

test('paid packs refresh on focus and while open, keeping choices and observing Global sale times', async ({ page }) => {
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  await page.clock.install({ time: new Date(now) });
  await page.addInitScript(() => {
    localStorage.setItem('arkpediaAccount', JSON.stringify({
      version: 1, server: 'en', doctor: 'Demo', operators: [], skins: [], cleared: [], importedAt: new Date().toISOString(),
    }));
  });
  const pack = {
    start: now - 60_000, end: now + 600_000, expires: now + 600_000, limit: 1,
    id: 'current', goodId: 'GP_Once_411', name: 'Current pack', permits: 2, tenRolls: 0,
    orundum: 0, originitePrime: 0, priceUsdCents: 99,
  };
  const future = { ...pack, id: 'next', goodId: 'GP_Once_412', name: 'Next pack', start: now + 60_000, end: now + 900_000, expires: now + 900_000 };
  let packs = [pack, future];
  await page.route('**/api/pull-packs', route => route.fulfill({ json: { packs } }));
  await page.goto('/pull-planner');
  await page.locator('#tab-income').click();
  const summary = page.locator('summary').filter({ hasText: 'Paid packs' });
  await summary.press('Enter');
  const quantity = (name: string) => page.getByRole('group', { name: 'Quantity of ' + name });
  await quantity(pack.name).getByRole('button', { name: '1' }).click();
  await expect(page.getByText(/Reimport to check purchases/)).toBeVisible();
  await expect(page.getByText(/Bought \d+\//)).toHaveCount(0);
  await expect(quantity(future.name)).toHaveCount(0);
  await page.getByLabel('USD per Current pack').fill('1.23');
  await expect(summary).toContainText('Wallet damage $1.23');
  packs = [{ ...pack, name: 'Updated pack', priceUsdCents: 299 }, future];
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(quantity('Updated pack')).toBeVisible();
  await expect(summary).toContainText('Wallet damage $1.23');
  await page.clock.fastForward(100_000);
  await expect(quantity(future.name)).toBeVisible();
  packs = [packs[0], { ...future, name: 'Refreshed pack' }];
  await page.clock.fastForward(310_000);
  await expect(quantity('Refreshed pack')).toBeVisible();
  await expect(summary).toContainText('Wallet damage $1.23');
  await page.clock.fastForward(210_000);
  await expect(quantity('Updated pack')).toHaveCount(0);
  await expect(summary).toContainText('Wallet damage $0.00');
  await expect(quantity('Refreshed pack')).toBeVisible();
  await page.clock.fastForward(300_000);
  await expect(summary).toHaveCount(0);
});

for (const theme of ['dark', 'light']) {
  test(`pull calculation keeps the paid pack summary separate from its equation in ${theme}`, async ({ page }, info) => {
    await page.clock.install({ time: new Date('2026-12-29T08:15:00Z') });
    const pack = { id: 'prime-demo', name: 'Shop bundle', start: Date.parse('2026-12-17T15:00:00Z'),
      end: Date.parse('2026-12-30T11:00:00Z'), expires: Date.parse('2026-12-30T11:00:00Z'),
      limit: 1, orundum: 0, originitePrime: 315, permits: 0, tenRolls: 0, priceUsdCents: 14195 };
    await page.route('**/api/pull-packs', route => route.fulfill({ json: { packs: [pack] } }));
    await page.addInitScript(({ plan, theme }) => {
      localStorage.setItem('theme', theme);
      localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(plan));
    }, { theme, plan: {
      version: 1, orundum: '10000000', originite: '10000000', permits: '10000000', reservedOP: '10000000', until: '2027-03-01',
      manualEventDate: '', bannerName: '', monthlyCard: false, includeBacklog: true, annihilationDone: false,
      doneEvents: [], doneKeys: [], clearedReruns: [], future: {}, goals: [], paidPacks: { [pack.id]: { quantity: 1 } },
    } });
    await page.goto('/pull-planner');
    const calculation = page.getByRole('region', { name: 'Pull calculation' });
    const until = calculation.getByLabel('Until', { exact: true });
    const follow = calculation.getByRole('checkbox', { name: 'Follow last banner' });
    await expect(calculation).toContainText('94.5 pulls included in Income');
    await expect(calculation).toContainText('Wallet damage $141.95');
    expect(await calculation.locator('dl').ariaSnapshot()).toContain('Minus');
    const widths = info.project.name === 'mobile' ? [320, 390, 430] : [761, 820, 1024, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await fits(calculation);
      const positions = await calculation.locator('dl dd').evaluateAll(nodes => nodes.map(node => {
        const value = node.querySelector('[data-readout]')!.getBoundingClientRect();
        const sign = node.querySelector('[aria-hidden]')?.getBoundingClientRect();
        return { bottom: value.bottom, center: value.top + value.height / 2, sign: sign && sign.top + sign.height / 2 };
      }));
      expect(positions).toHaveLength(7);
      await expect(calculation.getByText('Pulls spent', { exact: true }).locator('..').locator('[data-readout]')).toHaveText('0');
      if (width > 760) {
        const bottoms = positions.map(row => row.bottom);
        expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(3);
        for (const row of positions.slice(1)) expect(Math.abs(row.sign! - row.center)).toBeLessThanOrEqual(1);
      }
    }
    await until.fill('2026-12-10');
    await expect(calculation).toContainText('94.5 planned pulls');
    const without = calculation.locator('p').filter({ hasText: 'Without paid packs' }).locator('[data-readout]');
    const before = calculation.locator('dt').filter({ hasText: /^Before spending$/ }).locator('..').locator('[data-readout]');
    await expect(without).toHaveText(await before.innerText());
    await expect(calculation).not.toContainText('included in Income');
    await expect(calculation).toContainText('Wallet damage $141.95');
    await follow.check();
    await expect(calculation).toContainText('Next 30 days');
    await expect(calculation).toContainText('94.5 pulls included in Income');
    await until.fill('2027-01-03');
    await expect(follow).not.toBeChecked();
    await page.getByRole('checkbox', { name: 'Use OP for pulls', exact: true }).uncheck();
    await expect(calculation).toContainText('315 OP excluded from pulls');
    await expect(without).toHaveText(await before.innerText());
    await expect(calculation).not.toContainText('94.5 pulls');
    await expect(calculation).toContainText('Wallet damage $141.95');
  });
}

test('paid pack comparison matches clearing cards, top-ups and restricted tickets before certificate projections', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T15:00:00Z') });
  const startAt = '2026-12-17T15:00:00Z', endAt = '2026-12-31T11:00:00Z';
  const banner = {
    name: 'Comparison banner', startAt, endAt, start: startAt.slice(0, 10), end: endAt.slice(0, 10), category: 'standard',
    days: 14, sixStars: [], alsoRatedUp: [], image: null, poolId: null, ruleType: null, freeDaily: 0, freeTicket: 0, freePulls: 0,
  };
  const offer = { start: Date.parse(startAt), end: Date.parse(endAt), expires: Date.parse(endAt),
    orundum: 0, originitePrime: 0, permits: 0, tenRolls: 0, limit: 1, priceUsdCents: 499 };
  const packs = [
    { ...offer, name: 'Monthly Card', id: 'card', period: 'subscription', cardDays: 30, originitePrime: 6, limit: 3 },
    { ...offer, name: 'Starter', id: 'starter', period: 'once', cardDays: 30, permits: 3 },
    { ...offer, name: 'Ten-roll', id: 'tickets', banner: banner.name, permits: 20, tenRolls: 2 },
    { ...offer, name: 'Prime', id: 'prime', period: 'topup', limit: 999, originitePrime: 130,
      topup: { first: 130, repeat: 55, reset: Date.parse('2026-01-16T15:00:00Z') } },
  ];
  await page.route('**/api/pull-packs', route => route.fulfill({ json: { packs } }));
  await fixturePageProps(page, '/pull-planner', (props: { scheduledEvents: unknown[]; scheduledBanners: unknown[]; loginOrundum: unknown[] }) => {
    props.scheduledEvents = [];
    props.scheduledBanners = [banner];
    props.loginOrundum = [];
  });
  const base = {
    version: 1, orundum: '', originite: '', permits: '', reservedOP: '', until: '2027-01-28', manualEventDate: '', bannerName: '',
    monthlyCard: false, includeBacklog: false, annihilationDone: false, doneEvents: [], doneKeys: [], clearedReruns: [], future: {}, goals: [],
    incomeSettings: { daily: false, weekly: false, annihilation: false, certificates: false },
  };
  await page.goto('/pull-planner');
  const calculation = page.getByRole('region', { name: 'Pull calculation' });
  const without = calculation.locator('p').filter({ hasText: 'Without paid packs' }).locator('[data-readout]');
  const total = calculation.locator('dt').filter({ hasText: /^Before spending$/ }).locator('..').locator('[data-readout]');
  const apply = async (plan: object) => {
    await page.evaluate(value => {
      localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(value));
      window.dispatchEvent(new StorageEvent('storage', { key: 'arkpedia.pull-plan.v1' }));
    }, plan);
  };
  const all = { card: { quantity: 1 }, starter: { quantity: 1 }, tickets: { quantity: 1 }, prime: { quantity: 2 } };
  const owned = { monthlyCardUntil: '2027-01-08T11:00:00Z', includeActiveCard: true };
  for (const [plan, paidPacks, expected] of [
    [base, { tickets: all.tickets }, '0'],
    [{ ...base, ...owned, orundum: '420', reservedOP: '57' }, all, '4'],
    [{ ...base, ...owned, includeActiveCard: false, incomeSettings: { ...base.incomeSettings, originite: false } }, all, '0'],
    [{ ...base, yellowCerts: '225', greenCerts: '500', incomeSettings: { ...base.incomeSettings, certificates: true, greenCertificates: true },
      goals: [{ banner: banner.name, spendOn: banner.end, pulls: 260, ticketUsed: false }] }, all, null],
  ] as const) {
    await apply({ ...plan, paidPacks });
    await expect(without).toBeVisible();
    if (expected !== null) await expect(without).toHaveText(expected);
    if ('monthlyCardUntil' in plan) await expect(calculation).toContainText('20 card sign-ins');
    if (expected === null) {
      // The named 20-draw pack funds this banner directly, only the other
      // 240 pulls reduce the ordinary savings shown above the chart.
      const term = (label: string) => calculation.locator('dt').filter({ hasText: label }).locator('..').locator('[data-readout]');
      await expect(term('Pulls spent')).toHaveText('240');
      await expect(term('Remaining')).toHaveText(String(Number(await total.innerText()) - 240));
    }
    const baseline = await without.innerText();
    await apply({ ...plan, paidPacks: {} });
    await expect(without).toHaveCount(0);
    await expect(total).toHaveText(baseline);
  }
});

test('upcoming event packs keep predicted pricing and wait for the projected date', async ({ page, isMobile }) => {
  await page.clock.install({ time: new Date('2026-12-29T08:15:00Z') });
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  const end = Date.parse('2027-01-20T11:00:00Z');
  const today = { id: 'current', name: 'Current pack', start: Date.parse('2026-12-17T15:00:00Z'), end, expires: end,
    limit: 1, orundum: 0, originitePrime: 0, permits: 2, tenRolls: 0, priceUsdCents: 99 };
  const predicted = { ...today, id: 'forecast/first', name: 'Future pack', projectedEvent: 'First event',
    start: Date.parse('2027-01-10T15:00:00Z'), predictedPricing: true, priceCny: 6 };
  const later = { ...predicted, id: 'forecast/second', name: 'Later pack', start: predicted.start + 86400000, projectedEvent: 'Second event' };
  const longer = { ...predicted, id: 'forecast/longer', name: 'Longer sale', end: end + 86400000, expires: end + 86400000 };
  const confirmed = { ...today, id: 'confirmed', name: 'New name', start: predicted.start, previousIds: [predicted.id], priceUsdCents: 299 };
  let released = false;
  await page.route('**/api/pull-packs', route => route.fulfill({ json: { packs: [today, later, released ? confirmed : predicted, longer] } }));
  await page.goto('/pull-planner');
  const calc = page.getByRole('region', {name:'Pull calculation'});
  const date = calc.getByLabel('Until', {exact:true});
  const amount = calc.locator('dl dd [data-readout]').last();
  await date.fill('2027-01-11');
  const after = Number(await amount.innerText());
  await date.fill('2027-01-09');
  const before = await amount.innerText();
  await page.locator('#tab-income').click();
  const dialog = page.getByRole('dialog', {name:'Income', exact:true});
  const summary = dialog.locator('summary').filter({ hasText: 'Paid packs' });
  await summary.press('Enter');
  await dialog.getByRole('tab', {name:'Upcoming'}).click();
  const menu = dialog.getByRole('combobox', { name: 'Choose an event sale' });
  await expect(menu).toContainText('First event');
  await menu.click();
  const options = dialog.getByRole('option').filter({ hasText: 'First event' });
  await expect(options).toHaveCount(2);
  expect(new Set(await options.allTextContents()).size).toBe(2);
  await options.last().click();
  await expect(dialog.getByLabel('USD per Longer sale')).toBeVisible();
  await menu.click();
  await options.first().click();
  await expect(dialog.getByText('CN ¥6')).toBeVisible();
  await dialog.getByRole('group', {name:'Quantity of Future pack'}).getByRole('button', {name:'1'}).click();
  await expect(summary).toContainText('predicted pricing');
  await expect(calc).toContainText('predicted pricing');
  const price = dialog.getByLabel('USD per Future pack');
  await price.fill('1.49');
  await expect(summary).not.toContainText('predicted pricing');
  await dialog.getByRole('button', { name: 'Restore estimate' }).click();
  await expect(price).toHaveValue('0.99');
  await expect(summary).toContainText('predicted pricing');
  await price.fill('1.49');
  await expect(summary).toContainText('$1.49');
  await fits(dialog);
  await page.keyboard.press('Escape');
  await expect(amount).toHaveText(before);
  await expect(calc).not.toContainText('predicted pricing');
  await date.fill('2027-01-11');
  await expect(amount).toHaveText(String(after + 2));
  await page.reload();
  await expect(calc).toContainText('$1.49');
  await expect(amount).toHaveText(String(after + 2));
  released = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(calc).not.toContainText('predicted pricing');
  await expect(calc).toContainText('$1.49');
  await expect(amount).toHaveText(String(after + 2));
});
