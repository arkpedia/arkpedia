import { expect, test, type Page } from '@playwright/test';

const localPortraits = process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1';
const showConnections = async (page: Page) => {
  const toggle = page.getByRole('button', { name: 'Show connections, journey and bio' });
  if (await toggle.isVisible()) await toggle.click();
  return page.getByRole('region', { name: 'Connections', exact: true });
};

test('ambient roles keep the scene and spoken text without a profile or badge in either mode', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story/read?chapter=main_0&part=0#line-106');
  const dialogue = page.locator('[data-reader-dialogue]');
  await expect(dialogue).toContainText('Roger!');
  await expect(dialogue.locator('strong')).toHaveText('Guard');
  await expect(dialogue.locator('a, img')).toHaveCount(0);
  await expect(page.locator('img[src*="char_013_riop.png"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  await expect(page.locator('#line-106 strong')).toHaveText('Guard');
  await expect(page.locator('#line-33 strong')).toHaveText('Medic');
  await expect(page.locator('#line-106 a, #line-33 a, #line-106 img, #line-33 img')).toHaveCount(0);
  await expect(page.locator('#line-34 a')).toHaveAttribute('href', '/story/people?person=char_002_amiya');
  await page.goto('/story/read?chapter=story_hmau_set_1&part=0#line-0');
  await expect(page.locator('#line-0 strong')).toHaveText('Passerby A');
  await expect(page.locator('#line-0 a, #line-0 img')).toHaveCount(0);
  await page.goto('/story/read?chapter=act33side&part=3#line-19');
  await expect(page.locator('#line-19 strong')).toHaveText('Courier');
  await expect(page.locator('#line-19 a, #line-19 img')).toHaveCount(0);
  await page.goto('/story/read?chapter=act10d5&part=0#line-75');
  await expect(page.locator('#line-75 a')).toHaveAttribute('href', '/story/people?person=char_198_blackd');
  await page.goto('/story/people?person=npc_Guard');
  await expect(page.getByRole('status').filter({ hasText: /speaker is missing/ })).toBeVisible();
});

test('a borrowed name or mask keeps the script label without linking the first wearer', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story/read?chapter=main_3&part=13#line-59');
  const dialogue = page.locator('[data-reader-dialogue]');
  await expect(dialogue.locator('strong')).toHaveText('Skullshatterer');
  await expect(dialogue.locator('a, img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  await expect(page.locator('#line-59 strong')).toHaveText('Skullshatterer');
  await expect(page.locator('#line-59 a, #line-59 img')).toHaveCount(0);
  await page.goto('/story/read?chapter=main_3&part=3#line-20');
  await expect(page.locator('#line-20 a')).toHaveAttribute('href', '/story/people?person=npc_Skullshatterer');
  await page.goto('/story/read?chapter=act47side&part=0#line-64');
  await expect(page.locator('#line-64 strong')).toHaveText('Oakley');
  await expect(page.locator('#line-64 a, #line-64 img')).toHaveCount(0);
  await page.goto('/story/people?person=act47side_Oakley');
  await expect(page.getByRole('heading', { name: 'Oakley', exact: true })).toBeVisible();
  await showConnections(page);
  await page.getByRole('button', { name: 'Journey', exact: true }).click();
  const journey = page.getByRole('region', { name: 'Journey', exact: true });
  await expect(journey.locator('[href="/story/read?chapter=act47side&part=3#line-1"]')).toContainText('69 lines');
});

test('People separates dialogue exchanges, chapter speakers, journeys and operator records', async ({ page }) => {
  const ids = ['char_311_mudrok', 'char_102_texas', 'char_140_whitew', 'char_103_angel'];
  const files: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/story-reader/')) files.push(path.split('/').at(-1)!);
  });
  await page.goto('/story/people?person=' + ids[0]);
  const main = page.getByRole('main');
  await expect(main).toContainText('606 lines');
  const contacts = await showConnections(page);
  await main.getByRole('button', { name: 'Bio' }).click();
  const profile = main.getByRole('button', { name: 'Operator profile' });
  await expect(main.getByRole('link', { name: 'Operator profile' })).toHaveCount(0);
  const route = page.url();
  const graph = page.locator('[data-network]');
  const camera = () => graph.evaluate(element => [element.dataset.zoom, element.dataset.centerX, element.dataset.centerY]);
  const before = await camera();
  await profile.click();
  const preview = page.getByRole('dialog', { name: 'Mudrock' });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Defender');
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(profile).toBeFocused();
  await expect(page).toHaveURL(route);
  expect(await camera()).toEqual(before);
  await main.getByRole('button', { name: 'Journey', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Journey' })).toContainText('393 lines');
  await expect(page.getByRole('region', { name: 'Operator Records' })).toContainText('213 lines');
  await expect(main.getByRole('link', { name: /In Kazdel/ })).toHaveAttribute('href', '/story/read?chapter=story_mudrok_set_1&part=0#line-18');
  expect(files.every(file => ['people.json', 'chronology.json'].includes(file))).toBe(true);
  await main.getByRole('button', { name: 'Connections', exact: true }).click();
  await contacts.getByRole('button', { name: /162 exchanges with Folinic/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Mudrock × Folinic' });
  await expect(dialog.getByRole('link', { name: /Before Tomorrow/ })).toHaveAttribute('href', '/story/read?chapter=story_folnic_set_1&part=0#line-0');
  await expect(dialog.getByRole('link', { name: /TW-8/ })).toHaveAttribute('href', '/story/read?chapter=act11d0&part=17#line-25');
  await page.keyboard.press('Escape');
  await expect(contacts.getByRole('link', { name: /Sarkaz Warrior/ })).toHaveCount(0);
  const operators = contacts.getByRole('button', { name: 'Operators & NPCs' });
  await operators.click();
  await expect(contacts.getByRole('link', { name: /Sarkaz Warrior/ })).toHaveCount(0);
  await expect(contacts.getByRole('link', { name: /Folinic/ }).locator('img')).toHaveCount(1);
  await operators.click();
  const filter = contacts.getByRole('searchbox');
  await filter.fill('Sarkaz Warrior');
  await expect(contacts.getByRole('link')).toHaveCount(0);
  await filter.fill('Big Bob');
  await expect(contacts.getByRole('link')).toHaveCount(1);
  await expect(contacts.getByRole('button', { name: /18 exchanges with Big Bob/ })).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Find a character' });
  await search.fill('Texas');
  await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(ids[1]));
  await expect(page.getByRole('heading', { name: 'Texas', exact: true })).toBeVisible();
  await showConnections(page);
  await expect(contacts.getByRole('button', { name: /270 exchanges with Exusiai/ })).toBeVisible();
  await contacts.getByRole('link', { name: /View Lappland in People/ }).click();
  await expect(page).toHaveURL(new RegExp(ids[2]));
  await expect(page.getByRole('heading', { name: 'Lappland', exact: true })).toBeVisible();
  await showConnections(page);
  await expect(contacts.getByRole('button', { name: /228 exchanges with Texas/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(ids[1]));
  await expect(page.getByRole('heading', { name: 'Texas', exact: true })).toBeVisible();
  await showConnections(page);
  await contacts.getByRole('link', { name: /View Exusiai in People/ }).click();
  await expect(page).toHaveURL(new RegExp(ids[3]));
  await expect(page.getByRole('heading', { name: 'Exusiai', exact: true })).toBeVisible();
  await showConnections(page);
  await expect(contacts.getByRole('button', { name: /270 exchanges with Texas/ })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Next connections' })).toHaveCount(0);
  await expect(contacts.getByRole('link').last()).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Unavailable people index can be retried and unknown names can be replaced', async ({ page }) => {
  await page.route('**/story-reader/people.json*', route => route.fulfill({ status: 404 }), { times: 1 });
  await page.goto('/story/people?person=absent');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('status').filter({ hasText: /speaker is missing/ })).toBeVisible();
  const input = page.getByRole('combobox', { name: 'Find a character' });
  await input.fill('NoSuchPerson404');
  await expect(page.getByText(/No matching character/)).toBeVisible();
  await input.fill('FrostNova');
  await input.press('Enter');
  await expect(page.getByRole('heading', { name: 'FrostNova' })).toBeVisible();
});

test('People zoom reveals speakers and exchange counts on one graph, including independent pairs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story/people');
  const graph = page.locator('[data-network]');
  const home = graph.locator('[data-person="char_311_mudrok"]');
  await expect(home).toHaveAttribute('aria-current', 'true');
  const lead = graph.getByRole('button', { name: /162 exchanges with Folinic/ });
  await expect(lead).toBeVisible();
  const ids = async () => graph.locator('[data-person]').evaluateAll(rows => rows.map(row => row.getAttribute('data-person')));
  const initial = await ids();
  const revealed = Number(await graph.getAttribute('data-revealed'));
  const unlocked = Number(await graph.getAttribute('data-unlocked'));
  const start = await home.boundingBox();
  await graph.focus();
  await page.keyboard.press('+');
  await expect.poll(async () => Number(await graph.getAttribute('data-revealed'))).toBeGreaterThan(revealed);
  expect(Number(await graph.getAttribute('data-unlocked'))).toBeGreaterThan(unlocked);
  expect((await ids()).some(id => !initial.includes(id))).toBe(true);
  await expect(lead).toBeVisible();
  expect((await home.boundingBox())!.x).toBeCloseTo(start!.x);
  await page.getByRole('button', { name: 'Fit all speakers' }).click();
  const other = graph.locator('button[data-direct="false"]').first();
  await expect(other).toBeVisible();
  await other.focus();
  await expect(graph.locator('[data-endpoint="true"]')).toHaveCount(2);
  await other.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).not.toContainText('Mudrock ×');
  await expect(dialog.getByRole('link').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(other).toBeFocused();
  await page.keyboard.press('Home');
  await expect(lead).toBeVisible();
  await expect(page).toHaveURL(/\/story\/people$/);
  await graph.locator('[data-person="char_345_folnic"]').click();
  await expect(page).toHaveURL(/person=char_345_folnic/);
  await page.goBack();
  await expect(home).toHaveAttribute('aria-current', 'true');
});

test('People anchors wheel at the pointer, pans without selecting and reaches story-only and isolated speakers', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story/people');
  const graph = page.locator('[data-network]');
  const selected = graph.locator('[aria-current="true"]');
  await expect(selected).toBeVisible();
  const box = (await selected.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const before = Number(await graph.getAttribute('data-zoom'));
  await page.mouse.move(x + 38, y - 80);
  await page.mouse.wheel(0, -140);
  await expect.poll(async () => Number(await graph.getAttribute('data-zoom'))).toBeGreaterThan(before);
  const after = Number(await graph.getAttribute('data-zoom'));
  const moved = (await selected.boundingBox())!;
  expect(moved.x - box.x).toBeCloseTo(38 * (1 - after / before), 0);
  await page.mouse.move(x - 10, y + 30);
  await page.mouse.down();
  await page.mouse.move(x + 54, y + 30, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await selected.boundingBox())!.x).toBeGreaterThan(moved.x + 60);
  await expect(page).toHaveURL(/\/story\/people$/);
  const search = page.getByRole('combobox', { name: 'Find a character' });
  for (const role of ['Medic Operator', 'Passerby A', 'Sarkaz Warrior', 'Lord Ameer', 'Greytail', 'Sudaram']) {
    await search.fill(role);
    await expect(page.getByText('No matching character', { exact: false })).toBeVisible();
    await expect(page.getByRole('option')).toHaveCount(0);
  }
  await search.fill('Bitter Root');
  await expect(page.getByRole('option')).toHaveCount(1);
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Bitter Root' })).toBeVisible();
  await page.goto('/story/people?person=char_450_necras');
  await expect(graph.locator('[data-person="char_450_necras"]')).toBeVisible();
  // Eblana's and Loughshinny's dialogue now connects the two sisters.
  const contacts = await showConnections(page);
  await expect(contacts.getByRole('button', { name: /179 exchanges with Reed/ })).toBeVisible();
  await page.goto('/story/people?person=npc_Gawain');
  await expect(graph.locator('[data-person="npc_Gawain"]')).toHaveAttribute('aria-current', 'true');
  await showConnections(page);
  await expect(page.getByText('No dialogue exchanges found in these scripts.')).toBeVisible();
});

test('People touch zoom survives opening the dossier and reaching the edge of the graph', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story/people');
  const graph = page.locator('[data-network]');
  const current = graph.locator('[aria-current="true"]');
  await expect(current).toBeVisible();
  const initial = Number(await graph.getAttribute('data-zoom'));
  const session = await page.context().newCDPSession(page);
  for (const delta of [36, 45, 56, 69, 88]) {
    await session.send('Input.dispatchTouchEvent', {
      type: delta === 36 ? 'touchStart' : 'touchMove',
      touchPoints: [{ x: 185 - delta, y: 395 }, { x: 185 + delta, y: 395 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => Number(await graph.getAttribute('data-zoom'))).toBeGreaterThan(2 * initial);
  const camera = () => graph.evaluate(node => [node.dataset.zoom, node.dataset.centerX, node.dataset.centerY]);
  const saved = await camera();
  await showConnections(page);
  await page.getByRole('button', { name: 'Collapse details' }).click();
  await expect(current).toBeVisible();
  expect(await camera()).toEqual(saved);
  await graph.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('=');
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(182, 660);
    await page.mouse.down();
    await page.mouse.move(182, 195, { steps: 2 });
    await page.mouse.up();
  }
  await expect(graph.locator('[data-person]').first()).toBeVisible();
  await expect(page).toHaveURL(/\/story\/people$/);
  await page.getByRole('button', { name: 'Center on Mudrock' }).click();
  await expect(current).toBeVisible();
});

test('People gives even a story-specific pair enough room to read a single exchange', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story/people?person=story_quercu_set_1_Corinna');
  const graph = page.locator('[data-network]');
  const active = graph.locator('[data-person="story_quercu_set_1_Corinna"][aria-current="true"]');
  await expect(active).toContainText('Corinna');
  await expect(active.locator('img')).toHaveCount(0);
  const exchange = graph.getByRole('button', { name: 'Read 1 exchange with Derlyn · Quercus [1]', exact: true });
  await expect(exchange).toHaveText('1');
  await exchange.click();
  const pair = page.getByRole('dialog', { name: 'Corinna × Derlyn' });
  await expect(pair.getByRole('link')).toHaveAttribute('href', '/story/read?chapter=story_quercu_set_1&part=0#line-480');
  await page.keyboard.press('Escape');
  await expect(exchange).toBeFocused();
  // The earlier single-exchange fixture was a device identified in act34side/1.
  const device = "act34side_'Little Handy' from the Institute of Facility Management";
  await page.goto('/story/people?person=' + encodeURIComponent(device));
  await expect(page.getByRole('status').filter({ hasText: /speaker is missing/ })).toBeVisible();
});

test('the expanded dossier fits the full name of the musician Frost at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story/people?person=npc_Frost_(Alive_Until_Sunset)');
  const title = page.getByRole('heading', { name: 'Frost (Alive Until Sunset)', exact: true });
  await expect(title).toBeVisible();
  await showConnections(page);
  await expect(title.locator('span')).toHaveCSS('white-space', 'normal');
  expect(await title.locator('span').evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('People returns keyboard focus to the graph if an exchange count disappears during rotation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/story/people?person=char_002_amiya');
  const graph = page.locator('[data-network]');
  // The graph can render the default profile before the router applies
  // the deep link. Zoom the requested character only after that switch.
  await expect(graph.locator('[aria-current]')).toHaveAttribute('data-person', 'char_002_amiya');
  await graph.focus();
  await page.keyboard.press('0');
  await expect(page.getByRole('button', { name: 'Zoom out', exact: true })).toHaveAttribute('aria-disabled', 'true');
  const count = graph.locator('button[data-direct="false"]').first();
  await expect(count).toBeVisible();
  const pair = await count.getAttribute('data-pair');
  await count.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('link').first()).toBeVisible();
  const portraitZoom = await graph.getAttribute('data-zoom');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(graph.locator('[data-pair="' + pair + '"]')).toHaveCount(0);
  const camera = () => graph.evaluate(el => [el.dataset.centerX, el.dataset.centerY, el.dataset.zoom]);
  await expect(graph).not.toHaveAttribute('data-zoom', portraitZoom!);
  const rotated = await camera();
  await page.keyboard.press('Escape');
  await expect(graph).toBeFocused({ timeout: 2000 });
  expect(await camera()).toEqual(rotated);
  await page.keyboard.press('+');
  await expect.poll(async () => Number(await graph.getAttribute('data-zoom'))).toBeGreaterThan(Number(rotated[2]));
});

const gertrude = 'act18side_Gertrude';
const portrait = /\/npc-icons\/Gertrude%20Strollo\.webp/;

test('a verified NPC appears once in search, the graph and filtered contacts across chapters', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story/people?person=char_4046_ebnhlz');
  const search = page.getByRole('combobox', { name: 'Find a character' });
  await search.fill('Gertrude');
  const choices = page.getByRole('option');
  await expect(choices).toHaveCount(1);
  await expect(choices).toContainText('Gertrude Strollo');
  await expect(choices).toContainText('387 lines');
  await expect(choices.locator('img')).toHaveAttribute('src', portrait);
  await search.press('Escape');
  const contacts = await showConnections(page);
  await contacts.getByRole('button', { name: 'Operators & NPCs' }).click();
  await contacts.getByRole('searchbox').fill('Gertrude');
  const link = contacts.getByRole('link', { name: /Gertrude Strollo/ });
  await expect(link.locator('img')).toHaveAttribute('src', portrait);
  await expect(link).toHaveAttribute('href', '/story/people?person=' + gertrude);
  await link.click();
  const current = page.locator('[data-person="act18side_Gertrude"]');
  await expect(current).toHaveAttribute('aria-current', 'true');
  await expect(current).toHaveAttribute('aria-label', /Gertrude Strollo/);
  await expect(current.locator('img')).toHaveAttribute('src', portrait);
  const profile = page.getByRole('region', { name: 'Gertrude Strollo', exact: true });
  await expect(profile).toContainText('387 lines');
  await expect(profile.locator('img')).toHaveAttribute('src', /avg_npc_484_1%231%241\.png$/);
});

