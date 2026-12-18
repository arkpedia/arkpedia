import { expect, test } from '@playwright/test';
import { readOnly } from './census-routes';
import roster from '../../data/endfield-tier-list.json';

for (const account of [false, true]) {
  test(`Endfield portraits follow the ${account ? 'signed-in profile' : 'guest browser'} between editions`, async ({ page }, info) => {
    await readOnly(page);
    const profile = { username: 'Doctor#1234', avatarId: null as string | null, friendTag: null, friendServer: null };
    await page.route('**/api/cloud-account', route => account ? route.fulfill({ json: {
      user: { id: 'doctor' }, profile, linkedProviders: ['google'], linkedAccounts: [{ id: 'google-id', providerId: 'google' }],
      syncReviewed: true, revision: 0, archiveRevision: 0, gameSync: false, personalSync: false, historySync: false,
      paused: true, archives: [], data: {}, providers: ['google'],
    } }) : route.fulfill({ status: 503, json: { unavailable: true } }));
    await page.route('**/api/account-profile**', route => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: { available: true } });
      expect(request.method()).toBe('PATCH');
      expect(request.postDataJSON().owner).toBe('doctor');
      profile.avatarId = request.postDataJSON().avatarId;
      return route.fulfill({ json: { profile } });
    });
    await page.addInitScript(theme => localStorage.setItem('theme', theme), account ? 'dark' : 'light');
    const settings = page.getByRole('dialog', { name: 'Account settings', exact: true });
    const category = settings.getByRole('combobox', { name: 'Icon category' });
    const open = async (prefix: string) => {
      await page.goto(prefix + '/account?settings=profile');
      if (account) await settings.getByRole('tab', { name: 'Profile picture', exact: true }).click();
      await expect(settings.locator('.avatar-choice').first()).toBeVisible();
      await expect(category).toHaveText(prefix ? 'Endfield' : 'Operators');
      if (!prefix) {
        await category.click();
        await page.getByRole('option', { name: 'Endfield', exact: true }).click();
      }
      await expect(settings.locator('.avatar-choice')).toHaveCount(Math.min(60, roster.operators.length));
      expect(await settings.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    };

    await open(account ? '/endfield' : '');
    const name = account ? 'Zhuang Fangyi' : 'Endministrator (Female)';
    const icon = settings.getByRole('button', { name, exact: true });
    await expect(icon.locator('img')).toHaveCSS('object-fit', 'cover');
    if (process.env.ARKPEDIA_QA_CAPTURE) {
      await settings.locator('.avatar-choice img').evaluateAll(images => Promise.all(images.map(img => (img as HTMLImageElement).decode())));
      await page.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/ef-avatar-${account ? 'account' : 'guest'}-${info.project.name}.png`, scale: 'css', animations: 'disabled' });
    }
    await settings.getByRole('searchbox', { name: 'Search profile icons' }).fill(name.toLowerCase());
    await icon.click();
    await expect(icon).toHaveAttribute('aria-pressed', 'true');
    await expect(settings.getByRole('status')).toHaveText(account ? 'Profile picture saved to your account.' : 'Profile picture saved in this browser.');
    const id = 'endfield/operators/' + name + '.webp';
    expect(profile.avatarId).toBe(account ? id : null);
    expect(await page.evaluate(() => localStorage.getItem('arkpedia:profile-avatar-v1'))).toBe(account ? null : id);

    await open(account ? '' : '/endfield');
    await expect(icon).toHaveAttribute('aria-pressed', 'true');
    await expect(settings.locator('.account-profile-summary img')).toHaveCSS('object-fit', 'cover');
    await page.keyboard.press('Escape');
    const header = page.locator('.profile-avatar-trigger:visible img');
    await expect(header).toHaveCSS('object-fit', 'cover');
    expect(decodeURIComponent(await header.getAttribute('src') ?? '')).toContain(id);
  });
}

test('an older catalogue falls back to Arknights icons and cannot restore an unlisted portrait', async ({ page }) => {
  await readOnly(page);
  await page.route('**/api/cloud-account', route => route.fulfill({ status: 503, json: { unavailable: true } }));
  await page.route('**/profile-avatars.json', route => route.fulfill({ json: {
    version: 1, icons: ['six-star-icons/Suzuran - Base.webp'], facilities: {},
  } }));
  await page.addInitScript(() => localStorage.setItem('arkpedia:profile-avatar-v1', 'endfield/operators/Unknown.webp'));
  await page.goto('/endfield/account?settings=profile');
  const settings = page.getByRole('dialog', { name: 'Account settings', exact: true });
  await expect(settings.getByRole('button', { name: 'Suzuran - Base' })).toBeVisible();
  await expect(settings.locator('.account-profile-summary img')).toHaveCount(0);
  await settings.getByRole('combobox', { name: 'Icon category' }).click();
  await expect(page.getByRole('option', { name: 'Operators', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Endfield', exact: true })).toHaveCount(0);
});
