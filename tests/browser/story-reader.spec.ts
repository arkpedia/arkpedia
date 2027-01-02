import { test, expect } from '@playwright/test';
import { showFullScript } from './storyScriptFixture';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { READER_BOOKMARKS_EVENT, READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';

test('Bolívar Diagnosed opens all seven native episodes even when the source catalogue lags', async ({ page }) => {
  await page.goto('/story?chapter=act21mini');
  const parts = page.locator('.story-chapter-dialog .story-chapter-name');
  await expect(parts).toHaveCount(7);
  await expect(parts.first()).toHaveText('Soil Sickness');
  await expect(parts.last()).toHaveText('Dissociative Fugue');
  for (let i = 0; i < 7; i++) await expect(parts.nth(i)).toHaveAttribute('href', '/story/read?chapter=act21mini&part=' + i);
  await parts.first().click();
  await expect(page).toHaveURL(/\/story\/read\?chapter=act21mini&part=0/);
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="1"]')).toBeVisible();
});

test('Mateo’s NPC and People links land on the same spoken line of Bolívar Diagnosed', async ({ page }) => {
  const destination = '/story/read?chapter=act21mini&part=2#line-174';
  await page.goto('/npcs?q=Mateo');
  await page.getByRole('button', { name: 'View Mateo artwork', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Mateo artwork' });
  const details = dialog.getByRole('button', { name: 'Details' });
  if (await details.isVisible()) await details.click();
  const fromNpc = dialog.getByRole('link', { name: /Bolívar Diagnosed/ });
  await expect(fromNpc).toHaveAttribute('href', destination);
  await fromNpc.click();
  await expect(page.locator('[data-line="174"]')).toBeVisible();
  await page.goto('/story/people?person=npc_Mateo');
  await expect(page.locator('[data-network] [aria-current="true"]')).toHaveAttribute('data-person', 'npc_Mateo');
  const toggle = page.getByRole('button', { name: 'Show connections, journey and bio' });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole('button', { name: 'Journey', exact: true }).click();
  const fromPeople = page.getByRole('region', { name: 'Journey' }).getByRole('link', { name: /Bolívar Diagnosed/ });
  await expect(fromPeople).toHaveAttribute('href', destination);
  await fromPeople.click();
  await expect(page.locator('[data-line="174"]')).toBeVisible();
});

test('scene to script keeps the spoken line, mode and chapter progress', async ({ page }) => {
  await page.goto('/story/read?chapter=act11d0&part=0#line-4');
  const button = (name: string) => page.getByRole('button', { name, exact:true });
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-line="4"]')).toHaveText('Schultz?');
  await expect(scene.locator('img[data-slot="l"]')).toHaveAttribute('src', /avg_npc_069_2\.png$/);
  await expect(scene.locator('img[data-slot="r"]')).toHaveAttribute('src', /avg_npc_066_2\.png$/);
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="5"]')).toContainText('Uncle');
  await page.keyboard.press('ArrowLeft');
  await expect(scene.locator('[data-line="4"]')).toBeVisible();
  await button('Turn the page').click();
  await expect(scene.locator('[data-line="5"]')).toBeVisible();
  await button('Next line').click();
  await button('Previous line').click();
  await page.getByRole('slider', { name:'Jump to line' }).fill('46');
  await button('Script').click();
  await expect(page.locator('#line-45')).toBeInViewport();
  await expect(button('Scene')).toBeInViewport();
  await page.reload();
  await expect(page.locator('#line-45')).toBeInViewport();
  await button('Scene').click();
  await expect(scene.locator('[data-line="45"]')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
  await button('Mark as read').click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_PROGRESS_KEY)).toEqual({ act11d0:[0] });
  await button('Next').click();
  await expect(scene.locator('[data-line="0"]')).toBeVisible();
  await expect(page).toHaveURL(/part=1$/);
});

