import { expect, test } from '@playwright/test';

test('Angelina can compare a translated skill with the English original without leaving S3', async ({ page }) => {
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'de', route => route.fulfill({
    json: { lang: 'de', name: 'Deutsch', version: 'test', messages: { 'operators:section.skills': 'Skills' } },
  }));
  await page.goto('/operators/Angelina?lang=de#skills');
  const skills = page.locator('#operator-skills');
  const third = skills.getByRole('tab').nth(2);
  const translated = page.getByRole('button', { name: 'Deutsch · AI' });
  await expect(translated).toHaveAttribute('aria-pressed', 'true');
  await expect(skills.locator('.op-skill-recommend-mastery')).toHaveText(['2.', '1.']);
  await expect(third).toHaveAccessibleName(/M3 · 1\.$/);
  await expect(page.locator('#operator-mastery article > div > span:first-child')).toHaveText(['1.', '2.']);
  await third.click();
  await expect(skills).toContainText('Solange der Skill inaktiv ist');
  await expect(skills).toContainText('Manuell');
  const keyword = skills.getByRole('button', { name: 'Schwerelosigkeit' });
  await keyword.focus();
  await expect(page.getByRole('tooltip')).toContainText('Verringert das Gewicht um 1 Stufe.');
  await expect(page.getByRole('tooltip')).toContainText('Gleichnamige Effekte sind nicht stapelbar.');
  await keyword.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(keyword).toBeFocused();
  const original = page.getByRole('button', { name: 'English', exact: true });
  await original.press('Space');
  await expect(original).toBeFocused();
  await expect(third).toHaveAttribute('aria-selected', 'true');
  await expect(third).toHaveAccessibleName(/M3 · 1\.$/);
  await expect(skills).toContainText('Cannot use normal attacks while skill is inactive');
  await expect(page).toHaveURL(/lang=de#skills$/);
  await translated.press('Enter');
  await expect(third).toHaveAttribute('aria-selected', 'true');
  await expect(skills).toContainText('Solange der Skill inaktiv ist');
});

test('Indonesian voice controls cover the scrolling rows and use a generic form of address', async ({ page }) => {
  await page.goto('/operators/Angelina?lang=id#voiceLines');
  const section = page.locator('#operator-voiceLines');
  const first = section.locator('li[data-line-id="CN_001"] p');
  await expect(first).toHaveAttribute('lang', 'id');
  await expect(first).toContainText('Dokter,');
  await expect(section).not.toContainText('{@nickname}');
  // Scroll and inspect the first frame, before the player observer can mark it pinned.
  const background = await first.evaluate(line => {
    line.scrollIntoView({ block: 'center', behavior: 'instant' });
    const player = line.closest('section')!.querySelector('div[aria-label]')!;
    return getComputedStyle(player).backgroundColor;
  });
  expect(background).not.toBe('rgba(0, 0, 0, 0)');
  await expect(section.locator('[data-stuck]')).toBeVisible();
  await section.getByRole('searchbox').fill('Dokter');
  await expect(first).toBeVisible();
  await page.getByRole('button', { name: 'English', exact: true }).press('Enter');
  await section.getByRole('searchbox').clear();
  await expect(first).toContainText('Doctor');
  await expect(first).not.toContainText('Dr. Doctor');
});

test('Escape dismisses a quoted effect first, then its synergy record', async ({ page }) => {
  await page.goto('/synergies?s=Caster');
  const record = page.getByRole('dialog').filter({ has: page.locator('.technique-record-title') });
  const row = record.locator('.technique-row').filter({ hasText: 'Yukari Takeba' });
  const keyword = row.getByRole('button', { name: 'Arts Abundance', exact: true });
  await expect(keyword).toBeVisible();
  await keyword.scrollIntoViewIfNeeded();
  await keyword.focus();
  await expect(page.getByRole('tooltip')).toContainText('Arts Amplification');
  await keyword.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(record).toBeVisible();
  await expect(keyword).toBeFocused();
  await keyword.press('Escape');
  await expect(record).toHaveCount(0);
});

test('Ebenholz voices the game title with its official spelling', async ({ page }) => {
  await page.goto('/operators/Ebenholz?lang=de#voiceLines');
  const section = page.locator('#operator-voiceLines');
  await expect(section.locator('li[data-line-id="CN_001"] p')).toHaveAttribute('lang', 'de');
  await expect(section.locator('li[data-line-id="CN_037"] p')).toHaveText('Arknights');
});
