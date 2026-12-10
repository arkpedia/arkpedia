import { expect, test } from '@playwright/test';

/*
 * An operator's profile, basic info, files and voice lines in the reader's client's words
 * (arkpedia-data's official-operator-story stage), with English for whatever the file lacks.
 * The story file comes from a stub, so the test checks the page and not tonight's import.
 */
const file = {
  version: 1, lang: 'ja', id: 'char_103_angel',
  profile: 'テスト：ラテラーノ公民。',
  // One row fewer than the record's: the block stays English whole.
  physicalExam: [['物理強度', '標準']],
  files: { 'Archive File 1': { title: '第一資料', text: 'テスト：楽観主義者である。' } },
  voices: { char_103_angel: { CN_001: { title: '秘書任命', text: 'テスト：仕事をまわしてちょ。' } } },
};

test('a Japanese reader sees the client\'s profile, files and voice lines, and English for the rest', async ({ page }) => {
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route('**/operator-story/ja/char_103_angel.json*', route => route.fulfill({ json: file }));
  await page.goto('/operators/Exusiai?lang=ja#files');
  await expect(page.locator('p[lang="ja"]').filter({ hasText: 'テスト：ラテラーノ公民。' })).toHaveCount(1);
  const files = page.locator('#operator-files');
  await expect(files.locator('[lang="ja"]').filter({ hasText: '第一資料' })).toHaveCount(1);
  await expect(files.locator('div[lang="ja"]')).toHaveText('テスト：楽観主義者である。');
  // A file the stub lacks keeps the record's English, with no lang of its own.
  await expect(files.locator('summary', { hasText: 'Archive File 2' })).toHaveCount(1);
  await expect(page.locator('p', { hasText: 'Physical Strength:' })).toHaveCount(1);
  const voice = page.locator('#operator-voiceLines');
  const line = voice.locator('li[data-line-id="CN_001"]');
  await expect(line.locator('strong[lang="ja"]')).toHaveText('秘書任命');
  await expect(line.locator('p[lang="ja"]')).toHaveText('テスト：仕事をまわしてちょ。');
  await expect(voice.locator('li[data-line-id="CN_002"] p')).toHaveAttribute('lang', 'en');
  // Search reads the words shown.
  await voice.getByRole('searchbox').fill('まわして');
  await expect(voice.locator('li[data-line-id]')).toHaveCount(1);

  // English asks for nothing and prints the record.
  await page.goto('/operators/Exusiai?lang=en#files');
  await expect(page.locator('#operator-files summary', { hasText: 'Archive File 1' })).toHaveCount(1);
  await expect(page.locator('#operator-files [lang="ja"]')).toHaveCount(0);
});