test('NPC chapter cast and both reading modes use scoped links without downloading People or the NPC archive', async ({ page }) => {
  const files: string[] = [];
  page.on('request', request => {
    if (/\/story-reader\/(people|npcs)\.json/.test(request.url())) files.push(request.url());
  });
  await page.goto('/story?view=list&chapter=act18side');
  const selector = 'a[href="/story/people?person=' + gertrude + '"] img';
  await expect(page.locator('.story-episode-cast ' + selector).first()).toHaveAttribute('src', portrait);
  await page.goto('/story/read?chapter=act18side&part=1#line-92');
  await expect(page.locator('[data-line="92"]')).toBeVisible();
  await expect(page.locator(selector)).toHaveAttribute('src', portrait);
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  await expect(page.locator('#line-92 ' + selector)).toHaveAttribute('src', portrait);
  expect(files).toEqual([]);
  await page.locator('#line-92 a').click();
  await expect(page.locator('[data-person="act18side_Gertrude"]')).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Back to reader' }).click();
  await expect(page.locator('#line-92')).toHaveAttribute('data-current', 'true');
});

test('legacy NPC reader links open a combined journey and combined evidence, then return to the original line', async ({ page }) => {
  const old = 'story_pianst_set_2_Gertrude';
  const route = '/story/read?chapter=story_pianst_set_2&part=0#line-11';
  await page.goto(route);
  await expect(page.locator('[data-line="11"]')).toBeVisible();
  const speaker = page.getByRole('link', { name: 'Gertrude', exact: true });
  await expect(speaker).toHaveAttribute('href', '/story/people?person=' + old);
  await speaker.click();
  const selected = page.locator('[data-person="act18side_Gertrude"]');
  await expect(selected).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('[data-person="' + old + '"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Gertrude Strollo', exact: true })).toBeVisible();
  const contacts = await showConnections(page);
  const action = (name: string) => page.getByRole('button', { name, exact: true });
  await action('Journey').click();
  const journey = page.getByRole('region', { name: 'Journey', exact: true });
  const records = page.getByRole('region', { name: 'Operator Records' });
  await expect(journey).toContainText('345 lines');
  await expect(records).toContainText('42 lines');
  await expect(journey.getByRole('link', { name: /Lingering Echoes/ }).first()).toHaveAttribute('href', '/story/read?chapter=act18side&part=1#line-92');
  await expect(records.getByRole('link', { name: /Before the Spilling Sunlight/ })).toHaveAttribute('href', route);
  await action('Connections').click();
  await contacts.getByRole('button', { name: /47 exchanges with Czerny/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Gertrude Strollo × Czerny' });
  const episodes = dialog.getByRole('link');
  await expect(episodes).toHaveCount(4);
  for (const [chapter, part, line, count] of [
    ['act18side', 6, 156, 14], ['act18side', 14, 101, 1], ['act18side', 15, 17, 4], ['story_pianst_set_2', 0, 12, 28],
  ]) {
    const episode = dialog.locator('a[href="/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line + '"]');
    await expect(episode.locator('strong')).toContainText(String(count));
  }
  await episodes.last().click();
  await expect(page.locator('[data-line="12"]')).toBeVisible();
  await action('Back to People').click();
  await expect(episodes).toHaveCount(4);
  await page.keyboard.press('Escape');
  await action('Back to reader').click();
  await expect(page).toHaveURL(route);
  await expect(speaker).toBeVisible();
});

test('the partner sees one NPC contact and homonyms stay distinct', async ({ page }) => {
  await page.goto('/story/people?person=char_4047_pianst');
  await expect(page.getByRole('heading', { name: 'Czerny', exact: true })).toBeVisible();
  const contacts = await showConnections(page);
  await expect(contacts.getByRole('link', { name: /Gertrude/ })).toHaveCount(1);
  const exchange = contacts.getByRole('button', { name: /47 exchanges with Gertrude Strollo/ });
  await exchange.click();
  const dialog = page.getByRole('dialog', { name: 'Czerny × Gertrude Strollo' });
  await expect(dialog.getByRole('link')).toHaveCount(4);
  await page.keyboard.press('Escape');
  const search = page.getByRole('combobox', { name: 'Find a character' });
  await search.fill('High Inquisitor Dario');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('Dario');
  await search.fill('Dario');
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('option').filter({ hasText: 'Dur-nar [2]' }).click();
  await expect(page.locator('[aria-current="true"][data-person]')).toHaveAttribute('data-person', 'story_durnar_set_2_Dario');
});

test('real names and alternate operators lead to a single searchable base profile and all exchanges', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story/people?person=char_1035_wisdel');
  const graph = page.locator('[data-network]');
  await expect(graph.locator('[aria-current="true"]')).toHaveAttribute('data-person', 'char_113_cqbw');
  await expect(page.getByRole('region', { name: 'W', exact: true })).toContainText('2288 lines');
  const find = page.getByRole('combobox', { name: 'Find a character' });
  for (const [alias, name] of [
    ['Wisadel', 'W'], ["Wiš'adel", 'W'], ['Laurentina', 'Specter'], ['Enciodes SilverAsh', 'SilverAsh'],
    ['Maria Nearl', 'Blemishine'], ['Margaret Nearl', 'Nearl'], ['Vina Victoria', 'Siege'],
    ["Ch'en the Holungday", "Ch'en"], ["Ch'en the Dawnstreak", "Ch'en"], ['Amiya (Medic)', 'Amiya'],
  ]) {
    await find.fill(alias);
    const choices = page.getByRole('option');
    await expect(choices).toHaveCount(1);
    await expect(choices).toContainText(name);
  }
  await find.press('Escape');
  const contacts = await showConnections(page);
  await contacts.getByRole('button', { name: 'Read 318 exchanges with Hoederer' }).click();
  const dialog = page.getByRole('dialog', { name: 'W × Hoederer' });
  const link = dialog.locator('a[href="/story/read?chapter=act18mini&part=4#line-21"]');
  await expect(link.locator('strong')).toContainText('18');
  await link.click();
  await expect(page.locator('[data-line="21"]')).toBeVisible();
  await page.getByRole('button', { name: 'Back to People' }).click();
  await expect(link).toBeInViewport();
  await expect(page).toHaveURL(/person=char_1035_wisdel/);
});

