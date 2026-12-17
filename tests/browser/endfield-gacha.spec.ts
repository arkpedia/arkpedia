import { expect, test, type Page } from '@playwright/test';

/* Arkpedia Endfield's gacha simulator (pages/endfield/gacha-simulator.tsx) over a made-up answer
   of its API. The pull rules themselves are scripts/tests/test-endfield-gacha.ts. */

const both = (time: string) => ({ asia: time, americas: time });
const item = (id: string, name: string, rarity: number, element?: string) => [id, { id, name, rarity, image: '/essential-icons/Arkpedia.webp', word: 'Guard', ...(element && { element }) }];
const entry = (id: string, group: string, kind: string, start = '2020-01-01T04:00:00Z') => ({ id, group, kind, name: `The ${id} banner`, start: both(start), end: both('2099-01-01T04:00:00Z') });
const rates = { six: 0.008, five: 0.08, four: 0.912 };
const headhunting = { rates, risesAt: 66, rise: 0.05, fiveWithin: 10, sixWithin: 80, upWithin: 120, urgentAt: [30], dossierAt: 60, tokenEvery: 240 };
const people = { six: ['a', 'b', 'c'], five: ['d'], four: ['e'] };
const answer = {
  items: Object.fromEntries([item('a', 'Avery', 6, 'Heat'), item('b', 'Blake', 6, 'Cryo'), item('c', 'Casey', 6, 'Heat'), item('d', 'Drew', 5, 'Heat'), item('e', 'Ellis', 4, 'Heat'),
    item('w', 'Wand', 6), item('x', 'Xiphos', 6), item('y', 'Yari', 5), item('z', 'Zweihander', 4)]),
  banners: [
    { entry: entry('open', 'headhunting', 'Chartered Headhunting'), up: 'a', upShare: 0.5, ...people, headhunting },
    { entry: entry('next', 'headhunting', 'Chartered Headhunting', '2098-01-01T04:00:00Z'), up: 'b', upShare: 0.5, ...people, headhunting },
    { entry: entry('weapon', 'issue', 'Arsenal Issue'), up: 'w', upShare: 0.25, six: ['w', 'x'], five: ['y'], four: ['z'],
      issue: { rates: { six: 0.04, five: 0.15, four: 0.81 }, fiveWithin: 10, sixWithinIssues: 4, upWithinIssues: 8, rewardAt: 10, rewardEvery: 8 } },
  ],
};
const stat = (page: Page, label: string) => page.locator('.gacha-pity-stat', { has: page.getByText(label, { exact: true }) }).locator('.gacha-pity-value');
const pulls = (page: Page) => page.locator('.gacha-pull-grid a.gacha-pull-tile');

test.beforeEach(async ({ page }) => {
  // The music question is answered: on a phone it covers the page's lower half.
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
  await page.route('**/api/endfield/search', route => route.fulfill({ json: [] }));
});

async function open(page: Page) {
  await page.route('**/api/endfield/gacha', route => route.fulfill({ json: answer }));
  await page.goto('/endfield/gacha-simulator');
  await expect(page.getByRole('heading', { name: /The open banner/ })).toBeVisible();
}

test('pulls count toward the guarantees, and a free ten does not', async ({ page }) => {
  await open(page);
  const ten = page.getByRole('button', { name: 'Pull ten operators' }), free = page.getByRole('button', { name: /^Urgent Recruitment/ });
  await page.getByRole('button', { name: 'Pull one operator' }).click();
  await expect(pulls(page)).toHaveCount(1);
  await expect(stat(page, 'Total pulls')).toHaveText('1');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(pulls(page)).toHaveCount(0);
  await expect(free).toBeDisabled();
  for (let i = 0; i < 3; i++) await ten.click();
  await free.click();
  await expect(pulls(page)).toHaveCount(10);
  await expect(free).toBeDisabled();
  await expect(stat(page, 'Total pulls')).toHaveText('30');
  await expect(stat(page, 'Oroberyl spent')).toHaveText('15,000');
  for (let i = 0; i < 9; i++) await ten.click();
  await expect(stat(page, 'Avery guaranteed within')).toHaveText('Used');
  await page.getByRole('button', { name: 'Pull history (130)' }).click();
  await expect(page.getByRole('region', { name: 'Pull history, newest first' }).getByRole('link').first()).toBeVisible();
});

test('an announced banner and a weapon issue can be pulled, and each keeps its own pulls', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Pull ten operators' }).click();
  const list = page.getByRole('navigation', { name: 'Banners' });
  await expect(list.getByRole('button', { name: /UPCOMING\s*Blake/ })).toBeVisible();
  await expect(page.getByText('not announced yet')).toHaveCount(0);
  await list.getByRole('button', { name: /Wand/ }).click();
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Open one issue of ten weapons' }).click();
  await expect(stat(page, 'Issues opened')).toHaveText('8');
  await expect(stat(page, 'Wand guaranteed within')).toHaveText('Used');
  await list.getByRole('button', { name: /Avery/ }).click();
  await expect(stat(page, 'Total pulls')).toHaveText('10');
  await page.getByRole('button', { name: 'Rates and rules' }).click();
  const rules = page.getByRole('dialog', { name: 'Rates and rules' });
  await expect(rules).toContainText('Avery is guaranteed within the first 120 pulls');
  await page.keyboard.press('Escape');
  await expect(rules).toHaveCount(0);
});

test('a failed read says so and can be tried again', async ({ page }) => {
  let up = false;
  await page.route('**/api/endfield/gacha', route => up ? route.fulfill({ json: answer }) : route.fulfill({ status: 503 }));
  await page.goto('/endfield/gacha-simulator');
  await expect(page.getByText('The banners could not be loaded.')).toBeVisible();
  up = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /The open banner/ })).toBeVisible();
});

test('a banner that ends while it is pulled stays, with its pulls', async ({ page }) => {
  await page.clock.install({ time: new Date('2098-12-31T12:00:00Z') });
  await open(page);
  await page.getByRole('button', { name: 'Pull ten operators' }).click();
  await page.clock.setFixedTime(new Date('2099-01-02T12:00:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('navigation', { name: 'Banners' }).getByRole('button', { name: /ENDED\s*Avery/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(stat(page, 'Total pulls')).toHaveText('10');
});
