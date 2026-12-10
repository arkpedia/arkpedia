import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { STRONGHOLD_TEXT } from '../../components/gamemodes/strings';
import { pickerText } from '../../components/gamemodes/strongholdCompanionText';

// The Stronghold companion in a site language. This copy of the site has no account database,
// so the preview link's language reads the AI text shipped with the app (lib/i18n/starter).
const pack = (lang: string) => JSON.parse(fs.readFileSync(`lib/i18n/starter/${lang}.json`, 'utf8')) as Record<string, string>;
const ja = pack('ja');
const fr = pack('fr');
const PAGE = '/game-modes/stronghold-protocol/stronghold-companion';
const english = STRONGHOLD_TEXT.messages;

test('the companion page reads in the preview language, setup and all', async ({ page }) => {
  await page.goto(`${PAGE}?lang=ja`);
  await expect(page.locator('.gm-co-head h1')).toHaveText(ja['stronghold:page.title']);
  await expect(page.locator('.gm-co-stepsay').first()).toHaveText(ja['stronghold:setup.poolsSay']);
  await expect(page.locator('.gm-co-stephead').first()).toContainText(ja['stronghold:setup.pools']);
  await expect(page.locator('.gm-co-stepskip')).toHaveText(ja['stronghold:setup.skip']);

  await page.goto(`${PAGE}?lang=fr`);
  await expect(page.locator('.gm-co-head h1')).toHaveText(fr['stronghold:page.title']);
  await page.locator('.gm-co-stepskip').click();
  // The run screen's own buttons and the band row.
  await expect(page.getByRole('button', { name: fr['stronghold:button.setup'], exact: true })).toBeVisible();
  await expect(page.locator('.gm-co-band').first()).toContainText(fr['stronghold:band.level'].replace('{tier}', 'I'));
  // The Guide panel is kukki's written advice.
  await page.getByRole('button', { name: fr['stronghold:button.guide'], exact: true }).click();
  await expect(page.locator('.gm-co-guidenote').first()).toContainText(fr['stronghold:guide.lives'].slice(0, 30));

  await page.goto(`${PAGE}?lang=en`);
  await expect(page.locator('.gm-co-head h1')).toHaveText(english['page.title']);
});

test('a tip language picked on the companion outranks the site language for its own text only', async ({ page }) => {
  // German has no site language: the picker's tables are the only way to read it.
  await page.addInitScript(() => { try { window.localStorage.setItem('gm-co-lang', 'de'); } catch { /* none */ } });
  await page.goto(`${PAGE}?lang=ja`);
  await expect(page.locator('.gm-co-stepsay').first()).toHaveText(pickerText('de', 'setup.poolsSay')!);
  await expect(page.locator('.gm-co-stepskip')).toHaveText(ja['stronghold:setup.skip']);
  await expect(page.locator('.gm-co-head h1')).toHaveText(ja['stronghold:page.title']);
});
