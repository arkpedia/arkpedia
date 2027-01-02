import { expect, test } from '@playwright/test';
import { catalogueReader, LOCAL_STORY, storyReleaseUrl } from '../../lib/story/storyRelease';
import { motionFiles, storyMotionFixture } from './storyMotionFixture';

const soil = '/story/read?chapter=act21mini&part=0#line-';

const portrait = (head:string, width = 1024, height = width) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 128 128">' +
  head + '<rect x="48" y="16" width="32" height="100"/></svg>';
const high = '<ellipse cx="64" cy="11" rx="10" ry="10"/>';
const accessory = '<rect x="35" width="4" height="14"/><circle cx="64" cy="17" r="9"/>';
const headers = { 'Access-Control-Allow-Origin':'*' };

test('Warfarin keeps her framing across expressions without shrinking the next actor', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.route('**/avg/characters/**', route => route.fulfill({ headers, contentType:'image/svg+xml',
    // Change the second expression's outline to exercise the per-pose cache.
    body:portrait(route.request().url().includes('bldsk_1%231%24') ? high : accessory) }));
  await page.goto('/story/read?chapter=main_10&part=1#line-144');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  const actor = page.locator('img[data-slot="m"]');
  for (const [line, art, scale] of [[144, 'avg_171_bldsk_1%231%24', .86], [146, 'char_003_kalts', 1],
    [148, 'avg_171_bldsk_1%239%24', .86]] as const) {
    await seek.fill(String(line));
    await expect(actor).toHaveAttribute('src', new RegExp(art));
    await expect(actor).toBeVisible();
    await expect.poll(() => actor.evaluate(img => new DOMMatrix(getComputedStyle(img).transform).a)).toBeCloseTo(scale);
  }
});

test('new poses fit by silhouette and keep scripted zoom, masks and ordinary image fallback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  const rows = ['high','accessory','compact','wide','opaque','plain','zoom'].map((id, i) => ({
    kind:'narration', text:id, frame:{ m:'avg_npc_' + id + '.png', ...(i === 0 && { mask:{ m:[.2,.7] } }) },
    ...(id === 'zoom' && { cues:[{ kind:'actor', slot:'m', action:'zoom', duration:0, zoom:3 }] }),
  }));
  await page.route(/\/story-reader\/main_10\/1\.json(?:\?.*)?$/, route => route.fulfill({ json:rows, headers }));
  const requests:string[] = [];
  await page.route('**/avg/characters/**', route => {
    const id = route.request().url().split('avg_npc_').pop()?.split('.')[0] ?? '';
    requests.push(id);
    const art = id === 'accessory' ? accessory : id === 'opaque' ? '<rect width="128" height="128"/>' : high;
    return route.fulfill({ headers:id === 'plain' ? { 'Access-Control-Allow-Origin':'https://example.org' } : headers, contentType:'image/svg+xml',
      body:id === 'compact' ? portrait(art, 512) : portrait(art, 1024, id === 'wide' ? 720 : 1024) });
  });
  await page.goto('/story/read?chapter=main_10&part=1#line-0');
  const actor = page.locator('img[data-slot="m"]');
  for (const [line, row] of rows.entries()) {
    await page.getByRole('slider', { name:'Jump to line' }).fill(String(line + 1));
    await expect(actor).toHaveAttribute('src', new RegExp('avg_npc_' + row.text));
    await expect(actor).toBeVisible();
    const transform = await actor.evaluate(img => getComputedStyle(img).transform);
    expect(parseFloat(transform.split('(')[1])).toBeCloseTo(line === 0 ? .86 : 1);
    if (!line) await expect(page.locator('[data-story-silhouette]')).toHaveCSS('transform', transform);
    if (row.text === 'compact') await expect(actor).toHaveAttribute('data-story-compact', '512');
    if (row.text === 'zoom') await expect(page.locator('[data-performer="m"]')).toHaveCSS('scale','3');
  }
  expect(requests.filter(id => id === 'high')).toHaveLength(1);
  expect(requests.filter(id => id === 'plain')).toHaveLength(2);
});