test('a spoken real name opens the operator dossier and returns to the original dialogue', async ({ page }) => {
  const url = '/story/read?chapter=act26side&part=0#line-112';
  await page.goto(url);
  const speaker = page.getByRole('link', { name: 'Arturia', exact: true });
  await expect(speaker).toHaveAttribute('href', '/story/people?person=act26side_Arturia');
  await speaker.click();
  await expect(page.getByRole('heading', { name: 'Virtuosa', exact: true })).toBeVisible();
  await expect(page.locator('[data-person="char_245_cello"]')).toHaveAttribute('aria-current', 'true');
  await showConnections(page);
  await page.getByRole('button', { name: 'Bio', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Operator profile' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to reader' }).click();
  await expect(page).toHaveURL(url);
  await expect(speaker).toBeVisible();
});

test('the Troupe Leader remains distinct from the operator who later takes his name', async ({ page }) => {
  await page.goto('/story/people?person=char_1042_phatm2');
  await expect(page.getByRole('heading', { name: 'Phantom', exact: true })).toBeVisible();
  const find = page.getByRole('combobox', { name: 'Find a character' });
  await find.fill('Tragodia');
  const choices = page.getByRole('option');
  await expect(choices).toHaveCount(2);
  await expect(choices.filter({ hasText: 'Phantom' })).toHaveCount(1);
  await expect(choices.filter({ hasText: 'Tragodia' })).toHaveCount(1);
  await find.press('Escape');
  const contacts = await showConnections(page);
  const teacher = contacts.getByRole('link', { name: /View Tragodia/ });
  await expect(teacher).toHaveAttribute('href', '/story/people?person=npc_Tragodia');
  await expect(contacts.getByRole('button', { name: /107 exchanges with Tragodia/ })).toBeVisible();
  await page.goto('/story/read?chapter=act43side&part=17#line-62');
  await expect(page.getByRole('link', { name: 'Tragodia', exact: true })).toHaveAttribute('href', '/story/people?person=npc_Tragodia');
});