test('a text retry, broken illustration and saved place leave the reader usable', async ({ page }) => {
  await page.route('**/story-reader/act30side/0.json', route => route.fulfill({ status:503 }), { times:1 });
  await page.route('**/assets/dyn/avg/**', route => route.fulfill({ status:404 }));
  await page.goto('/story/read?chapter=act30side&part=0');
  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toContainText('could not load');
  await expect(main.getByRole('link', { name:/Timo/ })).toHaveAttribute('href', /#side&act30side&0$/);
  await main.getByRole('button', { name:'Retry' }).click();
  await main.getByRole('slider').fill('199');
  await expect(main.locator('[data-line="198"]')).toContainText('snore');
  await page.reload();
  await expect(main.locator('[data-line="198"]')).toContainText('snore');
  await expect(main.getByRole('link', { name:'Leto' })).toHaveAttribute('href', /person=char_194_leto/);
  await page.keyboard.press('ArrowRight');
  await expect(main.locator('[data-line="199"]')).toBeVisible();
});

test('edge-to-edge scenes keep navigation operable on short screens and restore hidden controls', async ({ page }) => {
  await page.goto('/story/read?chapter=act40side&part=1#line-9');
  const scene = page.getByRole('article',{name:'Scene'});
  const picker = page.getByRole('combobox',{name:'Story section'});
  await expect(scene.locator('[data-line="9"]')).toBeVisible();
  for (const [width, height] of [[420,365],[320,568],[568,320],[390,844],[1366,768]]) {
    await page.setViewportSize({width,height});
    await expect.poll(async () => {
      const top = (await page.locator('.story-site-header').boundingBox())!.height;
      const rect = (await scene.boundingBox())!;
      return { width: rect.width, height: rect.y + rect.height, belowHeader: top > 0 && rect.y === top };
    }).toEqual({ width, height, belowHeader: true });
    await expect(page.getByRole('slider',{name:'Jump to line'})).toBeInViewport({ratio:.98});
    await picker.click();
    const list = page.getByRole('listbox',{name:'Story section'});
    await expect(list).toBeVisible();
    await page.keyboard.press('h');
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(picker).toBeFocused();
  }
  await picker.focus();
  await page.keyboard.press('h');
  await expect(picker).toBeHidden();
  await expect(page.locator('.story-site-header')).toBeHidden();
  await expect.poll(() => scene.boundingBox()).toMatchObject({ width:1366,height:768,x:0,y:0 });
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="10"]')).toBeVisible();
  await page.getByRole('button',{name:'Show navigation'}).click();
  await expect(picker).toBeInViewport();
  const seek = page.getByRole('slider',{name:'Jump to line'});
  await seek.fill('22');
  await seek.focus();
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="22"]')).toBeVisible();
  await page.keyboard.press('h');
  await expect(seek).toBeHidden();
  await page.keyboard.press('/');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Escape');
  await expect(page.locator('.site-search-dialog')).toHaveCount(0);
  await expect(seek).toBeVisible();
  await expect(page.getByRole('link',{name:'Exit to Arkpedia'})).toHaveAttribute('href','/');
});

test('large type on a long passage exposes keyboard scrolling and resets the indicator on each turn', async ({ page }) => {
  await page.setViewportSize({ width:320,height:568 });
  await page.goto('/story/read?chapter=story_lava_set_1&part=0#line-187');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-line="187"]')).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByRole('button',{name:'Increase text size'}).click();
  const region = scene.getByRole('region');
  await expect(scene.locator('[data-below]')).toBeVisible();
  await region.hover();
  await page.mouse.wheel(0, 72);
  await expect.poll(() => region.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await expect(scene.locator('[data-line="187"]')).toBeVisible();
  await region.focus();
  await page.keyboard.press('End');
  await expect(scene.locator('[data-below]')).toHaveCount(0);
  await page.setViewportSize({width:568,height:320});
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="188"]')).toBeVisible();
  await expect(scene.locator('[data-below]')).toBeVisible();
  expect(await region.evaluate(element => element.scrollTop)).toBe(0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="190"]')).toBeVisible();
  await expect(scene.locator('[data-below]')).toHaveCount(0);
});