test('Soil Sickness retains the masked opening, opaque mattes and positioned stickers after seeks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(soil + 0);
  const white = page.locator('[data-story-matte="white"]');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  for (const mode of ['Scene', 'Script']) {
    if (mode === 'Script') await page.getByRole('button', { name:mode, exact:true }).click();
    await seek.fill('1');
    await expect(white).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(white.locator('img')).toHaveCount(0);
    await expect(page.locator('[data-story-silhouette]')).toHaveCSS('filter', 'brightness(0)');
    await expect(page.locator('[data-slot="m"]')).toHaveCSS('mask-image', /linear-gradient.*30%.*60%/);
    await seek.fill('9');
    await expect(page.locator('[data-story-silhouette]')).toHaveCount(1);
    for (const n of [10, 14]) {
      await seek.fill(String(n));
      await expect(page.locator('[data-story-veil]')).toHaveCSS('opacity', '1');
      await expect(page.locator('[data-story-silhouette]')).toHaveCount(0);
    }
    await seek.fill('15');
    await expect(page.locator('[data-story-veil]')).toHaveCount(0);
    await seek.fill('147');
    const sticker = page.locator('[data-story-sticker]');
    await expect(sticker).toContainText('Traitors. Prey.');
    await expect(sticker).toHaveCSS('color', 'rgb(212, 31, 31)');
    await expect(sticker).toBeInViewport({ ratio: .99 });
    await expect(page.locator('[data-story-fade], [data-story-actor], [data-story-shake]')).toHaveCount(0);
  }
});

test('Soil Sickness shows the transient actor and slider, preserves the zoom and restores the later crop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(soil + 81);
  await expect(page.locator('[data-line="81"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-fade="slider"]')).toHaveCSS('animation-name', 'story-slider');
  await expect(page.locator('[data-story-tableau] [data-story-actor] img')).toHaveAttribute('src', /avg_npc_2325_1/);
  await expect(page.locator('[data-story-arrival] [data-story-actor]')).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('173');
  await seek.blur();
  await page.waitForTimeout(125); // The reader skips cues on turns less than 115 ms apart.
  await page.keyboard.press('ArrowRight');
  const camera = page.locator('[data-story-pan]');
  await expect(camera).toHaveCSS('animation-duration','35s');
  const scales = await camera.evaluate(el => {
    const pan = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'story-pan')!;
    pan.pause();
    return [0, 35000].map(time => { pan.currentTime = time; return new DOMMatrix(getComputedStyle(el).transform).a; });
  });
  expect(scales).toEqual([.9,.8]);
  await seek.fill('175');
  await expect(camera).toHaveCount(0);
  const background = page.locator('[data-story-focus]').first();
  await expect(background).toHaveCSS('transform', /^matrix\(0\.8,/);
  await seek.fill('207');
  await expect(background).toHaveCSS('transform', /^matrix\(1\.3,/);
  expect(await background.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).e / el.clientWidth)).toBeCloseTo(-300 / 1920);
});

test('the cinematic ending starts on Continue, can be cancelled or skipped, and never holds reduced motion', async ({ page }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto(soil + 211);
    await expect(page.locator('[data-line="211"]')).toBeVisible();
    const outro = page.locator('[data-story-ending]');
    await expect(outro).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    if (reducedMotion === 'no-preference') {
      await expect(outro.locator('[data-story-shake]')).toHaveCSS('animation-name','story-shake, story-shake');
      await expect(outro.locator('[data-story-shake]')).toHaveCSS('animation-delay', '0s, 3.5s');
      await expect(outro.locator('[data-story-veil]')).toHaveCSS('animation-name','story-cover');
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('[data-line="210"]')).toBeVisible();
      await expect(outro).toHaveCount(0);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(outro).toBeVisible();
      await page.keyboard.press('ArrowRight');
    }
    await expect(outro).toHaveCount(0);
    await expect(page).toHaveURL(/part=1#line-0$/);
  }
});

test('the closing shake and fade finish automatically without an extra input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(soil + 211);
  await expect(page.locator('[data-line="211"]')).toBeVisible();
  await page.getByRole('button', { name:'Next section', exact:true }).click();
  await expect(page.locator('[data-story-ending] [data-story-fade]')).toHaveCSS('background-color', 'rgb(138, 30, 58)');
  await expect(page).toHaveURL(/part=1#line-0$/, { timeout:9000 });
});