test('opening the compact dossier keeps the active profile and its strongest exchange above controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const graph = page.locator('[data-network]');
  const active = graph.locator('[aria-current="true"]');
  for (const [alias, id, count] of [
    ['act46side_Enya', 'char_174_slbell', '236'],
    ['char_1035_wisdel', 'char_113_cqbw', '318'],
    ['act43side_Lucian', 'char_250_phatom', '107'],
    ['act29side_Arturia', 'char_245_cello', '247'],
    ['story_pianst_set_2_Gertrude', 'act18side_Gertrude', '149'],
  ]) {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/story/people?person=' + alias);
    await expect(active).toHaveAttribute('data-person', id);
    await page.getByRole('button', { name: 'Show connections, journey and bio' }).click();
    await expect(page.getByRole('button', { name: 'Collapse details' })).toBeVisible();
    for (const [width, height] of [[390, 664], [320, 568], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => graph.evaluate((field, target) => {
        const element = field.querySelector('[aria-current="true"]');
        if (element?.getAttribute('data-person') !== target) return false;
        const box = element.getBoundingClientRect();
        const region = field.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return element.contains(top) && box.top >= region.top && box.bottom + 24 <= region.bottom - 48;
      }, id)).toBe(true);
      const lead = graph.locator('button[data-direct="true"]').first();
      await expect(lead).toHaveText(count);
      await lead.click({ trial: true });
    }
    await page.getByRole('button', { name: 'Collapse details' }).click();
    await expect(active).toHaveAttribute('data-person', id);
  }
});

