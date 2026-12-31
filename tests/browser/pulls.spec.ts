import { expect, test } from '@playwright/test';

test.describe('pull planner integration', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pull-planner");
    await expect(page.getByRole('heading', { name: 'Pull Planner' })).toBeVisible();
  });

  // Whatever the planner offers today, never a banner by name: it leaves out banners that have
  // ended, and naming Rage of The Many failed every Check from the day it ended (2026-10-01).
  test('adds several banners without closing the picker and loads shared operator art', async ({ page }) => {
    const add = page.getByRole('button', { name: '+ Add banner' });
    await expect(add).toHaveAttribute('aria-haspopup', 'dialog');
    await add.click();
    // The picker opens in the page's pop-up frame (components/account/ImportDialog), as Income does.
    const dialog = page.getByRole('dialog', { name: 'Add banner' });
    await expect(dialog).toBeVisible();
    const choices = dialog.getByRole('button', { name: /^Add / });
    await expect(choices.first()).toBeVisible();
    expect(await choices.count(), 'more than one banner to add').toBeGreaterThan(1);
    const withArt = choices.filter({ has: page.locator('img') }).first();
    await expect(withArt.locator('img').first()).toHaveJSProperty('complete', true);
    const first = choices.first();
    const label = (await first.getAttribute('aria-label'))!.replace(/^Add /, '');
    await first.click();

    await expect(dialog, 'adding a banner leaves the picker open').toBeVisible();
    await expect(dialog.getByRole('button', { name: `Added ${label}`, exact: true })).toBeDisabled();
    await expect(choices.first(), 'the next banner can still be added').toBeEnabled();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Your banners 1/ })).toBeVisible();
  });

  test('fits the viewport without horizontal page overflow', async ({ page }) => {
    await page.getByRole('button', { name: '+ Add banner' }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('schedule deep links add the requested banner', async ({ page }) => {
    // A link the schedule draws today (its "Plan" button on an event's row), followed.
    await page.goto('/schedule');
    const link = page.locator('a.events-row-plan[href*="/pull-planner?banner="]').first();
    await expect(link, 'the schedule links an upcoming banner to the planner').toBeAttached();
    const href = (await link.getAttribute('href'))!;
    const banner = new URL(href, 'http://localhost').searchParams.get('banner')!;
    await page.goto(href);
    await expect(page.getByRole('heading', { name: /Your banners 1/ })).toBeVisible();
    await expect(page.getByRole('button', { name: `Edit ${banner}`, exact: true })).toBeVisible();
  });
});

/*
 * Past events is one framed control, "PAST EVENTS  [ ] Include  +" (the maintainer,
 * 2026-09-27: "put the include checkbox inside the 'Past events' dropdown menu thing, but
 * in the actual dropdown menu button not as an element in the dropdown"). It was a
 * trigger with the checkbox beside it, outside its frame, and a second copy beside the
 * panel's heading for phones, hidden at every width. The disclosure button is the frame:
 * it paints the box like Income and Skin wishlist, and is the hit area
 * everywhere but the setting. The checkbox is its sibling laid over it, never inside it
 * (a <button> may not hold an input, and the accessibility tree flattens one that does).
 * Box edges only: nothing here reads a text width.
 */
test.describe('the Past events frame holds its Include setting', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/pull-planner");
    await expect(page.getByRole('heading', { name: 'Pull Planner' })).toBeVisible();
  });

  const parts = (page: import('@playwright/test').Page) => page.evaluate(() => {
    const button = document.getElementById('tab-past')!;
    const frame = button.parentElement!;
    const box = frame.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    const label = box?.closest('label') ?? null;
    const rect = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
    const spans = Array.from(button.children);
    return {
      inButton: button.querySelectorAll('input, label').length,
      labelIsSibling: !!label && label.parentElement === frame && !button.contains(label),
      labelClass: label?.className ?? '',
      boxName: box?.getAttribute('aria-label') ?? null,
      copies: document.querySelectorAll('input[type="checkbox"][aria-label="Include past rewards in forecast"]').length,
      frame: rect(frame), button: rect(button), label: rect(label), box: rect(box),
      text: rect(spans[0] ?? null), sign: rect(spans[spans.length - 1] ?? null),
      siblings: ['tab-income', 'tab-skins'].map((id) => rect(document.getElementById(id))),
    };
  });

  test('its structure, its box and its row', async ({ page }) => {
    const p = await parts(page);
    expect(p.inButton, 'nothing to tick inside the <button>').toBe(0);
    expect(p.labelIsSibling, 'the Include label is the button\'s sibling in the frame').toBe(true);
    expect(p.labelClass).toMatch(/(?:^|\s)check(?:\s|$)/);
    expect(p.boxName).toBe('Include past rewards in forecast');
    expect(p.copies, 'one Include checkbox on the page (the hidden phone copy is gone)').toBe(1);
    const { frame, button, label, box, text, sign, siblings } = p;
    // The button is the frame, and the setting sits inside its box, before its +.
    for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(Math.abs(button![side] - frame![side]), `the button fills the frame (${side})`).toBeLessThanOrEqual(1);
    expect(label!.left).toBeGreaterThanOrEqual(button!.left);
    expect(label!.right).toBeLessThanOrEqual(button!.right);
    expect(label!.top).toBeGreaterThanOrEqual(button!.top - 0.5);
    expect(label!.bottom).toBeLessThanOrEqual(button!.bottom + 0.5);
    expect(text!.right, '"Past events" never runs under the checkbox').toBeLessThanOrEqual(label!.left + 0.5);
    expect(sign!.left, 'the + comes after the checkbox').toBeGreaterThanOrEqual(label!.right - 0.5);
    // One height and one centre line with the two other triggers, and the box on it.
    for (const s of siblings) {
      expect(Math.abs(s!.h - button!.h), `the frame is ${button!.h}px, a sibling trigger ${s!.h}px`).toBeLessThanOrEqual(1);
      if (Math.abs(s!.top - button!.top) < button!.h) expect(Math.abs((s!.top + s!.bottom) / 2 - (button!.top + button!.bottom) / 2), 'one centre line with the trigger beside it').toBeLessThanOrEqual(1);
    }
    expect(Math.abs((box!.top + box!.bottom) / 2 - (button!.top + button!.bottom) / 2), 'the checkbox is on the frame\'s centre line').toBeLessThanOrEqual(1);
  });

  test('a press on the setting ticks it, and anywhere else in the frame opens the popup', async ({ page }) => {
    const box = page.getByRole('checkbox', { name: 'Include past rewards in forecast' });
    const dialog = page.getByRole('dialog', { name: 'Past events' });
    // On phones the forecast comes first. Raw mouse coordinates, unlike a
    // locator click, cannot bring a control below the fold into view.
    const frame = page.locator('#tab-past');
    await frame.scrollIntoViewIfNeeded();
    await expect(frame).toBeInViewport({ ratio: 1 });
    const p = await parts(page);
    const cy = (p.button!.top + p.button!.bottom) / 2;
    const check = async (open: boolean, ticked: boolean) => {
      await expect(dialog).toHaveCount(open ? 1 : 0);
      await expect(box).toBeChecked({ checked: ticked });
    };
    const opens = async (x: number, y: number) => {
      await page.mouse.click(x, y);
      await check(true, false);
      await page.keyboard.press('Escape');
      await check(false, false);
    };
    await check(false, false);
    // The label's text (just past the box and its 8px gap), then the box itself.
    await page.mouse.click(p.box!.right + 12, cy);
    await check(false, true);
    await page.mouse.click((p.box!.left + p.box!.right) / 2, (p.box!.top + p.box!.bottom) / 2);
    await check(false, false);
    // The frame's start, the + at its end, the gap between the label and the +, and the
    // frame's edge above the label: each is the button, and opens the popup.
    await opens(p.button!.left + 6, cy);
    await opens((p.sign!.left + p.sign!.right) / 2, cy);
    await opens((p.label!.right + p.sign!.left) / 2, cy);
    // Halfway between the frame's top and the label's, on a whole pixel (a hit test on a
    // half pixel can round into the label).
    await opens((p.label!.left + p.label!.right) / 2, Math.floor((p.button!.top + p.label!.top) / 2));
  });

  test('the keyboard reaches the button, then the setting, each with a focus ring', async ({ page }) => {
    const button = page.locator('#tab-past');
    const box = page.getByRole('checkbox', { name: 'Include past rewards in forecast' });
    const dialog = page.getByRole('dialog', { name: 'Past events' });
    await page.locator('#tab-income').focus();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    const ring = (el: Element) => { const s = getComputedStyle(el); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; };
    expect(await button.evaluate(ring), 'the button shows the focus ring').toBe(true);
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    // Escape closes it, and focus goes back to the button that opened it.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(box).toBeFocused();
    expect(await box.evaluate(ring), 'the checkbox shows the focus ring').toBe(true);
    await page.keyboard.press('Space');
    await expect(box).toBeChecked();
    await expect(dialog).toHaveCount(0);
  });

  test('the setting is saved', async ({ page }) => {
    const box = page.getByRole('checkbox', { name: 'Include past rewards in forecast' });
    await box.check();
    await page.waitForTimeout(400);
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'Include past rewards in forecast' })).toBeChecked();
  });
});

