import { expect, test, type Page } from '@playwright/test';

const stronghold = '/game-modes/stronghold-protocol';
const boss = 'samivilinn_the_resolution_of_the_very_north_enemy_9033_acdeer';
const englishBoss = "'Samivilinn,' the Resolution of the Very North";
const japaneseBoss = '「サーミの意志」';
const enemy = 'sarkaz_greatswordsman_leader';
const japaneseEnemy = 'サルカズ大剣隊長';

async function japanese(page: Page) {
  // Names verified against the JP enemy handbook by game ID. Return a partial file
  // to exercise English fallback for the other creatures in the same panel.
  await page.route(url => url.pathname.endsWith('/official-names-ja-records.json'), route =>
    route.fulfill({ json: { version: 1, lang: 'ja', enemies: { [boss]: japaneseBoss, [enemy]: japaneseEnemy }, stages: {} } }),
  );
}

test('Stronghold names use the matching handbook record and leave unknown names in English', async ({ page }) => {
  await japanese(page);
  await page.goto(`${stronghold}?lang=ja`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await page.locator('#gm-section-tab-enemies').click();
  const name = page.locator('.gm-rowname').filter({ hasText: japaneseBoss });
  await expect(name).toHaveAttribute('lang', 'ja');
  const bossRequest = page.waitForRequest(url => url.url().includes(`/enemy-detail/${boss}.json`));
  await name.click();
  await bossRequest;
  await expect(page.getByRole('dialog', { name: japaneseBoss, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('.gm-pool').first().click();
  const creature = page.getByRole('button', { name: `${japaneseEnemy}, S2` });
  await expect(creature).toHaveAttribute('title', `S2 · ${japaneseEnemy}`);
  await expect(creature).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('button', { name: 'Sarkaz Swordsman, S7' })).toBeVisible();
  const enemyRequest = page.waitForRequest(url => url.url().includes(`/enemy-detail/${enemy}.json`));
  await creature.click();
  await enemyRequest;
  await expect(page.getByRole('dialog', { name: japaneseEnemy, exact: true })).toBeVisible();
});

test('the companion prints the official boss name and saves the existing English key', async ({ page }) => {
  await japanese(page);
  await page.goto(`${stronghold}/stronghold-companion?lang=ja`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  const option = page.locator('.gm-co-bosses').getByRole('button', { name: new RegExp(japaneseBoss) });
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.gm-co-substep em').filter({ hasText: japaneseBoss })).toHaveAttribute('lang', 'ja');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('gm-co-run') ?? '{}').boss)).toBe(englishBoss);
});