async function openNames(page: Page, id: string) {
  await page.goto('/story/people?person=' + id);
  await expect(page.locator('[data-network] [aria-current="true"]')).toBeVisible();
  await showConnections(page);
  await page.getByRole('button', { name: 'Names', exact: true }).click();
  return page.getByRole('region', { name: 'Names', exact: true });
}

test('Names separates alternate labels in one story and returns to the browsed link', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  const files = new Set<string>();
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.includes('/story-reader/')) files.add(path.split('/').at(-1)!);
  });
  const panel = await openNames(page, 'char_1035_wisdel');
  const original = panel.getByRole('button', { name: /W\s*2147 lines/ });
  const alter = panel.getByRole('button', { name: /Wiš'adel\s*141 lines/ });
  await expect(alter).toHaveAttribute('aria-expanded', 'true');
  const first = panel.locator('[href="/story/read?chapter=main_14&part=41#line-148"]');
  await expect(first).toContainText('40 lines');
  await original.click();
  await expect(panel.locator('[href="/story/read?chapter=main_14&part=0#line-190"]')).toContainText('820 lines');
  await alter.click();
  expect([...files]).toEqual(['people.json']);
  await first.click();
  await expect(page.locator('[data-line="148"]')).toBeVisible();
  await expect(page.getByRole('link', { name: "Wiš'adel", exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to People' }).click();
  await expect(alter).toHaveAttribute('aria-expanded', 'true');
  await expect(first).toBeInViewport();
  await expect(page).toHaveURL(/person=char_1035_wisdel/);
});

test('Names shows both NPC stories, scoped speaker names and catalogue-only aliases', async ({ page }) => {
  const panel = await openNames(page, 'story_pianst_set_2_Gertrude');
  await expect(panel.getByRole('button', { name: /Gertrude\s*387 lines/ })).toBeVisible();
  await expect(panel.locator('[href="/story/read?chapter=act18side&part=1#line-92"]')).toContainText('345 lines');
  const record = panel.locator('[href="/story/read?chapter=story_pianst_set_2&part=0#line-11"]');
  await expect(record).toContainText('Czerny [2]');
  await expect(record).toContainText('Before the Spilling Sunlight');
  await expect(record).toContainText('42 lines');
  await expect(panel.getByRole('link')).toHaveCount(2);
  await openNames(page, 'char_143_ghost');
  await expect(panel.getByText(/Laurentina/)).toBeVisible();
  await expect(panel.getByRole('button')).toHaveCount(1);
  await expect(panel.getByRole('button')).toContainText('Specter');
  await openNames(page, 'char_174_slbell');
  await panel.getByRole('button', { name: /^Enya\s/ }).click();
  await expect(panel.locator('[href="/story/read?chapter=act30side&part=0#line-77"]')).toContainText('270 lines');
  await panel.getByRole('button', { name: /^Pramanix/ }).click();
  await expect(panel.locator('[href="/story/read?chapter=act30side&part=14#line-198"]')).toContainText('8 lines');
  await openNames(page, 'char_172_svrash');
  await panel.getByRole('button', { name: /^Enciodes/ }).click();
  await expect(panel.locator('[href="/story/read?chapter=act30side&part=0#line-148"]')).toContainText('359 lines');
});

test('Names fits nine labels and long aliases at 320px and restores the chosen row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const panel = await openNames(page, 'char_300_phenxi');
  await expect(panel.getByRole('button')).toHaveCount(9);
  const alias = panel.getByRole('button', { name: /The Liberi Formerly Known As Shimmering Vigil/ });
  await alias.click();
  await expect(alias).toBeInViewport();
  const link = panel.getByRole('link', { name: /Guide Ahead/ });
  await expect(link).toHaveAttribute('href', '/story/read?chapter=act16side&part=0#line-103');
  await expect(link).toBeInViewport();
  await expect.poll(() => panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
  await link.click();
  await expect(page.locator('[data-line="103"]')).toBeVisible();
  await page.goBack();
  await expect(alias).toHaveAttribute('aria-expanded', 'true');
  await expect(link).toBeInViewport();
});

test('chapter 17 displays one Hellagur portrait while the Solemn Soldier dialogue keeps its name', async ({ page }) => {
  const globalFiles: string[] = [];
  page.on('request', req => {
    if (/\/story-reader\/(people|npcs)\.json/.test(req.url())) globalFiles.push(req.url());
  });
  await page.goto('/story?view=list&chapter=main_17');
  const cast = page.locator('.story-episode-cast').first();
  await expect(cast.getByRole('link')).toHaveCount(4);
  expect(await cast.getByRole('link').evaluateAll(rows => rows.map(row => row.getAttribute('title'))))
    .toEqual(['Vasily', 'Hellagur', "Kal'tsit", 'Tulin']);
  await expect(cast.locator('a[title="Hellagur"]')).toHaveCount(1);
  await expect(cast.locator('a[title="Solemn Soldier"]')).toHaveCount(0);
  await expect(cast.locator('img[src*="Hellagur"]')).toHaveCount(1);
  const name = 'Solemn Soldier';
  await page.goto('/story/read?chapter=main_17&part=0#line-233');
  await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', '/story/people?person=main_17_Solemn%20Soldier');
  expect(globalFiles).toEqual([]);
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hellagur', exact: true })).toBeVisible();
  await showConnections(page);
  await page.getByRole('button', { name: 'Names', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Solemn Soldier/ })).toBeVisible();
  await page.getByRole('button', { name: 'Back to reader' }).click();
  await expect(page.locator('[data-line="233"]')).toBeVisible();
});

test('Witte keeps his chapter scene and transcript while the graph, search and preview share one dossier', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  const archiveIcon = /\/npc-icons\/Islam%20Witte\.webp$/;
  const archiveArt = /\/assets\/dyn\/avg\/characters\/avg_npc_076\.png$/;
  const dimensions = (img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight];
  await page.goto('/story?view=list&chapter=main_17');
  const portrait = page.locator('.story-episode-cast a[title="Witte"] img').first();
  await portrait.scrollIntoViewIfNeeded();
  // The pin keeps its existing thumbnail. A fresh compile has the scoped
  // archive claim and supplies the canonical icon here.
  await expect(portrait).toHaveAttribute('src', /\/(?:story-map\/portraits\/avg_npc_1984_1|npc-icons\/Islam%20Witte)\.webp$/);
  const icon = (await portrait.getAttribute('src'))!;
  await expect.poll(() => portrait.evaluate(dimensions)).toEqual([180, 180]);
  await page.goto('/story/read?chapter=main_17&part=3#line-118');
  const actor = page.locator('img[src*="avg_npc_1984_1%231%241.png"]').first();
  await expect.poll(() => actor.evaluate(dimensions)).toEqual([1348, 1348]);
  await expect(page.getByRole('link', { name: 'Witte', exact: true }).locator('img')).toHaveAttribute('src', icon);
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  const line = page.locator('#line-118 a');
  await expect(line).toHaveAttribute('href', '/story/people?person=main_17_Witte');
  await expect(line.locator('img')).toHaveAttribute('src', icon);
  const request = page.waitForRequest(archiveArt);
  await line.click();
  const selected = page.locator('[data-person="npc_Islam_Witte"][aria-current="true"]');
  await expect(selected.locator('img')).toHaveAttribute('src', archiveIcon);
  await expect(page.locator('[data-person="main_17_Witte"]')).toHaveCount(0);
  const profile = page.getByRole('region', { name: 'Islam Witte', exact: true });
  await expect(profile).toContainText('333 lines');
  const poseUrl = (await request).url();
  const find = page.getByRole('combobox', { name: 'Find a character' });
  await find.fill('Witte');
  const results = page.getByRole('option');
  await expect(results).toHaveCount(1);
  await expect(results).toContainText('Islam Witte');
  await expect(results.locator('img')).toHaveAttribute('src', archiveIcon);
  await find.press('Escape');
  if (localPortraits) {
    const pose = profile.locator('img');
    await expect(pose).toHaveAttribute('src', poseUrl);
    await expect(pose).toHaveCSS('object-fit', 'contain');
    await expect.poll(() => pose.evaluate(dimensions).then(([w, h]) => Math.max(w, h))).toBeGreaterThan(180);
    const size = await pose.evaluate(dimensions);
    await profile.getByRole('button', { name: 'View Islam Witte artwork' }).click();
    const full = page.getByRole('dialog', { name: 'Islam Witte artwork' }).locator('img');
    await expect(full).toHaveAttribute('src', poseUrl);
    await expect.poll(() => full.evaluate(dimensions)).toEqual(size);
    await page.keyboard.press('Escape');
  }
  await showConnections(page);
  await page.getByRole('button', { name: 'Names', exact: true }).click();
  const names = page.getByRole('region', { name: 'Names', exact: true });
  await names.getByRole('button', { name: /^Witte\s*296 lines/ }).click();
  const chapter = names.locator('[href="/story/read?chapter=main_17&part=3#line-118"]');
  await expect(chapter).toContainText('Critical Phase Transition');
  await expect(chapter).toContainText('160 lines');
  await expect(names.getByRole('link')).toHaveCount(4);
  await page.getByRole('button', { name: 'Back to reader' }).click();
  await expect(page.locator('#line-118')).toHaveAttribute('data-current', 'true');
});

test('profile artwork contains the complete pose above or beside the name and never substitutes an icon', async ({ page }) => {
  for (const [id, name] of [
    ['char_4182_oblvns', 'Togawa Sakiko'], ['char_4132_ascln', 'Ascalon'], ['char_4046_ebnhlz', 'Ebenholz'],
    ['act18side_Gertrude', 'Gertrude Strollo'], ['npc_Doctor', 'Doctor'],
  ]) {
    await page.goto('/story/people?person=' + id);
    const profile = page.getByRole('region', { name, exact: true });
    const art = profile.locator('img');
    await expect(art).toHaveCSS('object-fit','contain');
    await expect(art).not.toHaveAttribute('src', /-icons\//);
    if (id === 'npc_Doctor') await expect(art).toHaveAttribute('src', /\/avg_npc_048\.png$/);
    await expect.poll(() => art.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await profile.evaluate(card => {
      const box = card.getBoundingClientRect();
      const pose = card.querySelector('img')!.getBoundingClientRect();
      const name = card.querySelector('h1')!.getBoundingClientRect();
      return pose.top > box.top && pose.left >= box.left && pose.right <= box.right + 1 &&
        (pose.bottom <= name.top + 1 || pose.right <= name.left + 1);
    })).toBeTruthy();
  }
});

test('a failed pose and spoiler-gated art leave the People profile clear and its viewer available', async ({ page }) => {
  const doctorArt = /\/avg_npc_048\.png$/;
  await page.route(doctorArt, route => route.fulfill({ status: 503 }), { times: 1 });
  const failed = page.waitForResponse(doctorArt);
  await page.goto('/story/people?person=npc_Doctor');
  expect((await failed).status()).toBe(503);
  const doctor = page.getByRole('region', { name: 'Doctor', exact: true });
  await expect(doctor.getByRole('button', { name: 'View Doctor artwork' })).toBeVisible();
  await expect(doctor.locator('img')).toHaveCount(0);

  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/avg_npc_2129_1/')) requests.push(request.url()); });
  const archive = page.waitForResponse(r => r.url().endsWith('/story-reader/npcs.json'));
  await page.goto('/story/people?person=npc_Sui');
  await archive;
  const sui = page.getByRole('region', { name: 'Sui', exact: true });
  await expect(sui.locator('img')).toHaveCount(0);
  await sui.getByRole('button', { name: 'View Sui artwork' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sui artwork' });
  await expect(dialog.getByRole('button', { name: /Reveal artwork/ })).toBeVisible();
  expect(requests).toEqual([]);
});

test('People opens the operator panel from the pose, expand icon, keyboard and Bio', async ({ page, isMobile }) => {
  await page.goto('/story/people?person=char_4132_ascln');
  // The default operator can appear before the router applies the deep link.
  const profile = page.locator('section[data-operator="true"][aria-label="Ascalon"]');
  const trigger = profile.getByRole('button', { name: 'Preview Ascalon' });
  const pose = profile.locator('img');
  await expect(trigger).toBeVisible();
  await expect(pose).toBeVisible();
  await expect.poll(() => pose.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const { x, y } = await pose.evaluate(img => {
    const box = img.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const dialog = page.getByRole('dialog', { name: 'Ascalon' });
  const close = dialog.getByRole('button', { name: 'Close operator preview' });
  await expect(dialog).toContainText('Specialist');
  await expect.poll(() => dialog.locator('.gacha-preview-art-image').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await close.click();
  await expect(trigger).toBeFocused();
  await trigger.locator('svg').click();
  await expect(close).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await close.click();
  await showConnections(page);
  await page.getByRole('button', { name: 'Bio', exact: true }).click();
  const bio = page.getByRole('button', { name: 'Operator profile', exact: true });
  await bio.click();
  await expect(dialog).toContainText('Specialist');
  await page.keyboard.press('Escape');
  await expect(bio).toBeFocused();
});

test('People lets a reader dismiss slow operator artwork without reopening when scripts arrive', async ({ page }) => {
  await page.goto('/story/people?person=char_4132_ascln');
  const trigger = page.getByRole('button', { name: 'Preview Ascalon' });
  await expect(trigger).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/*.js', async route => {
    await gate;
    await route.continue();
  });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  try {
    await expect(dialog.getByRole('status')).toHaveText('Loading operator profile…');
    await expect(dialog.getByRole('img', { name: 'Ascalon' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  } finally { release(); }
  await page.waitForLoadState('networkidle');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await expect(dialog).toContainText('Specialist');
});

test('People keeps operator artwork usable after a failed popup download and retries on reopen', async ({ page }) => {
  await page.goto('/story/people?person=char_311_mudrok');
  const trigger = page.getByRole('button', { name: 'Preview Mudrock' });
  await expect(trigger).toBeVisible();
  await page.route('**/_next/static/chunks/*.js', route => route.abort(), { times: 1 });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Mudrock' });
  const pose = page.locator('section[data-operator] > img');
  await expect(dialog.getByRole('img', { name: 'Mudrock' })).toHaveAttribute('src', (await pose.getAttribute('src'))!);
  await expect(dialog.getByRole('status')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog).toContainText('Defender');
});

test('People replaces slow artwork with a single shared panel and keeps its pose if details fail', async ({ page }) => {
  await page.goto('/story/people?person=char_4132_ascln');
  const trigger = page.getByRole('button', { name: 'Preview Ascalon' });
  await expect(trigger).toBeVisible();
  await page.route('**/api/gacha-operator/Ascalon', route => route.fulfill({ status: 503 }));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/*.js', async route => {
    await gate;
    await route.continue();
  });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  try {
    await expect(dialog.getByRole('status')).toHaveText('Loading operator profile…');
    await expect(dialog.getByRole('img', { name: 'Ascalon' })).toBeVisible();
  } finally { release(); }
  await expect(dialog).toContainText('Details are unavailable');
  await expect(dialog).toHaveCount(1);
  await expect.poll(() => dialog.locator('.gacha-preview-art-image').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('NPC artwork opens inset, pans to every edge and restores the original fit', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 360, height: 480 } : { width: 1050, height: 900 });
  await page.goto('/story/people?person=act32side_Diaz');
  const trigger = page.getByRole('button', { name: 'View Diaz González artwork' });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  const view = dialog.locator('.image-viewport');
  const art = view.locator('img');
  // The portrait can finish loading before the archive supplies the full artwork.
  await expect(art).toHaveAttribute('src', /avg_npc_1214_1%231%241\.png$/);
  await expect(view).toHaveAttribute('aria-busy', 'false');
  await expect(art).toBeVisible();
  await expect(art).toHaveCSS('object-fit', 'contain');
  const bounds = () => art.evaluate(el => {
    const port = el.parentElement!;
    const canvas = port.parentElement!.getBoundingClientRect();
    const image = el.getBoundingClientRect();
    const frame = port.getBoundingClientRect();
    return {
      left: image.left - frame.left, right: frame.right - image.right,
      top: image.top - frame.top, bottom: frame.bottom - image.bottom,
      margin: Math.min(image.top - canvas.top, image.left - canvas.left, canvas.bottom - image.bottom, canvas.right - image.right),
      width: image.width, height: image.height,
    };
  });
  // Compare fitted geometry at rest, after the dialog's opening scale animation.
  await dialog.locator('.modal-box').evaluate(box => Promise.all(box.getAnimations().map(anim => anim.finished)).then(() => undefined));
  await expect.poll(async () => (await bounds()).margin).toBeGreaterThanOrEqual(7);
  const initial = await bounds();
  expect(initial.width).toBeCloseTo(initial.height, 0);
  await dialog.getByRole('button', { name: 'Zoom in' }).click();
  await expect(view).toHaveAttribute('data-zoom', '1.5');
  await view.focus();
  for (const [key, edge] of [['ArrowLeft', 'left'], ['ArrowUp', 'top'], ['ArrowRight', 'right'], ['ArrowDown', 'bottom']] as const) {
    for (let n = 0; n < 10; n++) await page.keyboard.press(key);
    expect(Math.abs((await bounds())[edge])).toBeLessThan(1);
  }
  await dialog.getByRole('button', { name: 'Fit artwork' }).click();
  await expect(view).toHaveAttribute('data-zoom', '1');
  expect(await bounds()).toEqual(initial);
  const close = dialog.getByRole('button', { name: 'Close artwork' });
  await close.click();
  await expect(trigger).toBeFocused();
});

test('NPC close control stays at the top right for short and wrapping names', async ({ page }) => {
  for (const id of ['act32side_Diaz', 'npc_Frost_(Alive_Until_Sunset)']) {
    await page.goto('/story/people?person=' + id);
    const trigger = page.locator('section[data-operator] button');
    await trigger.click();
    const dialog = page.getByRole('dialog');
    const close = dialog.getByRole('button', { name: 'Close artwork' });
    for (const [width, height] of [[1366, 768], [320, 568], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await expect(close).toBeInViewport();
      await expect.poll(() => close.evaluate(button => {
        const box = button.closest('.modal-box')!;
        const panel = box.getBoundingClientRect(), x = button.getBoundingClientRect();
        const title = box.querySelector('h2')!.getBoundingClientRect();
        return x.right <= panel.right && panel.right - x.right <= 16 && x.top >= panel.top &&
          x.top - panel.top <= 12 && x.left >= title.right && box.scrollWidth <= box.clientWidth;
      })).toBe(true);
    }
    await close.click();
    await expect(trigger).toBeFocused();
  }
});