/* Between the phone's one column and the full row (701-900px) the three triggers take two
 * lines, Income beside Past events and the wishlist under them. Squeezed into one
 * line their labels wrapped to two (46px triggers at 701-760px), and the Past events frame
 * holds the checkbox too. Box edges only: at these widths each trigger has 300px or more. */
test('between a phone and the full row the triggers take two lines, each a control tall', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'window widths, set here');
  for (const width of [760, 860]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/pull-planner");
    await expect(page.locator('#tab-income')).toBeVisible();
    const [income, past, skins] = await page.evaluate(() => ['tab-income', 'tab-past', 'tab-skins'].map((id) => {
      const r = document.getElementById(id)!.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, h: Math.round(r.height * 10) / 10 };
    }));
    expect(Math.abs(income.top - past.top), `${width}: Income beside Past events`).toBeLessThanOrEqual(1);
    expect(skins.top, `${width}: the wishlist on the line under them`).toBeGreaterThanOrEqual(income.bottom);
    for (const [name, b] of [['Income', income], ['Past events', past], ['Skin wishlist', skins]] as const) {
      expect(Math.abs(b.h - 36), `${width}: ${name} is ${b.h}px, not the control height`).toBeLessThanOrEqual(1);
    }
  }
});

/*
 * The banner goal editor stacks its outcome under the goal choices at every width, so the
 * outcome is one stacked block: a hairline above it, no side rule and no indent. Above
 * 1000px it kept the side-by-side column's left rule and 24px indent, a stub of rule
 * beside "Chances per operator"; on a phone the chances disclosure drew a second rule
 * just under the first. Box edges and computed borders only.
 */