test('summer portraits keep a consistent scale alone, beside Amiya and in Script', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Match the source canvases without making the geometry check depend on GitHub.
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/**', route =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"/>' }));
  await page.goto('/story/read?chapter=act3d0&part=1#line-71');
  const seek = page.getByRole('slider', { name: 'Jump to line' });
  const width = (slot: string) => page.locator('img[data-slot="' + slot + '"]').evaluate(img => img.getBoundingClientRect().width);
  for (const mode of ['Scene', 'Script']) {
    if (mode === 'Script') await page.getByRole('button', { name: mode, exact: true }).click();
    await seek.fill('72');
    await expect(page.locator('img[data-slot="m"]')).toHaveAttribute('src', /char_002_amiya_2\.png$/);
    await expect.poll(() => width('m')).toBeGreaterThan(0);
    const regular = await width('m');
    await seek.fill('73');
    await expect.poll(async () => (await width('m')) / regular).toBeCloseTo(.72);
    for (const [line, file] of [[78, 'char_101_sora_summer.png'], [137, 'char_196_sunbr_summer.png']] as const) {
      await seek.fill(String(line));
      await expect(page.locator('img[data-slot="l"]')).toHaveAttribute('src', new RegExp(file + '$'));
      await expect(page.locator('img[data-slot="r"]')).toHaveAttribute('src', /char_002_amiya_2\.png$/);
      await expect.poll(async () => (await width('l')) / regular).toBeCloseTo(.72);
      await expect.poll(() => width('r')).toBeCloseTo(regular);
    }
  }
});

test('Chapter 17 opens with a single readable card and restores focus and curtains on a jump', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_17&part=0#line-0');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-card="sticker"] [data-line="0"]')).toBeVisible();
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('11');
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="11"]')).toBeVisible();
  await expect(scene.locator('[data-story-opening]')).toHaveCount(2);
  await expect(scene.locator('[data-story-lens="screen"][data-story-focus="1"]')).toHaveCount(1);
  await expect(scene.locator('[data-story-lens="cast"][data-story-focus="1"]')).toHaveCount(1);
  await expect(scene.locator('[data-story-actor="move"]')).toHaveCSS('animation-name', 'story-move');
  await seek.fill('40');
  await expect(scene.locator('[data-story-curtain]')).toHaveCount(0);
  await expect(scene.locator('[data-story-focus="1"]')).toHaveCount(0);
  await expect(scene.locator('[data-story-veil]')).toHaveCSS('opacity','0.5');
  await seek.fill('13');
  await expect(scene.locator('[data-story-curtain]')).toHaveCount(2);
  await expect(scene.locator('[data-story-opening], [data-story-actor], [data-story-fade]')).toHaveCount(0);
  await seek.fill('48');
  await expect(scene.locator('[data-reader-dialogue]')).toContainText('Spring 1077');
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(scene.locator('[data-reader-dialogue]')).toHaveCount(0);
  const transcript = page.locator('[data-reader-transcript]');
  await expect(transcript.locator('[data-line="47"]')).toContainText('Chernobog Research Institute, Ursus');
  await transcript.evaluate(el => { el.scrollTop += 230; });
  await expect(seek).toHaveValue('48');
});

test('Back, seeking and reduced motion keep the end of the camera move without restarting it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_17&part=1#line-182');
  await expect(page.locator('[data-line="182"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-pan]')).toHaveCSS('animation-name','story-pan');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-story-pan]')).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('184');
  const camera = page.locator('[data-story-focus]').first();
  await expect(camera).toHaveCSS('transform', /^matrix\(1\.2,/);
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="184"]')).toBeVisible();
  await expect(page.locator('[data-story-pan]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_17&part=19#line-111');
  await expect(page.locator('[data-line="111"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ambient="snow"]')).toBeVisible();
  expect(await page.getByRole('article', { name:'Scene' }).evaluate(el => el.getAnimations({ subtree:true }).length)).toBe(0);
  await seek.fill('142');
  await expect(page.locator('[data-story-ambient="snow"]')).toHaveCount(0);
});

test('a restored signal keeps its texture without replaying the scan on the next turn', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  for (const [chapter,part,start,motif,delay] of [
    ['act44side',5,63,'picturetube','2s'], ['main_16',15,42,'screendistortion','3s'],
  ] as const) {
    await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + (start - 1));
    await expect(page.locator('[data-line="' + (start - 1) + '"]')).toBeVisible();
    const signal = page.locator('[data-story-ambient="signal"][data-motif="' + motif + '"]');
    const scan = () => signal.evaluate(el => {
      const style = getComputedStyle(el,'::before');
      return [style.animationName,style.animationDelay];
    });
    await page.keyboard.press('ArrowRight');
    await expect.poll(scan).toEqual(['story-signal',delay]);
    const seek = page.getByRole('slider', { name:'Jump to line' });
    await seek.fill(String(start + 2));
    await seek.blur();
    await expect(page.locator('[data-line="' + (start + 1) + '"]')).toBeVisible();
    await expect.poll(scan).toEqual(['none','0s']);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-line="' + (start + 2) + '"]')).toBeVisible();
    await expect(page.locator('[data-story-turn] [data-motif="' + motif + '"]')).toBeVisible();
    expect(await scan()).toEqual(['none','0s']);
    expect(await signal.evaluate(el => getComputedStyle(el,'::before').backgroundImage)).toContain('repeating-linear-gradient');
  }
});

test('the Luo story resolves both archived scenes and its moving static portraits without a cross-origin canvas', async ({ page }) => {
  test.skip(!catalogueReader, 'Requires the supplemental reader package');
  await page.emulateMedia({ reducedMotion:'no-preference' });
  // Exercise delivery and stage placement with an inert substitute for
  // external art. No CORS header is required for an ordinary painted img.
  await page.route(/^https:\/\/(?:raw\.githubusercontent\.com|arknights\.wiki\.gg)\//, route =>
    route.request().resourceType() === 'image' ? route.fulfill({ contentType:'image/svg+xml',
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>' }) : route.fallback());
  const url = (part:number,line:number) => '/story/read?chapter=act13mini&part=' + part + '#line-' + line;
  for (const [part,line,slot,who] of [[0,177,'l','Ah_Gen'],[5,17,'m','Biu']] as const) {
    await page.goto(url(part,line-1));
    await expect(page.locator('[data-line="' + (line - 1) + '"]')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    const face = page.locator('[data-story-actor] img[data-slot="' + slot + '"][src*="/' + who + '.png"]');
    await expect(face).toBeAttached();
    await expect(face).toHaveAttribute('referrerpolicy','no-referrer');
    expect(await face.getAttribute('crossorigin')).toBeNull();
    await expect.poll(() => face.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBe(640);
  }
  await page.emulateMedia({ reducedMotion:'reduce' });
  for (const [part,line,image] of [[0,238,'i1'],[4,6,'i2']] as const) {
    await page.goto(url(part,line));
    await expect(page.locator('img[src$="/avgs/31_luo_' + image + '.png"]')).toBeVisible();
    await expect(page.locator('[data-story-pan]')).toHaveCount(0);
  }
});

test('IS7 keeps the Maylander portrait and stages the silent characters only on forward turns', async ({ page }) => {
  const sprite = (id: number) => {
    const file = 'avg_npc_' + id + '_1$1.png';
    return LOCAL_STORY ? '/local-story-sprites-v60/' + file : storyReleaseUrl('story-map/sprites/' + file);
  };
  await page.emulateMedia({ reducedMotion:'no-preference' });
  // Exercise the three real portraits. Keep the pinned remote stage art
  // available on hosts without public network access.
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/**', route =>
    route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"/>' }));
  await page.goto('/story/read?chapter=rogue_6&part=0#line-31');
  const agent = page.locator('img[data-slot="m"][src="' + sprite(2046) + '"]');
  const stage = page.getByRole('article', { name:'Scene' });
  const flashes = stage.locator('[data-story-tableau]');
  const arrival = stage.locator('[data-story-arrival]');
  const slider = page.getByRole('slider', { name:'Jump to line' });
  const next = page.getByRole('button', { name:'Next line', exact:true });
  for (const index of [26,27,29,34,35,31]) {
    await slider.fill(String(index + 1));
    await expect(page.locator('[data-line="' + index + '"]')).toBeVisible();
    await expect(agent).toBeVisible();
    expect(await agent.evaluate((img:HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('link[rel="preload"][href*="avg_npc_127"]')).toHaveCount(2);
  for (const mode of ['Scene','Script']) {
    if (mode === 'Script') {
      await page.getByRole('button', { name:mode, exact:true }).click();
      // These are two ordinary turns. The reader skips animation for taps within 115 ms.
      await page.waitForTimeout(125);
    }
    await next.click();
    await expect(page).toHaveURL(/#line-32$/);
    await expect(flashes).toHaveCount(2);
    await expect(flashes.first().locator('img[data-slot="m"]')).toHaveAttribute('src', /aphris_1%239%241\.png$/);
    await expect(flashes.last().locator('img[data-slot="l"]')).toHaveAttribute('src', sprite(1271));
    await expect(flashes.last().locator('img[data-slot="r"]')).toHaveAttribute('src', sprite(1272));
    const shots = await stage.evaluate(root => {
      const layers = [...root.querySelectorAll('[data-story-tableau], [data-story-arrival]')];
      const animations = layers.flatMap(layer => layer.getAnimations());
      animations.forEach(a => a.pause());
      // The opening blocker and reveal each hold for two seconds.
      // Aphris starts at 5s, the two guards at 8s, the speaker at 13s.
      return [5800,9300,14000].map(ms => {
        animations.forEach(a => { a.currentTime = ms; });
        return layers.map(el => Math.round(Number(getComputedStyle(el).opacity)));
      });
    });
    expect(shots).toEqual([[1,0,0],[0,1,0],[0,0,1]]);
    await expect(arrival.locator('img[data-slot="m"]')).toHaveAttribute('src', /npc_1663_1/);
    await slider.fill('32');
    await expect(flashes).toHaveCount(0);
  }
  await slider.fill('33');
  await expect(page).toHaveURL(/#line-32$/);
  await expect(flashes).toHaveCount(0);
  await slider.fill('32');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await next.click();
  await expect(page).toHaveURL(/#line-32$/);
  await expect(flashes).toHaveCount(0);
  await expect(arrival).toHaveCount(0);
});

test('radio panel crops the sprite and clears or restores on seek without claiming a cast slot', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act10mini&part=4#line-227');
  const radio = page.locator('[data-story-panel="cutin"]');
  await expect(radio).toHaveCSS('overflow', 'hidden');
  const sprite = radio.locator('img');
  await expect(sprite).toHaveAttribute('src', /avg_npc_012\.png/);
  await expect(sprite).not.toHaveAttribute('data-slot');
  await expect.poll(() => sprite.evaluate(el => el.clientWidth / el.parentElement!.clientWidth)).toBeGreaterThan(2);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('237');
  await expect(radio).toHaveCount(0);
  await seek.fill('231');
  await expect(radio).toBeVisible();
  await expect(page.locator('[data-story-panel-turn]')).toHaveCount(0);
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(radio).toBeVisible();
});

test('panorama moves to the last tile, respects seams and settles after a seek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act12d0&part=13#line-59');
  await expect(page.locator('[data-line="59"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const camera = page.locator('[data-story-pan]');
  await expect(camera).toHaveCSS('animation-duration','7s');
  const grid = page.locator('[data-story-panorama="2"]');
  await expect(grid.locator('img')).toHaveCount(2);
  const [first, last] = await camera.evaluate(el => {
    const pan = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'story-pan')!;
    pan.pause();
    return [1000, 8000].map(time => { pan.currentTime = time; return new DOMMatrix(getComputedStyle(el).transform).e; });
  });
  expect(first).toBeGreaterThan(0);
  expect(last).toBeLessThan(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('62');
  await expect(camera).toHaveCount(0);
  const [a, b] = await grid.locator('img').evaluateAll(imgs => imgs.map(i => i.getBoundingClientRect()));
  expect(Math.abs(a.right - b.left)).toBeLessThan(1);
  expect(b.right).toBeGreaterThanOrEqual(page.viewportSize()!.width - 1);
});

test('panel layers restore in script order and a hidden interlude can return with the same portrait', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act51side&part=0#line-53');
  const items = page.locator('[data-story-panel="cgitem"]');
  await expect(items).toHaveCount(3);
  expect(await items.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-panel-id'))))
    .toEqual(['cgitem_72_i01_2', 'cgitem_72_i01_1', 'cgitem_72_i01_3']);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('76');
  await expect(items).toHaveCount(0);
  await page.goto('/story/read?chapter=act18mini&part=5#line-235');
  const inset = page.locator('[data-story-panel="interlude"] img');
  await expect(inset).toHaveAttribute('src', /wisdel/);
  await seek.fill('239');
  await expect(inset).toHaveCount(0);
  await seek.fill('240');
  await expect(inset).toHaveAttribute('src', /wisdel/);
  await page.goto('/story/read?chapter=act46side&part=24#line-202');
  const square = page.locator('[data-panel-shape="square"]');
  await expect(square.locator('img')).toHaveAttribute('src', /mlyss/);
  const box = await square.boundingBox();
  expect(box!.width).toBeCloseTo(box!.height, 0);
});

test('the recorder panel runs only on forward turns and video cues never navigate away', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act27side&part=16#line-48');
  await expect(page.locator('[data-line="48"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const recorder = page.locator('[data-story-panel="timer"]');
  await expect(recorder).toHaveText('00:00');
  await expect(recorder).toHaveText(/00:0[1-9]/);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('56');
  await expect(recorder).toHaveCount(0);
  await seek.fill('54');
  await expect(recorder).toHaveText('00:00');
  await expect(recorder).not.toHaveAttribute('data-story-panel-turn');
  const { storyMotion } = await import('../../lib/story/storyMotion');
  const release = await storyMotionFixture(page);
  const local = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1';
  const films:string[] = [];
  page.on('request', request => {
    if (/\/(?:__local-story|story-motion)\/videos\//.test(request.url())) films.push(request.url());
  });
  await page.goto('/story/read?chapter=act45side&part=16#line-0');
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  const cue = page.locator('[data-story-trigger="video"]');
  const player = page.locator('[data-story-film-player="ss01"]');
  if (local || storyMotion?.film('ss01')) {
    await page.getByRole('button', { name:'In-game cutscene' }).click();
    const film = player.locator('video');
    if (local || motionFiles) {
      await expect.poll(() => film.evaluate((node:HTMLVideoElement) => node.videoWidth), { timeout:15000 }).toBeGreaterThan(0);
      expect(await film.evaluate((node:HTMLVideoElement) => node.paused && node.muted && node.controls)).toBe(true);
    } else {
      await expect(player.locator('[data-story-film-caption="ss01"]')).toContainText('Ave Mujica');
      await expect(film).toHaveCount(0);
      expect(release).toEqual(['videos/SS01.mp4.json']);
    }
    if (!local) await expect(player.locator('input[type="file"]')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/chapter=act45side&part=16#line-0$/);
    await page.keyboard.press('Escape');
    await expect(player).toHaveCount(0);
  } else {
    await expect(cue).toHaveCount(0);
    await expect(player).toHaveCount(0);
    await expect(page.locator('input[accept*="video"], input[webkitdirectory]')).toHaveCount(0);
    expect(films).toEqual([]);
  }
  await page.keyboard.press('ArrowRight');
  await expect(cue).toHaveCount(0);
  await expect(page.locator('[data-line="1"]')).toBeVisible();
  await expect(page).toHaveURL(/chapter=act45side&part=16#line-1$/);
});

test('the shutter uses transparent artwork and alternate portraits retain their own masks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_11&part=2#line-24');
  const shutter = page.locator('[data-story-veil]');
  await expect(shutter).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(shutter.locator('img')).toHaveAttribute('src', /blocker_movi\.png/);
  await page.goto('/story/read?chapter=act33side&part=7#line-0');
  await expect(page.locator('[data-slot="l"]')).toHaveAttribute('src', /avg_npc_1360_1/);
  await expect(page.locator('[data-slot="l"]')).toHaveCSS('mask-image', /linear-gradient/);
  await expect(page.locator('[data-slot="r"]')).toHaveCSS('mask-image', 'none');
  await page.goto('/story/read?chapter=act39side&part=0#line-266');
  await expect(page.locator('[data-story-focus]').first()).toHaveCSS('rotate', '180deg');
});

test('a terminal fade covers the scene before the later CG item cleanup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act29side&part=23#line-373');
  await expect(page.locator('[data-line="373"]')).toBeVisible();
  await expect(page.locator('[data-story-panel="cgitem"]')).toHaveAttribute('data-panel-id', 'cgitem_44_i18');
  await page.keyboard.press('ArrowRight');
  const ending = page.locator('[data-story-ending]');
  const cover = ending.locator('[data-story-veil]');
  await expect(cover).toHaveCSS('animation-name', 'story-cover');
  await expect(cover).toHaveCSS('animation-duration', '4s');
  await expect(cover).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  // The CG clear is two seconds after the blocking fade has reached black.
  await expect(ending.locator('[data-story-panel-passing="leave"]')).toHaveCount(0);
  const opacity = await cover.evaluate(node => {
    const fade = node.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'story-cover')!;
    fade.pause();
    return [0, 2000, 4000].map(ms => { fade.currentTime = ms; return Number(getComputedStyle(node).opacity); });
  });
  expect(opacity[0]).toBe(0);
  expect(opacity[1]).toBeGreaterThan(0);
  expect(opacity[1]).toBeLessThan(1);
  expect(opacity[2]).toBe(1);
  await page.keyboard.press('ArrowLeft');
  await expect(ending).toHaveCount(0);
  await expect(page.locator('[data-line="372"]')).toBeVisible();
});

test('a terminal panel dismissal is skippable and a battle cue has no extra turn', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_5&part=15#line-149');
  const cutin = page.locator('[data-story-panel="cutin"][data-panel-id="1"]');
  await expect(cutin).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const ending = page.locator('[data-story-ending]');
  await expect(cutin).toHaveAttribute('data-story-panel-passing', 'leave');
  await expect(cutin).toHaveCSS('animation-name', 'story-panel-expand, story-panel-swap');
  await expect(cutin).toHaveCSS('animation-direction', 'reverse, normal');
  await expect(cutin).toHaveCSS('animation-duration', '0.5s, 0.5s');
  const cover = ending.locator('[data-story-veil]');
  await expect(cover).toHaveCSS('animation-delay', '0.5s');
  await expect(cover).toHaveCSS('animation-duration', '2s');
  await page.keyboard.press('ArrowRight');
  await expect(ending).toHaveCount(0);
  await expect(page).toHaveURL(/chapter=main_5&part=16#line-0$/);
  await page.goto('/story/read?chapter=main_0&part=0#line-138');
  await expect(page.locator('[data-story-trigger="battleTutorial"]')).toHaveText('In-game battle tutorial');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/part=1#line-0$/);
});

test('cut-in expressions switch inside the same horizontal mask and settle to a cleared scene', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act16mini&part=1#line-259');
  await expect(page.locator('[data-line="259"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const shots = page.locator('[data-story-panel-passing="swap"]');
  await expect(shots).toHaveCount(2);
  const frames = await shots.evaluateAll(nodes => {
    const animations = nodes.map(node => node.getAnimations().find(a =>
      a instanceof CSSAnimation && a.animationName === 'story-panel-swap')!);
    for (const animation of animations) animation.pause();
    return [200, 600, 950].map(ms => {
      for (const animation of animations) animation.currentTime = ms;
      return nodes.filter(node => getComputedStyle(node).opacity === '1')
        .map(node => node.querySelector('img[data-panel-art]')!.getAttribute('src')!.split('/').pop());
    });
  });
  expect(frames).toEqual([['cutin_char_18.png'], ['cutin_char_19.png'], []]);
  await expect(shots.first()).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(shots.nth(1)).toHaveAttribute('data-panel-shape', 'horizontal');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('260');
  await seek.fill('261');
  await expect(shots).toHaveCount(0);
});

test('a direct seek restores and clears the cut-in independently from its background', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_13&part=3#line-4');
  const mask = page.locator('[data-panel-shape="vertical"]');
  const sprite = mask.locator('[data-panel-art]');
  await expect(sprite).toHaveAttribute('src', /\/dyn\/cutin\/characters\/cutin_char_2\.png$/);
  await expect(mask.locator('[data-panel-bg]')).toHaveAttribute('src', /warshipdeck\.png$/);
  await expect(mask.locator('[data-panel-bg]')).toHaveCSS('scale', '1.9');
  await expect(sprite).toHaveCSS('scale', '1');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('10');
  await expect(mask).toHaveCount(0);
  await seek.fill('7');
  await expect(sprite).toHaveCount(1);
  await expect(page.locator('[data-story-panel-turn]')).toHaveCount(0);
});
