import { expect, test } from '@playwright/test';
import { PLANNER_PLAN, plannerExperimental } from './census-routes';

for (const theme of ['dark', 'light']) {
  test(`Your Plan saves the order chosen by drag, keyboard and tap (${theme})`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.goto('/operator-planner');
    await plannerExperimental(page, { ...PLANNER_PLAN, theme });
    const list = page.locator('.plan-rows');
    const names = list.locator('.plan-who b');
    const grip = (name: string) => list.getByRole('button', { name: `Reorder ${name}`, exact: true });
    await expect(names).toHaveText(['Surtr', 'SilverAsh', 'Texas', 'Eyjafjalla']);
    const check = list.getByRole('checkbox', { name: 'Include Surtr in material totals' });
    await check.uncheck();

    await grip('Surtr').evaluate(el => el.scrollIntoView({ block: 'center' }));
    const center = (el: Element) => {
      const rect = el.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    };
    const start = await grip('Surtr').evaluate(center);
    const drop = await grip('SilverAsh').evaluate(center);
    if (info.project.name === 'mobile') {
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [drop] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    } else {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(drop.x, drop.y, { steps: 6 });
      await page.mouse.up();
    }
    await expect(names).toHaveText(['SilverAsh', 'Surtr', 'Texas', 'Eyjafjalla']);
    await expect(check).not.toBeChecked();
    await grip('Surtr').press('ArrowDown');
    await expect(names).toHaveText(['SilverAsh', 'Texas', 'Surtr', 'Eyjafjalla']);
    await expect(grip('Surtr')).toBeFocused();
    await grip('Eyjafjalla').click();
    await page.keyboard.press('Escape');
    await expect(grip('Eyjafjalla')).toHaveAttribute('aria-pressed', 'false');
    await grip('Eyjafjalla').click();
    await list.getByRole('button', { name: 'Move Eyjafjalla to position 1' }).click();
    const saved = ['Eyjafjalla', 'SilverAsh', 'Texas', 'Surtr'];
    await expect(names).toHaveText(saved);
    await page.reload();
    await page.getByRole('tab', { name: 'Experimental', exact: true }).click();
    await expect(names).toHaveText(saved);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
    await list.scrollIntoViewIfNeeded();
    await list.screenshot({ path: info.outputPath(`sorted-plan-${theme}.png`) });
    const first = list.locator('.plan-row').first();
    for (const action of ['Edit', 'Build']) {
      await first.getByRole('button', { name: action, exact: true }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: 'Eyjafjalla' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    }
    for (const name of saved.slice(1)) {
      await list.getByRole('button', { name: `Drop ${name} from the plan` }).click();
    }
    await expect(names).toHaveText(['Eyjafjalla']);
    await expect(list.locator('.plan-grip')).toHaveCount(0);
    await list.getByRole('button', { name: 'Drop Eyjafjalla from the plan' }).click();
    await expect(page.getByText(/^Nothing here yet/)).toBeVisible();
  });
}