test('the goal editor\'s outcome is one stacked block with one rule', async ({ page }) => {
  await page.goto("/pull-planner");
  // A banner still open on Global: the odds table also keeps a banner JP or KR still runs
  // (currentPullPlan), which the deep link adds nothing for once it has closed on Global
  // (Sealed With Time at 11:00Z on 2026-10-28, with the next limited banner weeks off).
  const banner = await page.evaluate(() => {
    const props = (window as unknown as { __NEXT_DATA__: { props: { pageProps: { bannerOdds: Record<string, { type: string }>; scheduledBanners: { name: string; end: string; endAt?: string }[] } } } }).__NEXT_DATA__.props.pageProps;
    const open = props.scheduledBanners.filter((b) => Date.parse(b.endAt ?? `${b.end}T23:59:59Z`) > Date.now());
    return (open.find((b) => props.bannerOdds[b.name]?.type === 'limited') ?? open.find((b) => props.bannerOdds[b.name]) ?? open[0])?.name ?? null;
  });
  expect(banner).toBeTruthy();
  await page.goto(`/pulls?banner=${encodeURIComponent(banner!)}`);
  const editor = page.locator('.pulls-banner-editor').first();
  await expect(editor).toBeVisible();
  const measure = () => editor.evaluate((el) => {
    const outcome = el.querySelector('.pulls-goals-outcome')!;
    const s = getComputedStyle(outcome);
    const ruled = (st: CSSStyleDeclaration, side: string) => parseFloat(st.getPropertyValue(`border-${side}-width`)) > 0 && !/rgba\([^)]*,\s*0\)$|^transparent$/.test(st.getPropertyValue(`border-${side}-color`));
    const inputs = el.querySelector('.pulls-goals-inputs')!.getBoundingClientRect();
    const first = outcome.firstElementChild?.getBoundingClientRect();
    const details = el.querySelector('.pulls-copy-details');
    return {
      side: ruled(s, 'left') || ruled(s, 'right'), top: ruled(s, 'top'),
      indent: first ? Math.round((first.left - inputs.left) * 10) / 10 : null,
      below: outcome.getBoundingClientRect().top >= inputs.bottom - 0.5,
      detailsRule: details ? ruled(getComputedStyle(details), 'top') : false,
    };
  });
  const empty = await measure();
  expect(empty, 'with no goal picked').toMatchObject({ side: false, top: true, below: true });
  expect(Math.abs(empty.indent ?? 99), 'the outcome starts on the choices\' edge').toBeLessThanOrEqual(1);
  await editor.locator('.pulls-operator-option button').first().click();
  await expect(editor.locator('.pulls-copy-details')).toBeVisible({ timeout: 15000 });
  const picked = await measure();
  expect(picked, 'with a goal picked').toMatchObject({ side: false, top: true, below: true, detailsRule: false });
});