test('Script keeps the passage under the reader through rotation, type and focus changes', async ({ page }) => {
  await page.setViewportSize({ width:1366, height:768 });
  await page.goto('/story/read?chapter=act11d0&part=17#line-98');
  const button = (name:string) => page.getByRole('button', { name, exact:true });
  await button('Script').click();
  await showFullScript(page);
  await expect(page.locator('#line-98')).toBeInViewport();
  const passage = page.locator('#line-137');
  const aligned = async () => {
    await expect.poll(() => passage.evaluate(row => {
      const box = row.getBoundingClientRect();
      const viewport = row.closest('article')!.getBoundingClientRect();
      return Math.abs(box.top - viewport.top);
    })).toBeLessThan(3);
    await expect(page).toHaveURL(/#line-137$/);
  };
  await passage.evaluate(row => row.scrollIntoView({block:'center',behavior:'instant'}));
  await expect(page.locator('[data-line="98"]')).toBeVisible();
  await expect(page).toHaveURL(/#line-98$/);
  await passage.getByRole('button').click();
  await expect(passage.getByRole('button')).toHaveAttribute('aria-current','step');
  await expect(page.locator('[data-line="137"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#line-138 button')).toHaveAttribute('aria-current','step');
  await page.keyboard.press('ArrowLeft');
  await expect(passage.getByRole('button')).toBeFocused();
  for (const [width,height] of [[390,844],[844,390],[320,568]]) {
    await page.setViewportSize({width,height});
    await aligned();
  }
  for (let i = 0; i < 4; i++) {
    await button('Increase text size').click();
    await aligned();
  }
  await button('Focus reading').click();
  await aligned();
  await expect(page.locator('[data-line-controls]')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="138"]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await button('Show navigation').click();
  await aligned();
  await button('Scene').click();
  await expect(page.locator('[data-line="137"]')).toBeVisible();
});

test('the scene stays above a free-scrolling transcript, with a direct jump back to the spoken line', async ({ page }) => {
  await page.goto('/story/read?chapter=main_0&part=0#line-37');
  const scene = page.getByRole('article', {name:'Scene'});
  const text = page.getByRole('article', {name:'Story text'});
  await page.getByRole('button', {name:'Script', exact:true}).click();
  await showFullScript(page);
  await expect(page.locator('#line-37')).toBeInViewport();
  for (const [width,height] of [[1440,950],[390,844],[568,320],[320,568]]) {
    await page.setViewportSize({ width,height });
    // Read both edges in the same frame while the responsive headers resize.
    const [box, transcript] = await scene.or(text).evaluateAll(articles =>
      articles.map(el => el.getBoundingClientRect().toJSON()));
    expect(box!.width).toBe(width);
    expect(box!.width).toBeGreaterThan(box!.height);
    expect(transcript!.y).toBeCloseTo(box!.height + box!.y, 0);
    expect(transcript!.height).toBeGreaterThanOrEqual(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // The row can already be aligned before ResizeObserver finishes
    // restoring the active line. Scroll only after that resize has painted.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect.poll(() => text.locator('#line-37').evaluate(row =>
      Math.abs(row.getBoundingClientRect().top - row.closest('article')!.getBoundingClientRect().top)
    )).toBeLessThan(3);
    await text.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await expect(page.locator('#line-138')).toBeInViewport();
    await expect(scene.locator('[data-reader-dialogue]')).toHaveCount(0);
    await expect(text.locator('#line-37')).toHaveAttribute('data-current', 'true');
    await expect(page).toHaveURL(/#line-37$/);
    await page.getByRole('button', {name:'Return to current line'}).click();
    await expect(page.locator('#line-37')).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  }
  await page.locator('#line-45 button').click();
  await expect(text.locator('#line-45')).toHaveAttribute('data-current', 'true');
  await expect(scene.locator('img[data-slot="m"]')).toHaveAttribute('src', /char_002_amiya_6\.png$/);
  await expect(page.locator('#line-45 a')).toHaveAttribute('href', /person=char_002_amiya/);
  await page.getByRole('button',{ name:'Scene', exact:true }).click();
  await expect(scene.locator('[data-line="45"]')).toBeVisible();
});

for (const mode of ['Scene','Script']) test(mode + ' keeps the last chevron stable, and an explicit turn starts the next section', async ({ page }) => {
  const button = (name:string) => page.getByRole('button', { name, exact:true });
  await page.goto('/story/read?chapter=main_0&part=0#line-37');
  if (mode === 'Script') await button(mode).click();
  const seek = page.getByRole('slider', { name:'Jump to line' });
  const controls = page.locator('[data-line-controls]');
  await expect(controls).toBeVisible();
  const next = controls.getByRole('button', { name:'Next line' });
  const right = await next.boundingBox();
  const track = await seek.boundingBox();
  await seek.fill('139');
  await expect(page.locator('[data-line="138"]')).toBeVisible();
  const end = controls.getByRole('button', { name:'Next section' });
  expect(await end.boundingBox()).toEqual(right);
  expect(await seek.boundingBox()).toEqual(track);
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
  if (mode === 'Script') {
    await button('Focus reading').click();
    await expect(controls).toBeHidden();
    await expect(seek).toBeHidden();
    await expect(page.getByRole('link',{ name:/Game script source/ })).toBeHidden();
    await page.keyboard.press('ArrowRight');
  } else await end.click();
  await expect(page).toHaveURL(/chapter=main_0&part=1#line-0$/);
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_PROGRESS_KEY)).toEqual({ main_0:[0] });
  if (mode === 'Script') {
    await expect(controls).toBeHidden();
    await expect(page.locator('#line-0 button')).toHaveAttribute('aria-current','step');
    await button('Show navigation').click();
  }
  await expect(button(mode)).toHaveAttribute('aria-pressed', 'true');
});

test('a tap past the last scene follows one authored chapter path even without writable storage', async ({ page }) => {
  await page.addInitScript(key => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Full', 'QuotaExceededError');
      save.call(this, name, value);
    };
  }, STORY_PROGRESS_KEY);
  await page.goto('/story/read?chapter=main_0&part=16#line-59');
  await expect(page.getByRole('button',{ name:'Next chapter' })).toBeVisible();
  await page.getByRole('button',{ name:'Turn the page' }).click();
  await expect(page).toHaveURL(/chapter=main_1&part=0#line-0$/);
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText:'could not save' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-line="59"]')).toBeVisible();
});

