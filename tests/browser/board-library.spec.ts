import { expect, test, type Page } from '@playwright/test';
import { defaultChart } from '@/lib/tier-list/chart';
import { encodeChart } from '@/lib/tier-list/chartShare';
import { encodeTierList } from '@/lib/tier-list/share';
import { defaultTierList } from '@/lib/tier-list/state';
import { readOnly } from './census-routes';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await readOnly(page);
  await page.route('**/api/cloud-account', route => route.fulfill({ status: 401, json: { providers: ['google'] } }));
});

for (const game of ['Arknights', 'Endfield']) {
  const path = game === 'Arknights' ? '/polls' : '/endfield';
  const account = game === 'Arknights' ? '/account' : '/endfield/account';
  for (const theme of ['dark', 'light']) {
    test(`${game} named boards protect drafts in the makers and profile (${theme})`, async ({ page }, info) => {
      test.slow();
      if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      const capture = async (step: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
        if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/${game}-${theme}-${info.project.name}-${step}.png` });
      };
      const library = button(page, 'Save / open');
      const name = page.getByPlaceholder('Copy name');
      const title = page.getByPlaceholder('Name your tier list');
      await page.goto(path + '/tier-list');
      await title.fill('Favourite operators');
      await title.evaluate(element => element.scrollIntoView({ block: 'start' }));
      await capture('tier');
      await library.click();
      await expect(name).toHaveValue('Favourite operators');
      await button(page, 'Save copy').click();
      const open = button(page, 'Open Favourite operators');
      await expect(open).toBeVisible();
      await name.fill('favourite operators');
      await button(page, 'Save copy').click();
      await expect(page.locator('main').getByRole('alert')).toContainText('That name is taken');
      await page.keyboard.press('Escape');
      await expect(library).toBeFocused();

      await title.fill('Second draft');
      await library.click();
      await open.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await expect(open).toBeFocused();
      await button(page, 'Update Favourite operators').click();
      await button(page, 'Update').click();
      const longName = 'Draft' + 'X'.repeat(55);
      await name.fill(longName);
      await button(page, 'Save copy').click();
      await expect(button(page, 'Open ' + longName)).toBeVisible();
      const dialogOverflow = () => page.locator('dialog[open] .account-dialog-body').evaluateAll(nodes => Math.max(...nodes.map(node => node.scrollWidth - node.clientWidth)));
      expect(await dialogOverflow()).toBeLessThanOrEqual(1);
      await capture('library');
      await page.keyboard.press('Escape');
      await title.fill('Third draft');
      await library.click();
      await open.click();
      await button(page, 'Open').click();
      await expect(title).toHaveValue('Second draft');
      await page.goto(path + '/chart-maker');
      await page.getByPlaceholder('Name your chart').fill('Grid title');
      await button(page, 'Bingo').click();
      await page.getByPlaceholder('Bingo title').fill('Predictions');
      await library.click();
      await button(page, 'Save copy').click();
      await expect(button(page, 'Open Predictions')).toBeVisible();
      await page.keyboard.press('Escape');
      await button(page, 'Axes').click();
      await page.getByPlaceholder('Name your chart').fill('Latest chart');

      await page.goto(account);
      const heading = page.getByRole('heading', { name: 'My ' + game + ' boards' });
      await expect(heading).toBeVisible();
      await expect(page.locator(`main a[href="${path}/tier-list"]`)).toContainText('Second draft');
      await expect(page.locator(`main a[href="${path}/chart-maker"]`)).toContainText('Latest chart');
      await heading.evaluate(element => element.scrollIntoView({ block: 'start' }));
      await capture('profile');
      await button(page, 'Delete ' + longName).click();
      expect(await dialogOverflow()).toBeLessThanOrEqual(1);
      await button(page, 'Delete').click();
      await expect(button(page, 'Open ' + longName)).toHaveCount(0);
      await capture('deleted');
      await expect(open).toBeVisible();
      await button(page, 'Open Predictions').click();
      await button(page, 'Cancel').click();
      await expect(page.locator(`main a[href="${path}/chart-maker"]`)).toContainText('Latest chart');
      await button(page, 'Open Predictions').click();
      await button(page, 'Open').click();
      await expect(page.getByPlaceholder('Bingo title')).toHaveValue('Predictions');
      await button(page, 'Grid').click();
      await expect(page.getByPlaceholder('Name your chart')).toHaveValue('Grid title');
      await library.click();
      await page.getByRole('link', { name: 'Log in to sync across devices' }).click();
      await expect(page.getByRole('dialog').getByRole('button', { name: /Google/ })).toBeVisible();
    });
  }
}

test('shared boards remain available if keeping a copy fails', async ({ page }) => {
  const tier = await encodeTierList({ ...defaultTierList(), title: 'Shared list' });
  const chart = await encodeChart({ ...defaultChart(), title: 'Shared chart' });
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'arkpedia:tier-list:v1' || key === 'arkpedia:chart-maker:v1') throw new DOMException('Blocked', 'QuotaExceededError');
      write.call(this, key, value);
    };
  });
  for (const url of ['/polls/tier-list#list=' + tier, '/polls/chart-maker#chart=' + chart]) {
    await page.goto(url);
    const keep = button(page, 'Keep as mine');
    await expect(keep).toBeVisible();
    await expect(button(page, 'Save / open')).toHaveCount(0);
    page.once('dialog', dialog => dialog.accept());
    await keep.click();
    await expect(page.locator('main').getByRole('alert')).toContainText('Could not save this copy');
    await expect(keep).toBeVisible();
    expect(page.url()).toContain(url);
  }
});