/* The Pull Planner's skin section and the Skin Planner are one plan (lib/skins/skinPlan): an
 * outfit planned in one is planned in the other (the maintainer's request, 2026-10-01). */
test('an outfit planned in the Pull Planner is planned on the Skin Planner', async ({ page }) => {
  await page.goto("/pull-planner");
  await page.getByRole('button', { name: /Skin wishlist/ }).click();
  const card = page.locator('#panel-skins .skin-plan-card-foot').first();
  test.skip(await page.getByText('No shop that sells outfits for Originite Prime is open or listed ahead.').count() > 0, 'no skin shop rotation is listed in this build');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  const label = await card.getAttribute('aria-label');
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/skin-planner');
  await expect(page.locator(`.skin-plan-card-foot[aria-label=${JSON.stringify(label)}]`).first()).toHaveAttribute('aria-pressed', 'true');
  // And back: unplanned there, it is unplanned here.
  await page.locator(`.skin-plan-card-foot[aria-label=${JSON.stringify(label)}]`).first().click();
  await page.goto("/pull-planner");
  await page.getByRole('button', { name: /Skin wishlist/ }).click();
  await expect(page.locator(`#panel-skins .skin-plan-card-foot[aria-label=${JSON.stringify(label)}]`).first()).toHaveAttribute('aria-pressed', 'false');
});

