import { expect, test } from '@playwright/test';

const slug = 'ra-no_level_obt_sandbox_sandbox_1_level_sandbox1_09';
const japaneseName = '羽獣の集う地';
const stagePath = `/stages/browse?s=${slug}`;

test('the official name labels the same Reclamation node and can find it in search', async ({ page }, info) => {
  const requests: string[] = [];
  await page.addInitScript(theme => localStorage.setItem('theme', theme), info.project.name === 'mobile' ? 'light' : 'dark');
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route('**/official-names-ja-records.json', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { version: 1, lang: 'ja', enemies: {}, stages: { [slug]: japaneseName } } });
  });
  await page.goto('/stages/content/sandbox_1?lang=ja');
  const node = page.getByRole('link', { name: new RegExp(japaneseName) }).first();
  await expect(node).toHaveAttribute('href', stagePath);
  const label = page.locator('.ra-tag-name').filter({ hasText: japaneseName }).first();
  await expect(label).toHaveAttribute('lang', 'ja');
  expect(await label.evaluate(el => {
    const label = el as unknown as SVGTextElement;
    const plate = el.parentElement?.querySelector('rect.ra-tag-plate');
    return !!plate && label.getBBox().x + label.getComputedTextLength() <= Number(plate.getAttribute('width'));
  })).toBe(true);
  expect(requests).toContain('/official-names-ja-records.json');

  await page.goto(`/search?s=${encodeURIComponent(japaneseName)}`);
  await expect(page).toHaveURL(new RegExp(`/stages/browse\\?s=${slug}$`));
});
