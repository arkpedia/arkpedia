import { expect, test } from '@playwright/test';
import { readOnly } from './census-routes';

const editions = [
  {
    title: 'Search Arkpedia', path: '/schedule', query: 'Amiya',
    links: [['Operators', '/operators'], ['Skins', '/skins'], ['Schedule', '/schedule'], ['Pull Planner', '/pull-planner']],
  },
  {
    title: 'Search Endfield', path: '/endfield/operators', query: 'Ardelia',
    links: [['Operators', '/endfield/operators'], ['Weapons', '/endfield/weapons'], ['Calendar', '/endfield/calendar'], ['Gacha simulator', '/endfield/gacha-simulator']],
  },
] as const;

for (const { title, path, query, links } of editions) {
  for (const theme of ['dark', 'light']) {
    test(`${title} quick links and keyboard controls (${theme})`, async ({ page, isMobile }) => {
      await readOnly(page);
      await page.addInitScript(value => localStorage.setItem('theme', value), theme);
      await page.goto(path);
      const trigger = page.getByRole('button', { name: title, exact: true }).filter({ visible: true });
      await trigger.click();
      const panel = page.getByRole('dialog', { name: title });
      const field = panel.getByRole('combobox');
      const choices = panel.getByRole('link');
      const cancel = panel.getByRole('button', { name: /Close search|Cancel/ });
      await expect(field).toBeFocused();
      await expect(choices).toHaveText(links.map(([label]) => label));
      const geometry = await choices.evaluateAll(items => items.map(el => ({
        top: el.getBoundingClientRect().top, fits: el.scrollWidth <= el.clientWidth + 1, href: el.getAttribute('href'),
      })));
      expect(geometry.map(row => row.href)).toEqual(links.map(([, href]) => href));
      expect(geometry.every(row => row.fits)).toBe(true);
      expect(new Set(geometry.map(row => row.top)).size).toBe(isMobile ? 2 : 1);
      if (process.env.ARKPEDIA_QA_CAPTURE) await panel.screenshot({
        animations: 'disabled', scale: 'css', path: `${process.env.ARKPEDIA_QA_CAPTURE}/${query}-${theme}-${page.viewportSize()?.width}.png`,
      });
      await field.press('Shift+Tab');
      await expect(choices.last()).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(field).toBeFocused();
      if (isMobile) {
        await field.press('Tab');
        await expect(cancel).toBeFocused();
      }
      for (const link of await choices.all()) {
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
      }
      await page.keyboard.press('Tab');
      await expect(field).toBeFocused();
      await field.fill(query);
      await expect(choices).toHaveCount(0);
      await field.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
      await expect(field).toHaveValue(query);
      await field.press('Tab');
      const clear = panel.getByRole('button', { name: /^Clear search/i });
      await expect(clear).toBeFocused();
      await clear.press('Enter');
      await expect(field).toBeFocused();
      await expect(choices).toHaveCount(4);
      await field.press('Shift+Tab');
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await trigger.click();
      const current = choices.nth(links.findIndex(([, href]) => href === path));
      if (theme === 'dark') await current.press('Enter');
      else await current.click();
      await expect(panel).toHaveCount(0);
      await expect(page).toHaveURL(path);
      await trigger.click();
      await choices.nth(1).press('Enter');
      await expect(page).toHaveURL(links[1][1]);
      await expect(panel).toHaveCount(0);
    });
  }
}

test('search shortcuts follow menu titles and unlisted pages', async ({ page }) => {
  await page.route('**/api/page-visibility', route => route.fulfill({ json: {
    listed: [], unlisted: ['/skins'], refreshAfterMs: 60_000,
    navigation: { groups: [], items: [{ href: '/operators', label: 'Operator directory', group: 'database' }] },
  } }));
  await page.goto('/schedule');
  await page.getByRole('button', { name: 'Search Arkpedia' }).click();
  await expect(page.getByRole('dialog', { name: 'Search Arkpedia' }).getByRole('link'))
    .toHaveText(['Operator directory', 'Schedule', 'Pull Planner']);
});