for (const theme of ['dark', 'light']) {
  test(`a renamed wishlist entry keeps one OP reservation and fits the dialog in ${theme} mode`, async ({ page }, testInfo) => {
    const oldKey = 'Mon3tr / Sharpened Blades';
    const key = 'Mon3tr / Sharpened Claws';
    const clock = new Date('2099-11-27T12:00:00Z');
    await page.clock.setFixedTime(clock);
    await page.addInitScript(({ theme, oldKey, key, savedAt }) => {
      localStorage.setItem('theme', theme);
      localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt }));
      const planKey = 'arkpediaSkinPlan';
      if (localStorage.getItem(planKey) === null) localStorage.setItem(planKey, JSON.stringify(theme === 'dark' ? [oldKey] : [oldKey, key]));
    }, { theme, oldKey, key, savedAt: clock.getTime() });
    await page.goto('/pull-planner');
    const wishlist = page.getByRole('button', { name: /Skin wishlist/ });
    await expect(wishlist).toContainText(/1\s+21 OP reserved/);
    await wishlist.click();
    const dialog = page.getByRole('dialog', { name: 'Skin wishlist' });
    await dialog.getByRole('button', { name: 'Shop date unknown' }).click();
    const undated = dialog.getByRole('region', { name: 'Outfits with an unknown shop date' });
    await expect(undated.getByRole('button', { name: /, \d+ OP$/, pressed: false }).first()).toBeVisible();
    await expect(dialog.getByRole('group', { name: 'Order shops by' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Planned only' }).click();
    await dialog.getByRole('searchbox', { name: 'Search outfits' }).fill('mon3tr');
    const cardName = 'Mon3tr — Sharpened Claws, 21 OP';
    await expect(undated.getByRole('button', { name: cardName })).toHaveAttribute('aria-pressed', 'true');
    await expect(undated.getByRole('button', { name: /, \d+ OP$/, pressed: false })).toHaveCount(0);
    await expect(dialog.getByText('Sharpened Blades', { exact: false })).toHaveCount(0);
    await expect(dialog.getByRole('status')).toContainText('To buy21 OP');
    await expect(dialog.getByRole('status')).toContainText('With unknown shop date21 OP');

    const reserve = dialog.locator('summary', { hasText: 'Extra OP reserve' });
    await reserve.focus();
    await page.keyboard.press('Enter');
    const input = dialog.getByRole('textbox', { name: /Extra OP reserve/ });
    await input.fill('5');
    await expect(dialog.getByRole('status')).toContainText('Extra reserve5 OP');
    const bounds = await dialog.locator('.account-dialog-body').evaluate(body => {
      const panel = body.querySelector('.skin-plan-summary')!;
      const right = panel.getBoundingClientRect().right;
      return {
        bodyOverflow: body.scrollWidth - body.clientWidth,
        panelOverflow: Math.max(...[...panel.children].map(child => child.getBoundingClientRect().right - right)),
      };
    });
    expect(bounds.bodyOverflow).toBeLessThanOrEqual(1);
    expect(bounds.panelOverflow).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(wishlist).toBeFocused();
    await expect(wishlist).toContainText(/1\s+26 OP reserved/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('arkpediaSkinPlan'))).toBe(JSON.stringify([key]));

    await page.goto('/skins?wishlist=1&q=Sharpened%20Claws');
    await expect(page.getByText('Sharpened Claws', { exact: true })).toBeVisible();
    if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(page.getByText('1 wishlisted · 21 OP catalogue total', { exact: false })).toBeVisible();
    await page.goto('/skin-planner');
    await page.getByRole('button', { name: 'Planned only' }).click();
    const undatedOnPlanner = page.getByRole('region', { name: 'Outfits with an unknown shop date' });
    const planned = undatedOnPlanner.getByRole('button', { name: cardName });
    await expect(planned).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('complementary', { name: 'Your skin plan' })).toContainText('With unknown shop date21 OP');
    await planned.click();
    await expect(undatedOnPlanner).toHaveCount(0);
    await page.getByRole('button', { name: 'Planned only' }).click();
    const search = page.getByRole('searchbox', { name: 'Search outfits' });
    await search.fill('mon3tr');
    await expect(undatedOnPlanner.getByRole('button', { name: cardName, pressed: false })).toBeVisible();
    await page.getByRole('button', { name: 'Shop date unknown' }).click();
    await search.fill('mlynar');
    await expect(undatedOnPlanner.getByRole('button', { name: 'Młynar — Roar Against The Wilds, 18 OP' })).toBeVisible();
    await search.fill('Sharpened Blades');
    await expect(undatedOnPlanner.getByRole('button', { name: cardName, pressed: false })).toBeVisible();
    await page.goto('/pull-planner');
    await expect(wishlist).toContainText(/0\s+5 OP reserved/);
  });
}

test('Skin Planner artwork opens without changing the plan and returns focus', async ({ page }) => {
  await page.goto('/skin-planner');
  const card = page.locator('.skin-plan-card').first();
  const plan = card.locator('.skin-plan-card-foot');
  const view = card.getByRole('button', { name: /^View .* artwork$/ });
  await expect(plan).toHaveAttribute('aria-pressed', 'false');
  await view.click();
  const gallery = page.getByRole('dialog', { name: /artwork$/ });
  await expect(gallery).toBeVisible();
  await gallery.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(view).toBeFocused();
  await expect(plan).toHaveAttribute('aria-pressed', 'false');
  await plan.click();
  await expect(plan).toHaveAttribute('aria-pressed', 'true');
  await view.click();
  await page.keyboard.press('Escape');
  await expect(gallery).toHaveCount(0);
  await expect(plan).toHaveAttribute('aria-pressed', 'true');
});

