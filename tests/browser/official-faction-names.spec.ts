import { expect, test, type Page } from '@playwright/test';

const english = 'Rhodes Island';
const japanese = 'ロドス・アイランド';

async function setLanguage(page: Page, mobile: boolean) {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), mobile ? 'light' : 'dark');
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route('**/official-names-ja.json', route => route.fulfill({
    json: { version: 1, lang: 'ja', operators: {}, outfits: {}, branches: {}, factions: { [english]: japanese } },
  }));
}

test('operator profile marks the faction name in the reader’s language', async ({ page }, info) => {
  await setLanguage(page, info.project.name === 'mobile');
  await page.goto('/operators/Amiya?lang=ja#characterInfo');
  const profile = page.locator('#operator-characterInfo .op-sticky-meta-factions');
  await expect(profile.locator('[lang="ja"]', { hasText: japanese }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/operators\/Amiya\?lang=ja#characterInfo$/);
});

test('the translated roster filter retains the original faction query', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  await setLanguage(page, mobile);
  await page.goto('/operators?lang=ja');
  const controls = info.project.name === 'mobile' ? page.getByRole('dialog', { name: 'Filters', exact: true }) : page;
  if (info.project.name === 'mobile') await page.getByRole('button', { name: /^Filters/ }).click();
  await controls.getByRole('button', { name: 'Filter by faction', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Filter by faction', exact: true });
  await expect(menu.getByText(japanese, { exact: true })).toHaveAttribute('lang', 'ja');
  await menu.getByRole('checkbox', { name: japanese, exact: true }).check();
  await expect.poll(() => new URL(page.url()).searchParams.get('faction')).toBe(english);
});

test('synergy search and detail use the faction name while retaining the English link', async ({ page }, info) => {
  await setLanguage(page, info.project.name === 'mobile');
  await page.goto(`/synergies?lang=ja&type=faction&q=${encodeURIComponent(japanese)}`);
  const card = page.getByRole('button', { name: new RegExp(japanese) }).first();
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: japanese, exact: true })).toHaveAttribute('lang', 'ja');
  await expect.poll(() => new URL(page.url()).searchParams.get('s')).toBe(english);
});

test('Credits reuses the localized faction display and keeps the English filter value', async ({ page }, info) => {
  await setLanguage(page, info.project.name === 'mobile');
  await page.goto('/artists?lang=ja');
  const controls = info.project.name === 'mobile' ? page.getByRole('dialog', { name: 'Filters', exact: true }) : page;
  if (info.project.name === 'mobile') await page.getByRole('button', { name: /^Filters/ }).click();
  const trigger = controls.getByRole('combobox', { name: 'Filter by faction', exact: true });
  await trigger.click();
  await page.getByRole('option', { name: japanese, exact: true }).click();
  await expect(trigger.getByText(japanese, { exact: true })).toHaveAttribute('lang', 'ja');
});

test('account nation controls announce the localized name', async ({ page }, info) => {
  await setLanguage(page, info.project.name === 'mobile');
  await page.addInitScript(() => localStorage.setItem('arkpediaAccount', JSON.stringify({
    version: 1, server: 'en', importedAt: '2026-10-11T00:00:00Z', doctor: 'Faction Doctor',
    operators: [], skins: [], cleared: [], profile: { level: 120, registeredAt: null, secretary: null },
  })));
  await page.goto('/account?lang=ja');
  const nation = page.locator('.account-card-nations').getByRole('button', { name: new RegExp(japanese) });
  await expect(nation).toHaveAttribute('title', new RegExp(japanese));
});
