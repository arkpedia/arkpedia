import { expect, test, type Locator, type Page } from '@playwright/test';
import { join } from 'node:path';

const pin = process.env.STORY_READER_FIXTURE_DIR;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (req.resourceType() === 'media' || /story-audio|local-story-library|\.(?:mp3|wav|m4a|ogg|aac|opus)$/i.test(url.pathname)) {
      return route.abort();
    }
    const script = /\/story-reader\/([\w-]+(?:\/\d+)?\.json)$/.exec(url.pathname);
    if (pin && script) return route.fulfill({ path:join(pin, script[1]), contentType:'application/json',
      headers:{ 'Access-Control-Allow-Origin':'*' } });
    if (req.resourceType() === 'image' && url.protocol === 'https:') {
      return route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>' });
    }
    if (pin && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
});

async function turn(page:Page, chapter:string, part:number, line:number) {
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + (line - 1));
  await expect(page.locator('[data-line="' + (line - 1) + '"]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
}

function samples(target:Locator, times:number[]) {
  return target.evaluate((node, at) => {
    const animations = node.getAnimations().filter(a => a.id === 'story-focus' ||
      a instanceof CSSAnimation && ['story-tone','story-pan','story-rotate'].includes(a.animationName));
    if (!animations.length) throw Error('Expected camera or focus motion');
    return at.map(time => {
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = time;
      }
      const style = getComputedStyle(node), matrix = new DOMMatrix(style.transform);
      return { blur:parseFloat(/blur\(([^)]+)/.exec(style.filter)?.[1] ?? '0'),
        gray:parseFloat(/grayscale\(([^)]+)/.exec(style.filter)?.[1] ?? '0'),
        angle:parseFloat(style.rotate) || 0, x:Math.round(matrix.e * 1920 / node.clientWidth), scale:[matrix.a, matrix.d] };
    });
  }, times);
}

async function settled(page:Page, line:number) {
  await page.getByRole('slider', { name:'Jump to line' }).fill(String(line));
  await page.getByRole('slider', { name:'Jump to line' }).fill(String(line + 1));
  await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
  await expect(page.locator('[data-story-pan], [data-story-rotate], [data-story-filter], [data-story-lens]')).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.id === 'story-focus').length)).toBe(0);
}

const screen = '[data-story-lens="screen"]';
const cast = '[data-story-lens="cast"][data-story-focus]';