test('Fashion Review has its own planner inventory', async ({ page }) => {
  await page.goto('/skin-planner');
  await expect(page.getByRole('region', { name: /Fashion Review/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fashion Review', exact: true }).click();
  const fashion = page.getByRole('region', { name: /Fashion Review/ });
  await expect(fashion.first()).toBeVisible();
  expect(await fashion.locator('.skin-plan-card').count()).toBeGreaterThan(0);
  // Every event stays open while its Fashion Review inventory loads in batches.
  const cards = page.locator('.skin-plan-card');
  expect(await cards.evaluateAll(nodes => nodes.every(node => node.closest('section[aria-label]')?.getAttribute('aria-label')?.includes('Fashion Review')))).toBe(true);
});

test('a plan saved with an account\'s thousands of reward ticks loads again, and the ticks stay in their own store', async ({ page }) => {
  /* 2026-10-27: an import claims thousands of sign-in and mission rewards, older builds mirrored
     them into the saved plan, and the plan refused its own save on the next reload. */
  await page.goto('/pull-planner');
  await expect(page.getByRole('heading', { name: 'Pull Planner' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('arkpedia.pull-plan.v1') !== null), 'the page saved a plan').toBe(true);
  const doneKeys = Array.from({ length: 2500 }, (_, i) => `free:signin:${i}`);
  await page.evaluate((doneKeys) => {
    const progress = { doneKeys, doneEvents: ['act_old'], annihilationDone: false, ticksFrom: '2026-10-27T00:00:00.000Z' };
    localStorage.setItem('arkpedia.past-rewards.v1', JSON.stringify(progress));
    const plan = JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!);
    localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify({ ...plan, orundum: '4321', ...progress }));
  }, doneKeys);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pull Planner' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Orundum' })).toHaveValue('4321');
  await expect(page.getByText(/Could not load your saved plan/)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!).doneKeys.length), 'the plan no longer carries the ticks').toBe(0);
  const stored = await page.evaluate(() => ({ plan: JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!), progress: JSON.parse(localStorage.getItem('arkpedia.past-rewards.v1')!) }));
  expect(stored.plan.orundum).toBe('4321');
  expect(stored.plan.doneEvents).toEqual([]);
  expect(stored.progress.doneKeys).toEqual(doneKeys);
  expect(stored.progress.doneEvents).toEqual(['act_old']);
});

test('the planner rechecks closing windows on focus and retains the manual goal and wallet', async ({ page }) => {
  await page.goto("/pull-planner");
  await expect.poll(() => page.evaluate(() => localStorage.getItem('arkpedia.pull-plan.v1') !== null), 'the page saved a plan').toBe(true);
  const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  const choices = data.props.pageProps.scheduledBanners as { name: string; end: string; endAt?: string }[];
  const banner = choices.find(value => value.endAt && Date.parse(value.endAt) > Date.now() + 86_400_000);
  expect(banner, 'a future resolved window from this content release').toBeTruthy();
  if (!banner?.endAt) throw new Error('No future resolved banner window');
  const close = Date.parse(banner.endAt);
  const plan = {
    version: 1, orundum: '12345', originite: '60', permits: '10', reservedOP: '42', until: banner.end,
    manualEventDate: '', bannerName: '', monthlyCard: true, includeBacklog: false, annihilationDone: false,
    doneEvents: [], doneKeys: [], clearedReruns: [], future: {},
    goals: [{ banner: banner.name, spendOn: banner.end, bannerEndAt: banner.endAt, pulls: 80, ticketUsed: true }],
  };
  /* Announced as another tab's write would be, so the open page takes the plan. Left unaware, it
     moves its own default date when the clock jumps and saves its empty plan over this one, if
     the reload is slower than its one-second tick. */
  await page.evaluate(plan => {
    localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(plan));
    window.dispatchEvent(new StorageEvent('storage', { key: 'arkpedia.pull-plan.v1' }));
  }, plan);
  await expect(page.getByRole('textbox', { name: 'Orundum' })).toHaveValue('12345');
  await page.clock.setFixedTime(new Date(close - 60_000));
  await page.reload();
  await expect(page.getByRole('spinbutton', { name: `Pull budget for ${banner.name}`, exact: true })).toHaveValue('80');
  await expect(page.getByText('Closed', { exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(new Date(Math.ceil(close / 60_000) * 60_000));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!));
  for (const key of ['orundum', 'originite', 'permits', 'reservedOP', 'until', 'goals'] as const) expect(stored[key]).toEqual(plan[key]);
});