test('wheel gestures turn once, reverse and leave native transcript and long speech scrolling intact', async ({ page }) => {
  await page.goto('/story/read?chapter=main_0&part=0#line-37');
  const line = (n:number) => page.locator('[data-line="' + n + '"]');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(line(37)).toBeVisible();
  const point = await page.getByRole('button', {name:'Turn the page'}).boundingBox();
  await page.mouse.move(point!.width / 2, point!.y + point!.height * .34);
  await page.mouse.wheel(0, 96);
  await expect(line(38)).toBeVisible();
  await page.mouse.wheel(0, -128);
  await expect(line(37)).toBeVisible();
  await page.getByRole('button', { name:'Focus reading' }).click();
  await scene.evaluate(article => {
    for (const deltaY of [1, 9, 22, 64, 52, 40, 18, 4]) article.dispatchEvent(new WheelEvent('wheel',{ deltaY, bubbles:true }));
  });
  await expect(line(38)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{ name:'Script', exact:true }).click();
  const pane = page.getByRole('article', { name:'Story text' });
  const before = await pane.evaluate(node => node.scrollTop);
  await pane.hover();
  await page.mouse.wheel(0, 450);
  await expect.poll(() => pane.evaluate(node => node.scrollTop)).toBeGreaterThan(before + 200);
  await expect(line(38)).toBeVisible();
  await page.getByRole('slider', {name:'Jump to line'}).fill('139');
  await page.mouse.move(point!.width / 2, 138);
  await page.mouse.wheel(0, 200);
  await expect(line(138)).toBeVisible();
  await expect(page).toHaveURL(/part=0#line-138$/);
});

test('line cues act on the artwork, with instant reduced motion and no replay on a jump', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_0&part=0#line-44');
  await expect(page.locator('[data-line="44"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-shake]')).toHaveCSS('animation-name', 'story-shake');
  await expect(page.locator('[data-story-fade]')).toHaveCSS('animation-name', 'story-wash');
  const seek = page.getByRole('slider', {name:'Jump to line'});
  await seek.fill('53');
  await expect(page.locator('[data-story-shake]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await seek.fill('52');
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="52"]')).toBeVisible();
  expect(await page.getByRole('article', {name:'Scene'}).evaluate(el => el.getAnimations({ subtree:true }).length)).toBe(0);
});

test('late position restores yield to deliberate reading and explicit deep links', async ({ page }) => {
  const restore = (line:number) => page.evaluate(({ key, event, line }) => {
    localStorage.setItem(key, JSON.stringify([['main_0',0,line]]));
    window.dispatchEvent(new Event(event));
  }, {key:READER_BOOKMARKS_KEY, event:READER_BOOKMARKS_EVENT, line});
  const line = (index:number) => page.locator('[data-line="' + index + '"]');
  await page.goto('/story/read?chapter=main_0&part=0');
  await expect(line(0)).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), READER_BOOKMARKS_KEY)).toBeNull();
  await restore(37);
  await expect(line(37)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(line(38)).toBeVisible();
  await restore(48);
  await expect(line(38)).toBeVisible();
  await page.goto('/story/read?chapter=main_0&part=1');
  await expect(line(0)).toBeVisible();
  await page.goto('/story/read?chapter=main_0&part=0#line-0');
  await expect(line(0)).toBeVisible();
  await restore(53);
  await expect(line(0)).toBeVisible();
  await expect(page).toHaveURL(/#line-0$/);
});

