import { expect, test } from '@playwright/test';

const account = (at: string, expiry: string | null, permits = 4, eventPermits?: Record<string, number>, doctor = 'Forecast test') => ({
  version: 1, server: 'en', importedAt: at, doctor, ...(eventPermits ? { eventPermits } : {}), operators: [], skins: [], cleared: [],
  wallet: { orundum: 153320, originitePrime: 394, permits, yellowCerts: 109, monthlyCardUntil: expiry },
});

for (const theme of ['dark', 'light']) {
  test(`forecast settings survive inventory refreshes (${theme})`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-15T18:12:00Z') });
    await page.addInitScript(({ initial, theme }) => {
      if (!localStorage.getItem('forecast-test-seeded')) {
        localStorage.setItem('arkpediaAccount', JSON.stringify(initial));
        localStorage.setItem('theme', theme);
        localStorage.setItem('forecast-test-seeded', '1');
      }
    }, { initial: account('2026-11-15T18:10:00Z', '2026-12-20T12:00:00Z'), theme });
    await page.goto('/pull-planner');
    const card = page.getByRole('checkbox', { name: 'Include 35 active days' });
    const planned = page.getByRole('checkbox', { name: 'Plan Monthly Card' });
    await expect(planned).not.toBeChecked();
    await expect(card).toBeChecked();
    await card.uncheck();
    const refresh = async (next: ReturnType<typeof account>) => {
      await page.evaluate(value => {
        localStorage.setItem('arkpediaAccount', JSON.stringify(value));
        window.dispatchEvent(new Event('arkpediaAccountChanged'));
      }, next);
    };
    await refresh(account('2026-11-15T18:11:00Z', '2026-12-20T12:00:00Z'));
    await expect(card).not.toBeChecked();
    await card.check();
    await refresh(account('2026-11-15T18:12:00Z', null));
    await expect(card).toHaveCount(0);
    await expect(planned).not.toBeChecked();
    await refresh(account('2026-11-15T18:13:00Z', '2026-12-20T12:00:00Z'));
    await page.getByRole('button', { name: 'Income', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Income', exact: true });
    await expect(card).toBeChecked();
    await expect(planned).not.toBeChecked();
    await dialog.locator('#forecast-date').fill('2027-01-20');
    const cardRow = dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Monthly card', exact: true }) });
    await expect(cardRow).toContainText('35 sign-ins × 200 Orundum');
    await expect(dialog).not.toContainText('future renewals');
    await dialog.locator('#forecast-date').fill('2026-12-15');
    const permits = dialog.getByRole('spinbutton', { name: /Collected permits .*The Masses/ });
    await expect(permits).toBeVisible();
    const total = page.getByRole('region', { name: 'Pull calculation' }).locator('div').filter({ has: page.locator('dt', { hasText: 'Before spending' }) }).locator('dd');
    const before = await total.textContent();
    await refresh(account('2026-11-15T18:13:30Z', '2026-12-20T12:00:00Z', 5, { act42sre: 1 }));
    await expect(permits).toHaveValue('1');
    await expect(total).toHaveText(before!);
    await refresh(account('2026-11-15T18:14:00Z', '2026-12-20T12:00:00Z', 7, { act42sre: 3 }));
    await expect(permits).toHaveValue('3');
    await expect(dialog.getByText(/imported purchases/)).toBeVisible();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!).collectedEventPermits.act42sre)).toBe(3);
    await refresh(account('2026-11-15T18:15:00Z', '2026-12-20T12:00:00Z', 7));
    await expect(total).toHaveText(before!);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!).monthlyCardUntil)).toBe('2026-12-20T12:00:00Z');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'Income', exact: true })).toBeFocused();
    await page.reload();
    await expect(card).toBeChecked();
    await page.getByRole('button', { name: 'Income', exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: /Collected permits .*The Masses/ })).toHaveValue('3');
    await refresh(account('2026-11-15T18:16:00Z', null, 4, undefined, 'Another Doctor'));
    await expect(permits).toHaveValue('0');
  });
}