/*
 * The exact calculation runs in a worker. The slowest plan takes about a second on the
 * development Mac; a hosted runner's core is several times slower and shared by three
 * workers (Check on #301), so the wait is for the calculation, not for the page.
 */
const CALCULATION = { timeout: 60_000 };
for (const theme of ['dark', 'light']) test(`operator goal chances are calculated and adding a goal cannot improve success in ${theme}`, async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  await page.goto('/pull-planner');
  const banner = await page.evaluate(() => {
    const props = (window as unknown as { __NEXT_DATA__: { props: { pageProps: { bannerOdds: Record<string, { type: string; operators: { name: string; rarity: number }[] }>; scheduledBanners: { name: string; end: string; endAt?: string }[] } } } }).__NEXT_DATA__.props.pageProps;
    const open = props.scheduledBanners.filter(b => Date.parse(b.endAt ?? `${b.end}T23:59:59Z`) > Date.now() && props.bannerOdds[b.name]?.type === 'crossover');
    const candidate = open.find(b => props.bannerOdds[b.name].operators.length === 2) ?? open[0];
    return candidate ? { ...candidate, operators: props.bannerOdds[candidate.name].operators } : null;
  });
  expect(banner, 'an upcoming verified crossover').toBeTruthy();
  const six = banner!.operators.find(op => op.rarity === 6)!;
  const five = banner!.operators.find(op => op.rarity === 5)!;
  await page.goto(`/pull-planner?banner=${encodeURIComponent(banner!.name)}`);
  const editor = page.locator('.pulls-banner-editor');
  await expect(editor).toBeVisible();
  await page.getByRole('spinbutton', { name: `Pull budget for ${banner!.name}`, exact: true }).fill('230');
  await editor.locator('.pulls-operator-choice').filter({ hasText: six.name }).click();
  await editor.getByRole('combobox', { name: `Copies wanted of ${six.name}`, exact: true }).click();
  await page.getByRole('option', { name: '6', exact: true }).click();
  // The compact banner row owns the visible combined figure; the editor keeps
  // its detailed calculation mounted even when its duplicate headline is hidden.
  const chance = page.getByText('All goals', { exact: true }).locator('..').locator('b');
  await expect(chance).toBeVisible();
  await expect(chance).toHaveText(/\d/, CALCULATION);
  // The editor runs the same calculation in a worker of its own, beside the row's.
  await expect(editor.locator('.pulls-odds-headline small')).toContainText('Calculated', CALCULATION);
  const before = parseFloat((await chance.innerText()).replace(/[<>%]/g, ''));
  await editor.locator('.pulls-operator-choice').filter({ hasText: five.name }).click();
  await expect(editor.getByRole('combobox', { name: `Copies wanted of ${five.name}`, exact: true })).toBeVisible();
  await expect(chance).toHaveText(/\d/, CALCULATION);
  const after = parseFloat((await chance.innerText()).replace(/[<>%]/g, ''));
  expect(after).toBeLessThanOrEqual(before);
  await expect(page.locator('.pulls-banner-editor').locator('.pulls-odds-headline small')).toContainText('Calculated', CALCULATION);
  await expect(page.locator('.pulls-banner-editor').locator('.pulls-odds-headline small')).not.toContainText('Estimate');
  // A long plan used to be refused as too large, with a Retry that could not help (2026-12-16).
  // The open list also keeps its place while the new figures are worked out.
  await editor.locator('.pulls-copy-details > summary').click();
  const list = editor.locator('.pulls-copy-details');
  const height = (await list.boundingBox())!.height;
  await page.getByRole('spinbutton', { name: `Pull budget for ${banner!.name}`, exact: true }).fill('1234');
  await expect(chance).toHaveText('…');
  expect((await list.boundingBox())!.height, 'the open list while calculating').toBeCloseTo(height, 0);
  await expect(chance).toHaveText('>99.9%', CALCULATION);
  await expect(editor.locator('.pulls-plan-warning')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
