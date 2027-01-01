import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import portraits from '../../lib/story/storyPortraits.json';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(({ page }) => storyTimingFixture(page));

async function enter(page:Page, chapter:string, part:number, line:number, forward = false) {
  const first = forward ? line - 1 : line;
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + first);
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-line="' + first + '"]')).toBeVisible();
  if (forward) {
    await page.keyboard.press('ArrowRight');
    await expect(scene.locator('[data-line="' + line + '"]')).toBeVisible();
  }
  return scene;
}

const completePortrait = (name:string) =>
  'https://raw.githubusercontent.com/akgcc/arkdata/' + portraits.revision + '/assets/avg/characters/' + encodeURIComponent(name);

// Keep the source canvas proportions when testing framing without a network.
async function squarePortraits(page:Page) {
  await page.route(/\/avg\/characters\/.*\.png$/, route => {
    const side = route.request().url().includes('avg_npc_750_1%232%241') ? 512 : 1280;
    return route.fulfill({ contentType:'image/svg+xml',
      body:`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"/>` });
  });
}

test('Relaunch Anchor preloads and paints the complete Mon3tr expression on the Part 2 turn', async ({ page }) => {
  await squarePortraits(page);
  const root = process.env.STORY_READER_FIXTURE_DIR ?? 'public/story-reader';
  const available = existsSync(join(root, 'sandbox_2.json'));
  const headers = { 'Access-Control-Allow-Origin': '*' };
  // Replay the same timed shot on older pins which have no native sandbox chapter.
  await page.route(/\/story-reader\/sandbox_2(?:\/6)?\.json(?:\?.*)?$/, route => {
    const file = new URL(route.request().url()).pathname.split('/story-reader/')[1];
    if (available) return route.fulfill({ path:join(root, file), headers });
    const line = { kind:'narration', text:'Test' };
    const json = file === 'sandbox_2.json' ? {
      title:'Relaunch Anchor', revision:'a'.repeat(40), artRevision:portraits.replacements.revision,
      url:'https://arknights.timo.beer/story.html#sandbox&sandbox_2&0', minutes:1, cast:[], pairs:[],
      sections:[{ index:6, title:'Part 2', code:'', tag:'', path:'obt/sandboxperm/sandbox_2/sandbox_2_xb2amy',
        minutes:1, cast:[], pairs:[] }],
    } : [line, line, { ...line, cues:[{ kind:'tableau', at:3, duration:4,
      l:'avg_4179_monstr_1/avg_4179_monstr_1#4$1.png', r:'avg_1037_amiya3_1/avg_1037_amiya3_1#1$1.png' }] }];
    return route.fulfill({ json, headers });
  });
  const mon3tr = completePortrait('avg_4179_monstr_1#4$1.png');
  const scene = await enter(page, 'sandbox_2', 6, 1);
  await expect(page.locator('link[rel="preload"][as="image"][href="' + mon3tr + '"]')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  const shot = scene.locator('[data-story-tableau]');
  await expect(shot.locator('img[data-slot="l"]')).toHaveAttribute('src', mon3tr);
  await expect(shot.locator('img[data-slot="r"]')).toHaveAttribute('src', /ArknightsAssets2\/.+\/avg_1037_amiya3_1%231%241\.png$/);
  // The expressions in the original squares change around y=36.4% and
  // 20.6% respectively. Both faces should be level and clear of the tools.
  const cast = shot.locator('img[data-slot]');
  await expect.poll(() => cast.evaluateAll(imgs => imgs.filter(img => (img as HTMLImageElement).naturalWidth).length)).toBe(2);
  const [left, right] = await cast.evaluateAll(imgs => imgs.map(img => {
    const box = img.getBoundingClientRect();
    const side = Math.min(box.width, box.height);
    return { top:box.y + side * .247, face:box.y + side * (img.getAttribute('data-slot') === 'l' ? .364 : .206) };
  }));
  const toolbar = await page.getByRole('button', { name:'Focus reading' }).evaluate(node => node.getBoundingClientRect().bottom);
  expect(left.top).toBeGreaterThan(toolbar);
  expect(Math.abs(left.face - right.face)).toBeLessThan(5);
});

test('a pose survives cast handoffs and panels without applying the repair to compact creatures', async ({ page }) => {
  await squarePortraits(page);
  const scene = await enter(page, 'act42side', 17, 1);
  const old = completePortrait('avg_4179_monstr_1#6$1.png');
  await expect(scene.locator('img[data-slot="l"]')).toHaveAttribute('src', old);
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-story-passing-cast] img[data-slot="l"]')).toHaveAttribute('src', old);
  await expect(scene.locator('[data-story-tableau="0"] img[data-slot="l"]')).toHaveAttribute('src', old);
  await expect(scene.locator('img[data-slot="l"][src*="%233%241.png"]')).toHaveAttribute('src', completePortrait('avg_4179_monstr_1#3$1.png'));
  await enter(page, 'main_16', 22, 201);
  const inset = scene.locator('[data-story-panel="interlude"] img');
  await expect(inset).toHaveAttribute('src', completePortrait('avg_4179_monstr_1#10$1.png'));
  await expect(inset).toHaveJSProperty('naturalWidth', 1280);
  const y = await inset.evaluate(img => {
    const box = img.getBoundingClientRect(), panel = img.parentElement!.getBoundingClientRect();
    return (box.y + box.height * .364 - panel.y) / panel.height;
  });
  expect(y).toBeGreaterThan(.3);
  expect(y).toBeLessThan(.65);
  await enter(page, 'act47side', 5, 21);
  await expect(scene.locator('img[data-slot="m"]')).toHaveAttribute('src', completePortrait('avg_npc_2052_1#1$1.png'));
  await enter(page, 'act24side', 9, 73);
  await expect(scene.locator('img[data-slot="m"]')).toHaveAttribute('src', /ArknightsAssets2\/.+\/avg_npc_750_1%232%241\.png$/);
  await expect(scene.locator('img[data-slot="m"]')).toHaveAttribute('data-story-compact', '512');
});

