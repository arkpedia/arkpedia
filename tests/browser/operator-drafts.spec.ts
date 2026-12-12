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
  await expect(skills).toContainText('Cannot use normal attacks while skill is inactive');
  await expect(page).toHaveURL(/lang=de#skills$/);
  await translated.press('Enter');
  await expect(third).toHaveAttribute('aria-selected', 'true');
  await expect(skills).toContainText('Solange der Skill inaktiv ist');
});
