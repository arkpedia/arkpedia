import { expect, test } from '@playwright/test';
import { defaultTierList } from '../../lib/tier-list/state';
import { ENDFIELD_PREVIEWS, SKILL_KINDS, type EndfieldDetails } from '../../lib/tier-list/endfieldPreview';
import { readOnly } from './census-routes';

const male = 'ef:op:chr_0002_endminm', female = 'ef:op:chr_0003_endminf';
const fixture = (name: string): EndfieldDetails => ({
  profession: 'Guard', element: 'Physical',
  stats: { level: 90, hp: 5495, atk: 319, strength: 123.704, agility: 140.85, intellect: 96.96, will: 107.16 },
  skills: SKILL_KINDS.map(kind => ({ id: name + kind, kind, level: 1, name: name + ' ' + kind, description: 'Test effect: ' + kind })),
});

test('Endfield previews load on demand, retry and cycle ranked operators separately from their pool', async ({ page, isMobile }) => {
  await readOnly(page);
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  const state = defaultTierList();
  state.kinds = ['efOperators'];
  state.rows[0].items = [male];
  state.rows[1].items = [female];
  await page.addInitScript(data => localStorage.setItem('arkpedia:tier-list:v1', JSON.stringify(data)), state);
  // Older pinned sources can have the portraits but no combat records yet.
  let requests = 0;
  await page.route('**' + ENDFIELD_PREVIEWS, route => ++requests === 1
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { [male]: fixture('First'), [female]: fixture('Second') } }));
  await page.goto('/polls/tier-list');
  const rows = page.locator('[data-row] [data-kind="efOperators"]');
  const dialog = page.getByRole('dialog');
  await expect(rows).toHaveCount(2);
  expect(requests).toBe(0);
  await rows.first().press('Enter');
  // A local 503 isn't a transient raw GitHub 404. Offer one deliberate retry.
  const retry = dialog.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  expect(requests).toBe(1);
  await retry.click();
  await expect(dialog.locator('dd')).toHaveText(['5,495', '319', '123.7', '140.85', '96.96', '107.16']);
  await expect(dialog.getByRole('tab')).toHaveCount(4);
  const tabs = dialog.getByRole('tablist');
  expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const panel = dialog.getByRole('tabpanel');
  await dialog.getByRole('tab', { name: 'Combo Skill' }).press('ArrowRight');
  await expect(panel).toContainText('First ultimate');
  await expect(panel).toContainText('Test effect: ultimate');
  await panel.press('ArrowRight');
  await expect(panel).toContainText('Second basic');
  await page.keyboard.press('ArrowRight');
  await expect(panel).toContainText('First basic');
  await page.keyboard.press('ArrowLeft');
  await expect(panel).toContainText('Second basic');
  await page.keyboard.press('Escape');
  await expect(rows.first()).toBeFocused();

  const pool = page.locator('[data-pool-list] [data-kind="efOperators"]');
  await pool.first().press('Enter');
  await expect(dialog.getByRole('status')).toHaveText('Operator details are unavailable.');
  const first = await dialog.locator('h2').textContent();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('h2')).not.toHaveText(first!);
  await expect(dialog.getByRole('status')).toHaveText('Operator details are unavailable.');
  await expect(panel).toHaveCount(0);
  expect(requests).toBe(2);
  await page.keyboard.press('Escape');
  await expect(pool.first()).toBeFocused();
});
