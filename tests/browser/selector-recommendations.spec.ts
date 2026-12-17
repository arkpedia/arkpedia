import { expect, test, type Locator, type Page } from '@playwright/test';
import { makeFriendFile } from '../../lib/account/friendFile';
import type { AccountRecord } from '../../lib/account/accountStore';
import { isSelectorCardVisible } from '../../lib/selectors/ticketDisplayName';

// These cases exercise selector dialogs; the independent privacy prompt must not cover their controls.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, savedAt: Date.now(), analytics: false, externalMedia: false, externalMediaChosen: true, analyticsChosen: true }));
  });
});

/** The Global selector tickets the page shows, in its order, with their pools: read from the
 *  page, since the tickets change every event (selector-tickets.json). */
async function globalTickets(page: Page) {
  const props = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!).props.pageProps as { cards: { name: string; displayName?: string; region?: string; eventEndAt?: string | null }[]; tickets: Record<string, { operators: { name: string }[] }> };
  return props.cards.filter(card => isSelectorCardVisible(card, Date.now()) && !card.region && !card.name.startsWith('Newcomer') && props.tickets[card.name]?.operators.length)
    .map(card => ({ name: card.displayName ?? card.name, pool: props.tickets[card.name].operators.map(op => op.name) }));
}
const scoresIn = (dialog: Locator) => dialog.locator('.selector-score').allTextContents().then(texts => texts.map(Number));

