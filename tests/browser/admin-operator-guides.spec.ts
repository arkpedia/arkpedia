import { expect, test } from '@playwright/test';
import type { GuideDocument, GuideField, GuideRosterRow } from '../../lib/dashboard/operatorGuide';
import { expectAdminView, openAdmin } from './admin-shell';

const roster: GuideRosterRow[] = [
  { name: 'Surtr', rarity: 6, class: 'Guard' },
  { name: 'Amiya', rarity: 5, class: 'Caster', edited: 2 },
  { name: 'Kroos', rarity: 3, class: 'Sniper' },
];
const skill = (index: number, name: string, text: string): GuideField => ({
  key: `s${index}`, title: `Skill ${index} · ${name}`, icon: null,
  skill: { name, description: `${name} description.`, spCost: 5, initialSp: 0, duration: 20, recoveryType: 'Auto Recovery', activationType: 'Manual' },
  source: { kind: 'mastery', entries: text ? [{ mastery: 'm3', priority: 'main', order: '1st', explanation: text }] : [] },
  value: { kind: 'mastery', entries: text ? [{ mastery: 'm3', priority: 'main', order: '1st', explanation: text }] : [] },
  revision: 0, customized: false,
});
const guide = (): GuideDocument => ({
  name: 'Surtr', operator: { rarity: 6, class: 'Guard', branch: 'Arts Fighter', faction: 'Rhodes Island' },
  fields: [skill(1, 'Laevatain', ''), skill(3, 'Twilight', 'The classic skill.')],
});