for (const theme of ['dark', 'light']) {
  test(`monthly card checkbox and paid packs share finite coverage in ${theme}`, async ({ page }, info) => {
    await page.clock.install({ time: new Date('2026-12-28T15:00:00Z') });
    const base = { start: 1, end: 9e14, expires: 9e14, orundum: 0, tenRolls: 0, cardDays: 30 };
    const packs = [
      { ...base, id: 'card', name: 'Monthly Card', period: 'subscription', limit: 3, priceUsdCents: 499, originitePrime: 6, permits: 0 },
      { ...base, id: 'starter', name: 'Starter Monthly Pack', period: 'once', limit: 1, priceUsdCents: 699, originitePrime: 0, permits: 3 },
    ];
    await page.route('**/api/pull-packs', route => route.fulfill({ json: { packs } }));
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      // A standalone checkbox from an old plan is never a paid order.
      if (!localStorage.getItem('arkpedia.pull-plan.v1')) localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify({
        version: 1, monthlyCard: true, orundum: '', originite: '', permits: '', reservedOP: '', until: '2027-05-01',
        manualEventDate: '', bannerName: '', includeBacklog: false, annihilationDone: false, doneEvents: [], doneKeys: [],
        clearedReruns: [], future: {}, goals: [],
      }));
    }, theme);
    await page.goto('/pull-planner');
    const check = page.getByRole('checkbox', { name: 'Plan Monthly Card', exact: true });
    const useOP = page.getByRole('checkbox', { name: 'Use OP for pulls' });
    const dialog = page.getByRole('dialog', { name: 'Income', exact: true });
    const summary = dialog.locator('summary').filter({ hasText: 'Paid packs' });
    const cardRow = dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Monthly card', exact: true }) });
    const quantity = (n: number) => dialog.getByRole('group', { name: 'Quantity of Monthly Card', exact: true }).getByRole('button', { name: String(n), exact: true });
    const open = async () => {
      await page.locator('#tab-income').click();
      await summary.press('Enter');
      await dialog.getByRole('tab', { name: /^(Recurring|Monthly)$/ }).click();
    };
    await expect(check).toBeEnabled();
    const mediaPrompt = page.locator('.media-choice-prompt').getByRole('button', { name: 'No thanks', exact: true });
    if (await mediaPrompt.isVisible()) await mediaPrompt.click();
    await expect(check).not.toBeChecked();
    await open();
    await expect(summary).toContainText('Wallet damage $0.00');
    await expect(cardRow).toContainText('off');
    await page.keyboard.press('Escape');
    await check.check();
    await expect(page.getByText('1 × $4.99 · +6 OP now · 200 Orundum/day for 30 days')).toBeVisible();
    await open();
    await expect(quantity(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(summary).toContainText('Wallet damage $4.99');
    for (const n of [1, 2, 3]) {
      await quantity(n).click();
      await expect(cardRow).toContainText((n * 30) + ' sign-ins × 200 Orundum');
      await expect(cardRow.locator('td').last()).toHaveText(String(10 * n));
      await expect(summary).toContainText('Wallet damage $' + ['0.00', '4.99', '9.98', '14.97'][n]);
      await expect(summary).toContainText(['', '1.8', '3.6', '5.4'][n] + ' general pulls');
      await expect(check).toBeChecked();
    }
    await dialog.locator('#forecast-date').fill('2027-01-12');
    await expect(cardRow).toContainText('15 sign-ins × 200 Orundum');
    await page.keyboard.press('Escape');
    await useOP.uncheck();
    await page.reload();
    await expect(check).toBeChecked();
    await expect(useOP).not.toBeChecked();
    await expect(page.getByText('3 × $4.99 · +18 OP now · 200 Orundum/day for 90 days')).toBeVisible();
    await check.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: info.outputPath('monthly-' + theme + '.png'), scale: 'css' });
    await open();
    await expect(summary).toContainText('Wallet damage $14.97');
    await expect(summary).toContainText('+18 OP');
    await expect(summary).not.toContainText('general pulls');
    await expect(cardRow).toContainText('15 sign-ins × 200 Orundum');
    await quantity(0).click();
    await expect(check).not.toBeChecked();
    await expect(cardRow).toContainText('off');
    await quantity(2).click();
    await dialog.getByRole('tab', { name: /^(One-time|Once)$/ }).click();
    await dialog.getByRole('group', { name: 'Quantity of Starter Monthly Pack' }).getByRole('button', { name: '1' }).click();
    await expect(summary).toContainText('Wallet damage $16.97');
    await page.keyboard.press('Escape');
    await check.uncheck();
    await expect(page.getByText('Starter +30 days · 200 Orundum/day for 30 days')).toBeVisible();
    await open();
    await expect(quantity(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(summary).toContainText('Wallet damage $6.99');
    await expect(cardRow).toContainText('15 sign-ins × 200 Orundum');
    await dialog.getByLabel('USD per Monthly Card', { exact: true }).fill('3.20');
    await quantity(1).click();
    await page.keyboard.press('Escape');
    const refresh = async (expiry: string) => page.evaluate(value => {
      localStorage.setItem('arkpediaAccount', JSON.stringify(value));
      window.dispatchEvent(new Event('arkpediaAccountChanged'));
    }, account('2026-12-28T15:00:00Z', expiry));
    await refresh('2027-02-27T11:00:00Z');
    await expect(check).toBeDisabled();
    await expect(check).not.toBeChecked();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!).paidPacks.card.quantity)).toBe(0);
    await refresh('2027-02-26T11:00:00Z');
    await expect(check).toBeEnabled();
    await expect(check).not.toBeChecked();
    await open();
    await expect(summary).toContainText('Wallet damage $6.99');
    await expect(quantity(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(quantity(2)).toBeDisabled();
    await quantity(1).click();
    await expect(summary).toContainText('Wallet damage $10.19');
    await page.keyboard.press('Escape');
    const widths = info.project.name === 'mobile' ? [320, 390] : [820, 1366];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}
