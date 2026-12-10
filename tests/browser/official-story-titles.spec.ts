import { expect, test, type Page } from '@playwright/test';

async function japanese(page: Page, mobile: boolean) {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), mobile ? 'light' : 'dark');
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route('**/official-story-titles-ja.json', route => route.fulfill({ json: {
    version: 1, lang: 'ja', groups: {
      main_1: { title: '暗黒時代・下', sections: [{ code: '1-7', original: 'The Tyrant', title: '暴君' }] },
      act50side: { title: '砂の章', sections: [{
        code: 'TD-ST-1', original: 'Sandstorm Rising', title: '砂嵐',
      }] },
    },
  } }));
}

test('the library and chapter dialog find official titles while retaining part addresses', async ({ page }, info) => {
  await japanese(page, info.project.name === 'mobile');
  await page.goto(`/story?view=list&lang=ja&q=${encodeURIComponent('暗黒時代・下')}`);
  const chapter = page.locator('.story-list-card').filter({ hasText: '暗黒時代・下' });
  await expect(chapter.locator('[lang="ja"]')).toHaveText('暗黒時代・下');
  await expect(chapter).toHaveAttribute('href', '/story?chapter=main_1');
  await chapter.click();
  const dialog = page.getByRole('dialog', { name: '暗黒時代・下' });
  await expect(dialog.getByRole('heading').first().getByText('暗黒時代・下')).toHaveAttribute('lang', 'ja');
  const row = dialog.locator('.story-chapter-row').filter({ hasText: '暴君' });
  await expect(row.locator('.story-chapter-name')).toHaveAttribute('lang', 'ja');
  await expect(row.locator('a').nth(0)).toHaveAttribute('href', /#main&main_1&7$/);
  await expect(row.locator('a').nth(1)).toHaveAttribute('href', /#main&main_1&8$/);
});

test('the Arc chapter keeps its Timo addresses and missing names fall back to English', async ({ page }, info) => {
  await japanese(page, info.project.name === 'mobile');
  await page.goto('/story?view=list&chapter=act50side&lang=ja');
  const dialog = page.getByRole('dialog', { name: '砂の章' });
  const opening = dialog.locator('.story-chapter-row').filter({ hasText: '砂嵐' });
  await expect(opening.locator('a')).toHaveAttribute('href', /#side&act50side&0$/);
  const stage = dialog.locator('.story-chapter-row').filter({ hasText: 'Shellbound Cowards' });
  await expect(stage.locator('.story-chapter-name')).toHaveAttribute('lang', 'en');
  await expect(stage.locator('a').nth(0)).toHaveAttribute('href', /#side&act50side&1$/);
  await expect(stage.locator('a').nth(1)).toHaveAttribute('href', /#side&act50side&2$/);
});