for (const theme of ['dark', 'light']) {
  test(`Operator guides: pick, edit, confirm and publish with a notification (${theme})`, async ({ page }) => {
    const doc = guide();
    const published: unknown[] = [];
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
    await page.route('**/api/dashboard/operator-guides*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.searchParams.get('view') === 'roster') return route.fulfill({ json: roster });
      if (request.method() === 'GET') return route.fulfill({ json: doc });
      const body = request.postDataJSON() as { key: string; revision: number; value: GuideField['value'] | null };
      published.push(body);
      const field = doc.fields.find(row => row.key === body.key)!;
      Object.assign(field, { value: body.value ?? field.source, revision: body.revision + 1, customized: body.value !== null });
      return route.fulfill({ json: { refreshed: true, ...field } });
    });
    await openAdmin(page, '?tab=guides', '/polls');
    await expectAdminView(page, 'Operator guides');
    const view = page.getByRole('region', { name: 'Operator guides', exact: true });

    // The picker is a grid of faces, narrowed by search, rarity and class.
    const faces = view.getByRole('list', { name: 'Operators' }).getByRole('button');
    await expect(faces).toHaveCount(3);
    await view.getByRole('group', { name: 'Class' }).getByRole('button', { name: 'Caster' }).click();
    await expect(faces).toHaveText(['Amiya']);
    await view.getByRole('group', { name: 'Class' }).getByRole('button', { name: 'Caster' }).click();
    // An operator whose skills carry an edit is marked, for every editor, and can be listed alone.
    await expect(faces.filter({ hasText: 'Amiya' })).toHaveAccessibleDescription('2 edited skills');
    await expect(faces.filter({ hasText: 'Surtr' })).toHaveAccessibleDescription('');
    const editedOnly = view.getByRole('checkbox', { name: 'Edited only (1)' });
    await editedOnly.check();
    await expect(faces).toHaveText(['Amiya']);
    await editedOnly.uncheck();
    await view.getByRole('searchbox', { name: 'Search operators' }).fill('sur');
    await expect(faces).toHaveText(['Surtr']);
    await faces.first().click();
    await expect(view.getByRole('heading', { name: 'Surtr' })).toBeVisible();

    // Each skill is a card; the first one opens. Nothing to publish yet.
    const first = view.getByRole('button', { name: 'Skill 1 · Laevatain' });
    const third = view.getByRole('button', { name: 'Skill 3 · Twilight' });
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    const form = view.getByRole('form', { name: 'Skill 1 · Laevatain' });
    const publish = form.getByRole('button', { name: 'Publish changes' });
    await expect(publish).toBeDisabled();
    await expect(form.getByText('Laevatain description.')).toBeVisible();

    // Editing changes what the save bar says, never where its buttons are.
    await form.getByRole('button', { name: 'Add recommendation' }).click();
    const explanation = form.getByRole('textbox', { name: 'Explanation' });
    await explanation.scrollIntoViewIfNeeded();
    const place = async () => {
      const box = (await publish.boundingBox())!;
      return { x: Math.round(box.x), width: Math.round(box.width), height: Math.round(box.height) };
    };
    const before = await place();
    await explanation.fill('Her burst for bosses.');
    await expect(publish).toBeEnabled();
    await expect(form.locator('strong', { hasText: 'Unpublished edits' })).toBeVisible();
    expect(await place()).toEqual(before);
    // The reader's view of the draft, beside the form.
    const preview = view.getByRole('complementary', { name: 'On the operator page' });
    await expect(preview.getByText('Her burst for bosses.')).toBeVisible();
    await expect(preview.getByText('The classic skill.')).toBeVisible();

    // Leaving a skill with unpublished edits asks first, in the site's own dialog.
    await third.click();
    const dialog = page.getByRole('dialog', { name: 'Discard unpublished edits?' });
    await expect(dialog.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toBeHidden();
    await expect(explanation).toHaveValue('Her burst for bosses.');

    // Publishing says so three ways: the bar, a notification, and the bell's list.
    // The bar's green wash is counted, since it is gone again within a second.
    await page.evaluate(() => {
      const counter = window as unknown as { washes: number };
      counter.washes = 0;
      new MutationObserver(records => {
        counter.washes += records.filter(record => (record.target as Element).hasAttribute('data-admin-wash')).length;
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-admin-wash'] });
    });
    const washes = () => page.evaluate(() => (window as unknown as { washes: number }).washes);
    await publish.click();
    await expect(form.locator('strong', { hasText: 'Published' })).toBeVisible();
    expect(published).toEqual([{ key: 's1', revision: 0, source: { kind: 'mastery', entries: [] },
      value: { kind: 'mastery', entries: [{ mastery: 'm3', priority: 'main', order: null, explanation: 'Her burst for bosses.' }] } }]);
    const toast = page.getByRole('region', { name: 'Notifications' });
    await expect(toast.getByText('Published to Surtr’s page')).toBeVisible();
    // Its entrance ends fully drawn (a fade that stalls would still count as visible).
    await expect(page.locator('[data-admin-toast]')).toHaveCSS('opacity', '1');
    // The wash played once and its hook came off: left on, it would replay each time the view is shown again.
    await expect(page.locator('[data-admin-save-bar]')).not.toHaveAttribute('data-admin-wash');
    expect(await washes()).toBe(1);
    await expect(toast.getByRole('link', { name: 'View live' })).toHaveAttribute('href', /\/operators\/Surtr/);
    await expect(first.getByText('Edited')).toBeVisible();
    // The picker's mark follows the server's answer.
    await expect(faces.filter({ hasText: 'Surtr' })).toHaveAccessibleDescription('1 edited skill');
    await expect(view.getByRole('checkbox', { name: 'Edited only (2)' })).toBeEnabled();
    // The recents row marks it too: in an unfiltered picker that row may be all that shows of it.
    await view.getByRole('searchbox', { name: 'Search operators' }).fill('');
    await expect(view.getByRole('button', { name: 'Surtr, recently opened' })).toHaveAccessibleDescription('1 edited skill');
    // A second publish is marked like the first.
    await explanation.fill('Her burst for bosses and elites.');
    await publish.click();
    await expect(form.locator('strong', { hasText: 'Published' })).toBeVisible();
    await expect.poll(washes).toBe(2);

    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByRole('dialog', { name: 'Recent notifications' }).getByText('Published to Surtr’s page')).toHaveCount(2);
    await page.keyboard.press('Escape');

    // A row action is an icon whose name shows on hover and on keyboard focus.
    const removeAction = form.getByRole('button', { name: 'Remove recommendation 1' });
    await removeAction.focus();
    await expect.poll(() => removeAction.evaluate(element => { const tip = getComputedStyle(element, '::after'); return `${tip.content} ${tip.opacity}`; })).toBe('"Remove recommendation 1" 1');

    // Removing a filled recommendation asks; an agreed removal can be published.
    await removeAction.click();
    const remove = page.getByRole('dialog', { name: 'Remove recommendation 1?' });
    await remove.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(explanation).toHaveCount(0);
    await expect(publish).toBeEnabled();

    // Discarding on the way to another skill opens it clean.
    await third.click();
    await page.getByRole('dialog', { name: 'Discard unpublished edits?' }).getByRole('button', { name: 'Discard edits' }).click();
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    await expect(view.getByRole('form', { name: 'Skill 3 · Twilight' }).getByRole('textbox', { name: 'Explanation' })).toHaveValue('The classic skill.');
  });
}

test('Operator guides: a failed publish keeps the draft and says why', async ({ page }) => {
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/operator-guides*', route => {
    const request = route.request();
    if (new URL(request.url()).searchParams.get('view') === 'roster') return route.fulfill({ json: roster });
    if (request.method() === 'GET') return route.fulfill({ json: guide() });
    return route.fulfill({ status: 409, json: { error: 'This guide changed. Reload the guide before publishing.' } });
  });
  await openAdmin(page, '?tab=guides', '/polls');
  const view = page.getByRole('region', { name: 'Operator guides', exact: true });
  await view.getByRole('list', { name: 'Operators' }).getByRole('button', { name: 'Surtr' }).click();
  await view.getByRole('button', { name: 'Skill 3 · Twilight' }).click();
  const form = view.getByRole('form', { name: 'Skill 3 · Twilight' });
  await form.getByRole('textbox', { name: 'Explanation' }).fill('Changed.');
  await form.getByRole('button', { name: 'Publish changes' }).click();
  await expect(form.getByRole('alert')).toContainText('This guide changed.');
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText('Surtr: not published')).toBeVisible();
  await expect(form.getByRole('textbox', { name: 'Explanation' })).toHaveValue('Changed.');
  await expect(form.getByRole('button', { name: 'Publish changes' })).toBeEnabled();
});
