import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { nativeKey } from '../../lib/i18n/review/game';
import { translationVersion } from '../../lib/i18n/review/model';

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

test('a parked mouse cannot reopen a keyword after keyboard or touch dismissal', async ({ page, hasTouch }) => {
  // At this width the first definition covers the next keyword in Yukari's quote.
  await page.setViewportSize({ width: 390, height: 938 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/synergies?s=Caster&lang=pt-PT');
  const row = page.getByRole('dialog').locator('.technique-row').filter({ hasText: 'Yukari Takeba' });
  const first = row.getByRole('button', { name: 'Efeito ativável', exact: true });
  const second = row.getByRole('button', { name: 'Abundância de Arts', exact: true });
  await expect(first).toBeVisible();
  await first.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const { x, y } = await second.evaluate(button => {
    const rect = button.getBoundingClientRect();
    return { x: rect.left + 12, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(x, y);
  await expect(second).toHaveAttribute('aria-expanded', 'true');
  if (hasTouch) await first.tap();
  else await first.focus();
  const tip = page.getByRole('tooltip');
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(tip).toHaveCount(1);
  await expect.poll(() => tip.evaluate((box, point) => box.contains(document.elementFromPoint(point.x, point.y)), { x, y })).toBe(true);
  await page.keyboard.press('Escape');
  // Let the browser retarget the stationary mouse and the 150 ms hover grace elapse.
  await page.waitForTimeout(220);
  await expect(tip).toHaveCount(0);
  await expect(first).toBeFocused();
  await page.mouse.move(x + 1, y);
  await expect(second).toHaveAttribute('aria-expanded', 'true');
  await expect(tip).toHaveCount(1);
  // The hovered trigger doesn't have keyboard focus yet. Its tooltip still
  // gets the first Escape, before the enclosing record's window listener.
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(second).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(row).toHaveCount(0);
});

test('Ebenholz voices the game title with its official spelling', async ({ page }) => {
  await page.goto('/operators/Ebenholz?lang=de#voiceLines');
  const section = page.locator('#operator-voiceLines');
  await expect(section.locator('li[data-line-id="CN_001"] p')).toHaveAttribute('lang', 'de');
  await expect(section.locator('li[data-line-id="CN_037"] p')).toHaveText('Arknights');
});

test('the translated source in a technique keeps its combat tooltip and keyboard dismissal', async ({ page }) => {
  await page.goto('/techniques?t=Weightless&lang=de');
  const record = page.getByRole('dialog').filter({ has: page.locator('.technique-record-title') });
  const row = record.locator('.technique-row').filter({ has: page.getByText('Angelina', { exact: true }) });
  const phrase = row.locator('.technique-source-text[lang="de"]');
  const keyword = phrase.getByRole('button', { name: 'Schwerelosigkeit' });
  await expect(keyword).toBeVisible();
  await expect(row.locator('.technique-source-name')).toContainText('Antigravitationsmodus');
  await keyword.scrollIntoViewIfNeeded();
  await keyword.focus();
  await expect(page.getByRole('tooltip')).toContainText('Verringert das Gewicht um 1 Stufe.');
  await keyword.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(record).toBeVisible();
  await keyword.press('Escape');
  await expect(record).toHaveCount(0);
});

test('a Japanese synergy quotes its contributor on the directory and another operator’s page', async ({ page }) => {
  await page.goto('/synergies?s=Caster&lang=ja');
  const record = page.getByRole('dialog').filter({ has: page.locator('.technique-record-title') });
  const row = record.locator('.technique-row').filter({ has: page.getByText('エイヤフィヤトラ', { exact: true }) });
  const label = row.locator('.technique-source-name').filter({ hasText: 'モジュールα' });
  await expect(label).toContainText('段階3');
  // The operator page quotes Skills and Talents. Module stages are on the directory only.
  const effect = row.locator('.technique-source').filter({ hasText: '素質1' }).locator('.technique-source-text[lang="ja"]');
  await expect(effect).toContainText('術師');
  const line = await effect.innerText();
  await page.goto('/operators/Ceobe?lang=ja#synergy');
  const recipient = page.locator('.op-synergy-source-row').filter({ hasText: 'エイヤフィヤトラ' });
  await expect(recipient.locator('span[lang="ja"]').filter({ hasText: line })).toHaveCount(1);
});

test('a quoted Module reports the selected effect on both directories', async ({ page, isMobile }) => {
  // The browser fixture includes the pinned client table, but only the
  // separate content release serves per-operator /record-text files.
  const client = JSON.parse(fs.readFileSync('data/official-record-text.json', 'utf8'));
  const record = client.text.ko.Rosmontis;
  expect(record.id).toBe('char_391_rosmon');
  const effects = record.modules.uniequip_003_rosmon.stages[2].effects;
  expect(effects).toHaveLength(2);
  const value = effects[1].text as string;
  expect(value).toMatch(/[가-힣]/);
  const ref = { language: 'ko', document: 'operator:char_391_rosmon', version: translationVersion(value, value),
    key: nativeKey('modules/uniequip_003_rosmon/stages/2/effects/1/text') };
  const posts: { ref: unknown }[] = [];
  const messages = { 'translation-reports:action': '번역 신고', 'translation-reports:send': '신고 보내기' };
  await page.route('**/api/site-text?*', route => route.fulfill({
    json: { lang: 'ko', name: '한국어', version: 'fixture', reporting: true, messages },
  }));
  await page.route('**/api/translation-reports*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { confirmed: [ref] } });
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { received: true } });
  });
  for (const path of ['/techniques?t=Stun&q=Rosmontis', '/synergies?s=Caster']) {
    await page.goto(path + '&lang=ko');
    const line = page.locator('.technique-source-text > span[lang="ko"]').filter({ hasText: value });
    await expect(line).toHaveText(value);
    await expect(line).toHaveAttribute('data-translation-flag', 'confirmed');
    await line.evaluate(el => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    const report = page.getByRole('button', { name: '번역 신고', exact: true });
    if (isMobile) await report.tap();
    else await report.click();
    await expect(page.locator('blockquote').last()).toContainText(value.slice(0, 30));
    await page.getByRole('button', { name: '신고 보내기', exact: true }).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts.pop()!.ref).toEqual(ref);
  }
});