test('touch swipes on the scene turn exactly once and do not follow through into another part', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium touch emulation');
  await page.setViewportSize({ width:390, height:844 });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled:true });
  const swipe = async (y:number, to:number) => {
    await session.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x:180, y }] });
    await session.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{ x:180, y:to }] });
    await session.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  };
  await page.goto('/story/read?chapter=main_0&part=0#line-137');
  const line = (index:number) => page.locator('[data-line="' + index + '"]');
  await expect(line(137)).toBeVisible();
  await swipe(430, 240);
  await expect(line(138)).toBeVisible();
  await swipe(430, 240);
  await expect(line(138)).toBeVisible();
  await swipe(240, 430);
  await expect(line(137)).toBeVisible();
  await page.getByRole('button',{ name:'Script', exact:true }).click();
  await swipe(241, 155);
  await expect(line(138)).toBeVisible();
  await expect(page).toHaveURL(/part=0#line-138$/);
  await page.getByRole('button',{name:'Turn the page'}).click();
  await expect(page).toHaveURL(/part=1#line-0$/);
});

test('same-section links move the scene, transcript and bookmark without refetching or accepting invalid lines', async ({ page }) => {
  const base = '/story/read?chapter=main_0&part=0';
  await page.goto(base + '#line-37');
  const line = (n: number) => page.locator(`[data-line="${n}"]`);
  await expect(line(37)).toBeVisible();
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/story-reader/main_0/0.json')) requests.push(request.url());
  });
  const bookmark = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!)[0], READER_BOOKMARKS_KEY);
  const history = await page.evaluate(() => window.history.length);
  await page.goto(base + '#line-45');
  await expect(line(45)).toBeVisible();
  await expect.poll(bookmark).toEqual(['main_0', 0, 45]);
  expect(await page.evaluate(() => window.history.length)).toBe(history + 1);
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  await page.evaluate(() => { location.hash = '#line-71'; });
  await expect(page.locator('#line-71 button')).toHaveAttribute('aria-current', 'step');
  await expect(line(71)).toBeVisible();
  for (const fragment of ['#line-500000', '#line-4x', '#line--1', '#notes']) {
    await page.evaluate(hash => new Promise<void>(resolve => {
      window.addEventListener('hashchange', () => resolve(), { once: true });
      location.hash = hash;
    }), fragment);
    await expect(line(71)).toBeVisible();
    await expect.poll(bookmark).toEqual(['main_0', 0, 71]);
  }
  await page.evaluate(() => { location.hash = '#line-0'; });
  await expect(line(0)).toBeVisible();
  await expect.poll(bookmark).toEqual(['main_0', 0, 0]);
  expect(requests).toEqual([]);
});

test('site search and its keyboard commands leave dialogue and focus mode alone', async ({ page }) => {
  await page.goto('/story/read?chapter=main_0&part=0#line-37');
  const line = page.locator('[data-line="37"]');
  await expect(line).toBeVisible();
  const trigger = page.locator('.story-site-header .site-search-trigger:visible').first();
  await trigger.click();
  const search = page.locator('.site-search-dialog input');
  await expect(search).toBeFocused();
  await search.press('h');
  await search.press('ArrowRight');
  await search.press('Escape');
  await expect(search).toBeHidden();
  await expect(line).toBeVisible();
  await expect(trigger).toBeVisible();
  await trigger.press('ArrowRight');
  await expect(line).toBeVisible();
  await page.getByRole('button', { name: 'Next line', exact: true }).click();
  await expect(page.locator('[data-line="38"]')).toBeVisible();
});