test('the first slow expression after a seek keeps the painting until decode and clears on exit or failure', async ({ page }) => {
  const file = (n:number) => 'avg_4179_monstr_1#' + n + '$1.png';
  const url = (n:number) => completePortrait(file(n));
  // Hold two requests. Advance past the second one before it can finish.
  const slow = Promise.withResolvers<void>(), late = Promise.withResolvers<void>();
  const rows = [0,6,8,7,10,0,2,3,1].map((face, i) => ({
    kind:'narration', text:'Turn ' + i,
    frame:face ? { l:'avg_4179_monstr_1/' + file(face) } : {},
  }));
  await page.route(/\/story-reader\/act42side\/17\.json(?:\?.*)?$/, route =>
    route.fulfill({ json:rows, headers:{ 'Access-Control-Allow-Origin':'*' } }));
  await page.route(/\/avg\/characters\/avg_4179_monstr_1.*\.png$/, async route => {
    const src = route.request().url();
    if (src === url(8)) await slow.promise;
    if (src === url(7)) await late.promise;
    if (src === url(3)) return route.fulfill({ status:404 });
    const color = src === url(6) ? 'green' : 'blue';
    await route.fulfill({ contentType:'image/svg+xml', body:`<svg xmlns="http://www.w3.org/2000/svg"
      width="1816" height="1816"><rect width="100%" height="100%" fill="${color}"/></svg>` });
  });
  const scene = await enter(page, 'act42side', 17, 1);
  const left = scene.locator('img[data-slot="l"]'), outgoing = scene.locator('img[data-story-out]');
  const step = () => page.keyboard.press('ArrowRight');
  const decoded = async (n:number) => {
    await expect(left).toHaveAttribute('src', url(n));
    await expect(left).toHaveJSProperty('currentSrc', url(n));
    await expect(left).toHaveJSProperty('naturalWidth', 1816);
    await left.evaluate((img:HTMLImageElement) => img.decode());
  };
  await decoded(6);
  const before = await left.boundingBox();
  const clip = await page.evaluate(() => ({ x:Math.floor(innerWidth / 4), y:Math.floor(innerHeight / 3), width:8, height:8 }));
  const sample = () => page.screenshot({ clip, animations:'disabled' });
  const green = await sample();
  await step();
  await expect(left).toHaveAttribute('src', url(8));
  await expect(left).toHaveJSProperty('complete', false);
  expect(await left.boundingBox()).toEqual(before);
  expect(await sample()).toEqual(green);
  slow.resolve();
  await expect(outgoing).toHaveAttribute('src', url(6));
  await decoded(8);
  await expect(outgoing).toHaveCount(0);
  expect(await left.boundingBox()).toEqual(before);
  expect(await sample()).not.toEqual(green);
  await Promise.all([page.waitForRequest(url(7)), step()]);
  await expect(left).toHaveAttribute('src', url(7));
  await step();
  await decoded(10);
  late.resolve();
  await expect(outgoing).toHaveCount(0);
  await expect(left).toHaveAttribute('src', url(10));
  await step();
  await expect(scene.locator('[data-performer="l"]')).toHaveCount(0);
  await step();
  await decoded(2);
  await step();
  await expect(scene.locator('[data-performer="l"]')).toHaveCount(0);
  await step();
  await decoded(1);
});