test('all ticket pools show signed, colored ratings and preserve the nested operator popup', async ({ page }) => {
  const response = await page.goto('/selector-tickets');
  await expect(page.getByText('Kukkikaze ratings are pending.', { exact: false })).toHaveCount(0);
  // One card for each ticket the page's catalogue still shows (a Global event's ends with it;
  // the CN, curated and evergreen ones have no end): five on the October data, eight once CN
  // ran its own permits. Counted from the page's own payload, never written here.
  const payload = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  const { cards, now } = payload.props.pageProps;
  expect(now).toEqual(expect.any(Number));
  const rendered = await page.evaluate(html => new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.selector-card').length, await response!.text());
  expect(rendered, 'expired offers never push live cards down during first paint').toBe(
    cards.filter((card: { eventEndAt?: string | null }) => isSelectorCardVisible(card, now)).length,
  );
  const shown = (payload.props.pageProps.cards as { eventEndAt?: string | null }[]).filter(card => isSelectorCardVisible(card, Date.now()));
  expect(shown.length).toBeGreaterThanOrEqual(5);
  await expect(page.locator('.selector-card-art img')).toHaveCount(shown.length);
  // The tickets, their pools and the ratings are the data's (selector-tickets.json "changes
  // every event"): open the Global tickets the page shows and hold each to its own pool.
  const props = payload.props.pageProps as { cards: { name: string; displayName?: string; region?: string; eventEndAt?: string | null }[]; tickets: Record<string, { operators: { name: string }[] }> };
  const opened = (shown as typeof props.cards).filter(card => !card.region && !card.name.startsWith('Newcomer') && props.tickets[card.name]?.operators.length).slice(0, 3);
  expect(opened.length, 'at least two Global selector tickets on the page').toBeGreaterThanOrEqual(2);
  for (const [index, card] of opened.entries()) {
    const ticket = card.displayName ?? card.name;
    const pool = props.tickets[card.name].operators.map(op => op.name);
    const trigger = page.getByRole('button', { name: `${ticket}: selectable operators`, exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: ticket, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.selector-score')).toHaveCount(pool.length);
    if (card.name === '2026 Celebration Operator Permit') {
      expect(ticket).toBe('Top Operator Transfer Permit');
      await expect(dialog).toContainText('The Silent Wavelengths');
      await expect(dialog).toContainText('December 14, 2026, 03:59 (UTC-7)');
      await expect(dialog).toContainText('Global sale (UTC-7) · 2026-10-14 08:00 to 2026-11-11 03:59');
      await expect(dialog.locator('a[href="https://www.arknights.global/news/4814"]')).toHaveAttribute('hreflang', 'en');
    }
    // Signed, and coloured by sign: a negative rating is the negative tone.
    for (const score of await dialog.locator('.selector-score').all()) {
      const text = (await score.textContent())!;
      expect(text).toMatch(/^(?:[+-]\d+(?:\.\d+)?|0)$/);
      if (text.startsWith('-')) await expect(score).toHaveClass(/selector-score-negative/);
    }
    // The two operators with an invisibility-reveal talent (unit-tested in
    // test-selector-scoring.ts) say so in their rating's breakdown, in whichever pool holds them.
    for (const name of ['Ines', 'SilverAsh'].filter(op => pool.includes(op))) {
      await expect(dialog.getByRole('button', { name: new RegExp(`^${name}: operator preview`) })).toHaveAttribute('title', /Invisibility reveal talent: \+0\.25/);
    }
    if (index === 0) {
      // The operator popup opens over the ticket and closes back onto the operator.
      const first = dialog.getByRole('button', { name: new RegExp(`^${pool[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: operator preview`) });
      await first.click();
      await expect(page.getByRole('dialog', { name: pool[0], exact: true })).toBeVisible();
      await expect(page).toHaveURL(/\/selector-tickets$/);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeVisible();
      await expect(first).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the two special ten-pull packs share one pool picker with distinct Global windows', async ({ page }) => {
  await page.goto('/selector-tickets?lang=ja');
  const title = '特別スカウトパック / 初心者特別スカウトパック';
  const card = page.locator('.selector-card').filter({ hasText: title });
  await card.click();
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog.locator('h2')).toHaveAttribute('lang', 'ja');
  await expect(dialog).toContainText('グローバル版（UTC-7）');
  await expect(dialog).toContainText('2026-11-26 03:59');
  await expect(dialog).toContainText('2027-07-01 03:59');
  await expect(dialog).toContainText('購入から30日間');
  await expect(dialog).toContainText('購入後は変更できません');
  await expect(dialog.locator('.event-selector-operator')).toHaveCount(9);
  await expect(dialog.locator('a[href="https://www.arknights.global/news/4814"]')).toHaveAttribute('hreflang', 'en');
  await page.keyboard.press('Escape');
  await expect(card).toBeFocused();
});

test('imported own roster changes coverage scores while friend ownership stays separate', async ({ page }) => {
  const own: AccountRecord = { version: 1, server: 'en', importedAt: '2026-10-10T00:00:00Z', doctor: 'My Doctor', operators: [], skins: [], cleared: [] };
  const friend = makeFriendFile({ ...own, doctor: 'Friend Doctor', operators: ['Ceobe'] }, {}, new Date('2026-10-10T00:00:00Z'));
  await page.addInitScript(({ own, friend }) => {
    localStorage.setItem('arkpediaAccount', JSON.stringify(own));
    localStorage.setItem('arkpediaFriend', JSON.stringify(friend));
  }, { own, friend });
  await page.goto('/selector-tickets');
  await expect(page.getByText(/Using My Doctor/)).toBeVisible();
  await page.getByRole('button', { name: 'Top Operator Transfer Permit - Kernel: selectable operators', exact: true }).click();
  // The rating itself is the editors' (selector-ratings.json): what this holds is that an
  // empty own roster lacks Arts dealers, and the friend's Ceobe is not the reader's.
  const ceobe = page.getByRole('button', { name: /^Ceobe: operator preview/ });
  await expect(ceobe.locator('.selector-score')).toHaveText(/^[+-]?\d/);
  await expect(ceobe).not.toContainText('Owned');
  await expect(ceobe).toHaveAttribute('title', /Arts coverage: lacking Arts dealers/);
});

test('four owned Casters and Supporters combined block the Arts coverage bonus', async ({ page }) => {
  // Against the same page with an empty imported roster, so the editors' rating cancels out.
  const kernelCeobe = async (operators: string[]) => {
    await page.evaluate(own => localStorage.setItem('arkpediaAccount', JSON.stringify(own)), { version: 1, server: 'en', importedAt: '2026-10-12T00:00:00Z', doctor: 'Mixed roster', operators, skins: [], cleared: [] } satisfies AccountRecord);
    await page.goto('/selector-tickets');
    await page.getByRole('button', { name: 'Top Operator Transfer Permit - Kernel: selectable operators', exact: true }).click();
    const ceobe = page.getByRole('button', { name: /^Ceobe: operator preview/ });
    await expect(ceobe.locator('.selector-score')).toHaveText(/^[+-]?\d/);
    return { ceobe, score: Number((await ceobe.locator('.selector-score').textContent())!) };
  };
  await page.goto('/selector-tickets');
  const without = await kernelCeobe([]);
  await expect(without.ceobe).toHaveAttribute('title', /Arts coverage: lacking Arts dealers/);
  const mixed = await kernelCeobe(['Eyjafjalla', 'Ifrit', 'Angelina', 'Suzuran']);
  expect(mixed.score, 'the Arts coverage bonus is gone').toBeLessThan(without.score);
  await expect(mixed.ceobe).not.toHaveAttribute('title', /Arts coverage/);
});

test('personalization keeps popup geometry, changes scores, persists choices, and restores defaults', async ({ page }) => {
  await page.goto('/selector-tickets');
  // The ratings are the editors' and the pools the data's: this holds how a choice moves the
  // scores, and that Reset gives back exactly the ones the page opened with.
  // The largest pool, so some operator in it has sub priority skills.
  const [{ name }] = (await globalTickets(page)).sort((a, b) => b.pool.length - a.pool.length);
  const ticket = page.getByRole('button', { name: `${name}: selectable operators`, exact: true });
  await ticket.click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog.locator('.selector-score').first()).toBeVisible();
  const before = await dialog.boundingBox();
  const defaults = await scoresIn(dialog);
  await dialog.getByRole('button', { name: 'Personalize recommendations', exact: true }).click();
  expect(await dialog.boundingBox()).toEqual(before);
  // Every scoring component is a Yes/No choice since #381 (it was On/Off for this one).
  const subSkills = dialog.getByRole('group', { name: 'Sub priority skills', exact: true });
  await expect(subSkills.getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await subSkills.getByRole('button', { name: 'Yes', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Personalize recommendations', exact: true })).toBeFocused();
  // Sub priority skills only add (0.1 each), and some operator in a pool has one.
  await expect.poll(() => scoresIn(dialog)).not.toEqual(defaults);
  const withSubSkills = await scoresIn(dialog);
  withSubSkills.forEach((score, i) => expect(score, `operator ${i + 1} gains or keeps its score`).toBeGreaterThanOrEqual(defaults[i] - 1e-9));
  await page.reload();
  await ticket.click();
  await dialog.getByRole('button', { name: 'Personalize recommendations', exact: true }).click();
  await expect(subSkills.getByRole('button', { name: 'Yes', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('group', { name: 'Lack Arts damage dealers', exact: true }).getByRole('button', { name: 'Yes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Show recommendations', exact: true }).click();
  expect(await scoresIn(dialog), 'the choices survive a reload').not.toEqual(defaults);
  await dialog.getByRole('button', { name: 'Personalize recommendations', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reset defaults', exact: true }).click();
  await expect(subSkills.getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Show recommendations', exact: true }).click();
  await expect.poll(() => scoresIn(dialog)).toEqual(defaults);
});

test('a How to Use video sits under its portrait and the other portraits keep the row even', async ({ page }, info) => {
  // Fixture props: the videos are editorial data (operator guides in arkpedia-data), not this build's.
  const VIDEO = 'S0zeA3uXINI';
  // One operator in the first Global ticket has one, whatever the bundled records' guides say,
  // and every other ticket has none, so the Kernel ticket below is a list with no video.
  let chosen: { ticket: string; operator: string; others: number; plain: string } | null = null;
  await page.route(url => url.pathname === '/selector-tickets', async route => {
    const html = await (await route.fetch()).text();
    const body = html.replace(/(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/, (_, open: string, json: string, close: string) => {
      const data = JSON.parse(json);
      const props = data.props.pageProps as { cards: { name: string; displayName?: string; region?: string; eventEndAt?: string | null }[]; tickets: Record<string, { operators: { name: string; howToUseVideoId?: string | null }[] }> };
      const [first] = props.cards.filter(card => isSelectorCardVisible(card, Date.now()) && !card.region && !card.name.startsWith('Newcomer') && props.tickets[card.name]?.operators.length).map(card => card.name);
      const pool = props.tickets[first].operators;
      // The Kernel ticket is not an event's: no "Coming soon" is set for it (an event ticket's
      // videos may be announced as on the way, which draws those lines with no video at all).
      chosen = { ticket: first, operator: pool[0].name, others: pool.length - 1, plain: 'Top Operator Transfer Permit - Kernel' };
      for (const [name, ticket] of Object.entries(props.tickets)) {
        for (const op of ticket.operators) op.howToUseVideoId = name === first && op.name === pool[0].name ? VIDEO : null;
      }
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await page.goto('/selector-tickets');
  expect(chosen, 'the page carries its tickets in __NEXT_DATA__').not.toBeNull();
  const { ticket, operator, others, plain } = chosen!;
  const opPattern = new RegExp(`^${operator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: operator preview`);
  await page.getByRole('button', { name: `${ticket}: selectable operators`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: ticket, exact: true });
  const link = dialog.getByRole('link', { name: `How to use ${operator} (YouTube video by Kukkikaze)`, exact: true });
  await expect(link).toHaveAttribute('href', `https://www.youtube.com/watch?v=${VIDEO}`);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link).toHaveText(/How to use/);
  // One link and a "Coming soon" line for each other operator: this ticket's videos are on
  // the way, so the operators without one say so on the line a link would take.
  await expect(dialog.locator('.selector-howto')).toHaveCount(1);
  await expect(dialog.locator('.selector-howto-none')).toHaveCount(others);
  await expect(dialog.locator('.selector-howto-soon')).toHaveCount(others);
  await expect(dialog.locator('.selector-howto-soon').first()).toHaveText(/^Coming soon/);
  // Per row of the grid (a long name may wrap and make one row taller than another): every
  // portrait button is one height and every link line starts at one height, link or not.
  const rows = await dialog.locator('.event-selector-cell').evaluateAll(cells => {
    const byRow = new Map<number, { button: number; line: number }[]>();
    for (const cell of cells) {
      const top = Math.round(cell.getBoundingClientRect().top);
      const button = Math.round(cell.querySelector('.event-selector-operator')!.getBoundingClientRect().height);
      const line = Math.round(cell.querySelector('.selector-howto, .selector-howto-none')!.getBoundingClientRect().top);
      byRow.set(top, [...(byRow.get(top) ?? []), { button, line }]);
    }
    return [...byRow.values()];
  });
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(new Set(row.map(cell => cell.button)).size, `portrait buttons ${JSON.stringify(row)}`).toBe(1);
    expect(new Set(row.map(cell => cell.line)).size, `link lines ${JSON.stringify(row)}`).toBe(1);
  }
  const box = await link.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(info.project.name === 'mobile' ? 44 : 28);
  // The portrait still opens the operator preview; the link is outside its button.
  await expect(dialog.getByRole('button', { name: opPattern }).getByRole('link')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // A ticket without any video adds nothing under its portraits.
  await page.getByRole('button', { name: `${plain}: selectable operators`, exact: true }).click();
  const other = page.getByRole('dialog', { name: plain, exact: true });
  await expect(other).toBeVisible();
  await expect(other.locator('.selector-howto, .selector-howto-none')).toHaveCount(0);
});