for (const theme of ['light','dark']) test.describe('camera playback · ' + theme, () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  });

  test('all color and blur transitions keep their own surface and clear on seek', async ({ page }) => {
    await turn(page, 'act11mini', 0, 108);
    expect(await page.evaluate(() => document.documentElement.dataset.theme ?? 'dark')).toBe(theme);
    const tone = await samples(page.locator('[data-story-filter]'), [1000, 4000, 7000, 10000, 16000]);
    expect(tone.map(t => t.gray)).toEqual([0, .8, .7, .7, 0]);
    await settled(page, 108);
    await turn(page, 'act34side', 5, 18);
    const actors = await samples(page.locator(cast), [1000, 2000, 6100, 9500]);
    expect(actors.map(t => t.blur)).toEqual([0, 4, 2, 0]);
    expect((await samples(page.locator(screen), [2000, 8000])).map(t => t.blur)).toEqual([0, 5]);
    await settled(page, 18);
    await expect(page.locator('[data-story-focus]').first()).toHaveCSS('filter', 'blur(5px)');
    await turn(page, 'act49side', 2, 198);
    const transient = page.locator('[data-story-backdrop="backgrounds/70_g1_tjoutside.png"] [data-story-lens]');
    expect((await samples(transient, [1000, 3000, 6700, 9200])).map(t => t.blur)).toEqual([0, 5, 2.5, 5]);
    expect(await transient.evaluate(node => node.getAnimations().find(a => a.id === 'story-focus')?.effect?.getComputedTiming().endTime))
      .toBe(10000);
    expect((await samples(page.locator(screen), [10300, 12500])).map(t => t.blur)).toEqual([5, 0]);
    expect((await samples(page.locator(cast), [10300, 12500])).map(t => t.blur)).toEqual([4, 0]);
    await settled(page, 198);
    await expect(page.locator('[data-story-focus]').first()).toHaveCSS('filter', 'none');
  });

  test('a lens can rack during a pan and later pans can interrupt it on the same exposure', async ({ page }) => {
    await turn(page, 'main_17', 7, 118);
    const shot = page.locator(screen);
    const cg = await samples(shot, [8000, 10500, 10900, 11300, 11500, 12200, 12810]);
    expect(cg.map(t => t.blur)).toEqual([0, 0, 3.5, 0, 0, 3.5, 0]);
    expect([cg[0].x, cg[1].x, cg[4].x, cg[6].x]).toEqual([340, -170, -110, 40]);
    await settled(page, 118);
    await expect(page.locator('[data-story-focus]').first()).toHaveCSS('filter', 'none');
    await turn(page, 'act8mini', 2, 131);
    const interleaved = await samples(shot, [2000, 2800, 3000, 3900, 4000, 5500]);
    expect(interleaved.map(t => Math.sign(t.x))).toEqual([0, 1, 1, -1, -1, 0]);
    expect([interleaved[2].x, interleaved[4].x]).toEqual([50, -50]);
    await settled(page, 131);
    await turn(page, 'main_17', 25, 29);
    const shots = await page.locator('[data-story-pan]').evaluateAll(nodes => nodes.map(node => {
      const owner = node.closest<HTMLElement>('[data-story-backdrop]')!;
      return [owner.dataset.storyBackdrop, owner.style.getPropertyValue('--show-at')];
    }));
    expect(shots).toEqual([
      ['images/49_i22.png','2s'], ['images/27_i31.png','10.5s'], ['images/44_i12_1.png','19s'],
      ['backgrounds/66_i18_4.png','28.5s'], ['backgrounds/38_g17_2.png','41s'], ['images/49_i07.png','52.5s'],
    ]);
    const active = await page.locator('[data-story-pan]').evaluateAll(nodes => nodes.map(node =>
      node.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'story-pan')?.effect?.getComputedTiming().endTime));
    expect(active).toEqual([10500, 19000, 28500, 41000, 52500, 92500]);
    await settled(page, 29);
    await expect(page.locator('[data-story-backdrop]')).toHaveCount(1);
  });

  test('rotation and nonuniform scales reach their own endpoints and settle in reduced motion', async ({ page }) => {
    await turn(page, 'act49side', 13, 170);
    const rotation = await samples(page.locator('[data-story-pan][data-story-rotate]'), [1000, 2100, 6000, 12500, 17100]);
    expect(rotation.map(v => Math.round(v.angle))).toEqual([0, -5, -1, 0, 0]);
    expect(rotation[0].scale).toEqual([2, 2]);
    expect(rotation[4].scale).toEqual([1.6, 1.6]);
    await settled(page, 170);
    for (const [chapter, part, line, times, scales] of [
      ['act22side', 14, 108, [1000, 1510], [[1.6,1.4],[1.4,1.4]]],
      ['main_15', 0, 133, [0, 45000], [[1,1],[1.2,1.1]]],
      ['story_dusk_set_1', 0, 199, [0, 20000], [[1.2,1.3],[1.3,1.2]]],
    ] as const) {
      await turn(page, chapter, part, line);
      expect((await samples(page.locator(screen), [...times])).map(v => v.scale)).toEqual(scales);
      await settled(page, line);
    }
    await page.emulateMedia({ reducedMotion:'reduce' });
    await turn(page, 'story_dusk_set_1', 0, 199);
    await expect(page.locator('[data-story-pan], [data-story-lens]')).toHaveCount(0);
    await expect(page.locator('[data-story-focus]').first()).toHaveCSS('transform', /^matrix\(1\.3, 0, 0, 1\.2,/);
  });

  test('intermediate portraits keep their own masks through a later pose on the same slot', async ({ page }) => {
    for (const [chapter, part, line] of [['act18mini',3,171], ['act23side',3,33], ['main_16',11,85]] as const) {
      await turn(page, chapter, part, line);
      const slot = page.locator('[data-story-tableau] [data-slot="m"]');
      await expect(slot).toHaveCSS('mask-image', /linear-gradient/);
      await expect(slot.locator('..').locator('[data-story-silhouette]')).toHaveCSS('filter', /brightness\(0\)/);
      await settled(page, line);
      await expect(page.locator('[data-story-tableau]')).toHaveCount(0);
    }
  });

  test('a tween can place a picture, persist over its background and hold a wide source crop', async ({ page }) => {
    await turn(page, 'act25side', 1, 201);
    const insert = page.locator('[data-story-backdrop="images/38_i07.png"] [data-story-pan]');
    expect((await samples(insert, [0, 1000])).map(v => v.scale)).toEqual([[1, 1], [1.5, 1.5]]);
    await settled(page, 201);
    await turn(page, 'main_17', 22, 372);
    const foreground = page.locator('[data-story-backdrop="images/73_i09.png"] [data-story-pan]');
    await expect(foreground).toHaveCSS('animation-duration', '85s');
    expect((await samples(foreground, [0, 85000])).map(v => v.scale)).toEqual([[1.1, 1.1], [1, 1]]);
    await settled(page, 372);
    await page.goto('/story/read?chapter=act24side&part=13#line-88');
    const crop = page.locator('[data-story-backdrop="images/36_i06.png"] [data-story-focus]');
    await expect(crop).toHaveCSS('transform', /^matrix\(3\.5,/);
    expect(await crop.evaluate(node => {
      const m = new DOMMatrix(getComputedStyle(node).transform);
      return [Math.round(m.e * 1920 / node.clientWidth), Math.round(-m.f * 1080 / node.clientHeight)];
    })).toEqual([-1500, 800]);
  });
});