test('paired speakers keep two portraits bright, separate from a neutral slot and a shake', async ({ page }) => {
  const scene = await enter(page, 'act14mini', 4, 84);
  const portraits = scene.locator('[data-performer]');
  const focus = () => portraits.evaluateAll(items => items.map(e => [e.getAttribute('data-performer'), getComputedStyle(e).filter]));
  expect(await focus()).toEqual([['l','none'], ['m','brightness(0.6)'], ['r','none']]);
  await enter(page, 'main_13', 24, 155);
  expect(await focus()).toEqual([['m','none']]);
  await expect(portraits.locator('img')).toHaveAttribute('src', /hodrer_1%237%241\.png$/);
  await enter(page, 'act27side', 9, 64, true);
  await expect(scene.locator('[data-story-shake]')).toHaveCSS('animation-name','story-shake');
  expect(await focus()).toEqual([['l','brightness(0.6)'],['r','none']]);
});

test('unfinished left slots move alongside delayed right slots and keep the final wait', async ({ page }) => {
  const scene = await enter(page, 'act23side', 4, 189, true);
  const tracks = scene.locator('[data-performer][data-story-track]');
  const starts = await tracks.evaluateAll(nodes => nodes.map(node => [
    parseFloat(getComputedStyle(node).animationDelay), node.getAttribute('data-performer'),
    Number(node.getAttribute('data-story-track')),
  ] as const).sort((a,b) => a[0] - b[0]));
  // Each pair starts half a second apart. All ten actions play before
  // the final three-second wait and the next speaker.
  expect(starts).toEqual([[0,'l',2],[.5,'r',3],[4.5,'l',2],[5,'r',2],[10.5,'m',1],[14.7,'m',0]]);
  await expect(scene.locator('[data-reader-dialogue]')).toHaveAttribute('data-story-dialogue-at','14.7');
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('slider', { name:'Jump to line' }).fill('190');
  await expect(scene.locator('[data-line="189"]')).toBeVisible();
  await expect(tracks).toHaveCount(0);
  await expect(scene.locator('[data-story-dialogue-at]')).toHaveCount(0);
});

test('a temporary focus pair lifts before the passing cast leaves and never replays on seek', async ({ page }) => {
  const scene = await enter(page, 'act23side', 6, 46, true);
  const passing = scene.locator('[data-story-passing-cast]');
  const filters = await passing.evaluate(root => {
    const cast = [...root.querySelectorAll('[data-performer]')];
    const animations = root.getAnimations({ subtree:true }).filter(a => a.id === 'story-cast-focus');
    animations.forEach(a => a.pause());
    return [1000,4750,6200].map(ms => {
      animations.forEach(a => { a.currentTime = ms; });
      return [...new Set(cast.filter(e => getComputedStyle(e).filter === 'brightness(0.6)')
        .map(e => e.getAttribute('data-performer')))];
    });
  });
  expect(filters).toEqual([[], ['m'], []]);
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('slider', { name:'Jump to line' }).fill('47');
  await expect(passing).toHaveCount(0);
  expect(await scene.evaluate(root => root.getAnimations({ subtree:true }).some(a => a.id === 'story-cast-focus'))).toBe(false);
});

test('the numbered background layers precede the cast and the steam overlay follows it', async ({ page }) => {
  const scene = await enter(page, 'act44side', 17, 50);
  const layers = scene.locator('[data-panel-plane], [data-performer]');
  const order = () => layers.evaluateAll(elements => elements.map(el => el.hasAttribute('data-panel-plane')
    ? el.getAttribute('data-panel-plane') + '/' + el.getAttribute('data-panel-layer') : el.getAttribute('data-performer')));
  expect(await order()).toEqual(['bgover/1','bgover/2','m']);
  await expect(layers.first().locator('[data-motif]')).toHaveAttribute('data-motif', /spotlight_02/);
  await expect(layers.nth(1).locator('img')).toHaveAttribute('src', /bg_black\.png/);
  await enter(page, 'act49side', 9, 197);
  expect(await order()).toEqual(['m','charover/1']);
  await expect(layers.last().locator('[data-motif]')).toHaveAttribute('data-motif', /steam_sw/);
});

test('three CG layers travel three quarters of the way at half time and settle on seek', async ({ page }) => {
  const scene = await enter(page, 'act51side', 2, 205, true);
  const items = scene.locator('[data-story-panel="cgitem"]');
  await expect(items).toHaveCount(3);
  expect(await items.evaluateAll(nodes => nodes.map(e => e.getAttribute('data-panel-layer')))).toEqual(['2','3','4']);
  const art = items.locator('[data-panel-bg]');
  const samples = await art.evaluateAll(nodes => nodes.map(node => {
    const animations = node.getAnimations().filter(a => a instanceof CSSAnimation &&
      ['story-panel-slide','story-panel-scale'].includes(a.animationName));
    animations.forEach(a => a.pause());
    return [500,2250,4000].map(ms => {
      animations.forEach(a => { a.currentTime = ms; });
      const style = getComputedStyle(node);
      return { x:parseFloat(style.translate), scale:parseFloat(style.scale) };
    });
  }));
  expect(samples).toHaveLength(3);
  for (const [i, [start, mid, end]] of samples.entries()) {
    expect(start.scale).toBe(i < 2 ? .9 : 1);
    expect(end.scale).toBe(1.2);
    expect(mid.scale).toBeCloseTo(i < 2 ? 1.125 : 1.15, 3);
    expect((mid.x - start.x) / (end.x - start.x)).toBeCloseTo(.75, 3);
  }
  const slider = page.getByRole('slider', { name:'Jump to line' });
  await slider.fill('205');
  await slider.fill('206');
  await expect(art.last()).toHaveCSS('scale', '1.2');
  await expect(scene.locator('[data-story-panel-turn]')).toHaveCount(0);
});

test('a timed recorder clear fades to zero while an immediate clear leaves no recorder', async ({ page }) => {
  const scene = await enter(page, 'act27side', 16, 55, true);
  const recorder = scene.locator('[data-story-panel="timer"]');
  await expect(recorder).toHaveAttribute('data-timer-clear','true');
  await expect(recorder).toHaveCSS('animation-duration','2s');
  expect(await recorder.evaluate(el => {
    const animation = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'story-panel-leave')!;
    animation.pause();
    return [0,1000,2000].map(ms => {
      animation.currentTime = ms;
      return Number(getComputedStyle(el).opacity);
    });
  })).toEqual([1,.5,0]);
  await page.keyboard.press('ArrowLeft');
  await expect(recorder).toBeVisible();
  await page.getByRole('slider', { name:'Jump to line' }).fill('56');
  await expect(recorder).toHaveCount(0);
  await enter(page, 'story_jnight_set_1', 0, 45, true);
  await expect(recorder).toHaveCount(0);
});
