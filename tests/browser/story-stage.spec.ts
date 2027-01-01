import { expect, test, type Page } from '@playwright/test';

async function open(page:Page, chapter:string, part:number, line:number) {
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line);
  await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
}

async function next(page:Page, line:number) {
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
}

async function painted(page:Page) {
  const cast = page.locator('img[data-slot]');
  await expect.poll(() => cast.evaluateAll(images => images.length > 0 && images.every(
    image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
  ))).toBe(true);
  return cast;
}

async function centres(page:Page) {
  return (await painted(page)).evaluateAll(images => images.map(image => {
    const stage = image.parentElement!.parentElement!.getBoundingClientRect();
    const rect = image.getBoundingClientRect();
    return Math.round(1000 * (rect.x + rect.width / 2 - stage.x) / stage.width) / 1000;
  }));
}

test.beforeEach(async ({ page }) => {
  // Keep the stage timing independent of external image and media hosts.
  await page.route('**/*', route => {
    const request = route.request();
    if (request.resourceType() === 'media') return route.abort();
    if (request.resourceType() === 'image' && request.url().startsWith('https://')) {
      const size = request.url().includes('/avg_npc_538_') ? 256
        : /\/avg_npc_10(?:08|11)_/.test(request.url()) ? 512 : 1024;
      return route.fulfill({ contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '"/>' });
    }
    return route.continue();
  });
});

test('expressions, handoffs and stacked copies share a position across seeks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  const narrow = page.viewportSize()!.width <= 720;
  const left = narrow ? .25 : .29;
  await open(page, 'act14mini', 0, 67);
  const actor = page.locator('img[data-slot="m"]');
  const start = await centres(page);
  expect(start[0]).toBe(left);
  expect(start[1]).toBeGreaterThan(1 - left);
  const first = await actor.getAttribute('src');
  await next(page, 68);
  await expect(actor).not.toHaveAttribute('src', first!);
  expect(await centres(page)).toEqual(start.map(x => expect.closeTo(x, 2)));
  await open(page, 'act13side', 15, 133);
  expect(await centres(page)).toEqual([left, narrow ? .75 : .71]);
  await open(page, 'main_16', 2, 294);
  expect(await centres(page)).toEqual([.5,.5]);
  await open(page, 'act46side', 7, 22);
  await expect(page.locator('[data-performer="l"]')).toHaveCSS('z-index','1');
  expect((await centres(page)).slice(0,2)).toEqual([left,left]);
  await page.getByRole('slider', { name:'Jump to line' }).fill('26');
  await expect(page.locator('[data-performer="l"]')).toHaveCSS('z-index','1');
});

async function bothModes(page:Page, check:() => Promise<void>) {
  await check();
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await check();
  await page.getByRole('button', { name:'Scene', exact:true }).click();
}

test('three-person slots and the curtain close-up fit both modes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await open(page, 'main_14', 3, 20);
  await bothModes(page, async () => {
    expect(await centres(page)).toEqual([.16,.5,.84]);
  });
  await open(page, 'act39side', 1, 70);
  const checkCurtain = async () => {
    await painted(page);
    const face = await page.locator('img[data-slot="m"]').evaluate(img => {
      const stage = img.parentElement!.parentElement!.getBoundingClientRect();
      const rect = img.getBoundingClientRect();
      return (rect.top + Math.min(rect.width,rect.height) * .1 - stage.top) / stage.height;
    });
    expect(face).toBeGreaterThan(.45);
    expect(face).toBeLessThan(.6);
  };
  await bothModes(page, checkCurtain);
  for (const viewport of [{ width:568, height:320 }, { width:768, height:1024 }]) {
    await page.setViewportSize(viewport);
    await checkCurtain();
  }
});

test('summer portraits scale around the painted square beside Amiya in both modes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await open(page, 'act3d0', 1, 77);
  await bothModes(page, async () => {
    const seek = page.getByRole('slider', { name:'Jump to line' });
    for (const line of ['78','137']) {
      await seek.fill(line);
      await expect(page.locator('img[data-slot]')).toHaveCount(2);
      const cast = await painted(page);
      const [left,right] = await cast.evaluateAll(images => images.map(img => {
        const rect = img.getBoundingClientRect();
        return { width:rect.width, centre:rect.top + Math.min(rect.width,rect.height) / 2 };
      }));
      expect(left.width / right.width).toBeCloseTo(.72, 3);
      expect(left.centre).toBeCloseTo(right.centre, 0);
    }
  });
});

test('small creatures retain half and quarter canvases in both modes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  for (const [chapter,part,line] of [['story_estell_set_1',0,100], ['act27side',7,0], ['act43side',2,69]] as const) {
    await open(page, chapter, part, line);
    await bothModes(page, async () => {
      const small = page.locator('img[data-story-compact]');
      await expect(small).toHaveCount(chapter === 'act27side' ? 2 : 1);
      const widths = await small.evaluateAll(images => images.map(img => {
        const stage = img.parentElement!.parentElement!.getBoundingClientRect();
        return img.getBoundingClientRect().width / Math.min(.62 * stage.height, .46 * stage.width);
      }));
      for (const width of widths) expect(width).toBeCloseTo(chapter === 'story_estell_set_1' ? .5 : 1, 3);
    });
  }
});

test('tile dimensions, foreground layer and temporary zoom follow the referenced picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await open(page, 'story_mizuki_set_1', 0, 206);
  const tile = page.locator('[data-story-tiled]');
  const layout = await tile.evaluate(el => {
    const root = el.parentElement!;
    return [el.clientWidth / root.clientWidth, el.clientHeight / root.clientHeight, getComputedStyle(el,'::before').backgroundRepeat];
  });
  expect(layout[0]).toBeCloseTo(1.02, 2);
  expect(layout[1]).toBeCloseTo(1.02, 2);
  expect(layout[2]).toBe('repeat');
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await open(page, 'act36side', 1, 120);
  await next(page, 121);
  const meal = page.locator('[data-story-backdrop="images/54_i2.png"]');
  await expect(meal).toHaveAttribute('data-story-layer','1');
  await expect(meal).toHaveCSS('z-index','1');
  await open(page, 'act12side', 0, 17);
  await next(page, 18);
  const insert = page.locator('[data-story-backdrop="images/20_i01.png"]');
  await expect(insert).toHaveAttribute('data-story-backdrop-until','5.87');
  await expect(insert.locator('[data-story-pan]')).toHaveCSS('transform', /^matrix\(1\.8,/);
  await page.getByRole('slider', { name:'Jump to line' }).fill('20');
  await expect(insert).toHaveCount(0);
});

test('the second actor exits in the specified direction before the solo portrait appears', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await open(page, 'main_9', 17, 72);
  await next(page, 73);
  const leaving = page.locator('[data-performer="r"][data-story-exit="right"]');
  const samples = await leaving.evaluate(el => {
    const tween = el.getAnimations()[0];
    tween.pause();
    return [500,1100].map(time => {
      tween.currentTime = time;
      const style = getComputedStyle(el);
      return [parseFloat(style.translate), Number(style.opacity)];
    });
  });
  expect(samples[0]).toEqual([8,.5]);
  expect(samples[1][1]).toEqual(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('75');
  await expect(leaving).toHaveCount(0);
});

for (const theme of ['dark','light'] as const) {
  test('a timed montage shows all four backgrounds, then seeks to the final one in ' + theme, async ({ page }) => {
    await page.emulateMedia({ reducedMotion:'no-preference', colorScheme:theme });
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await open(page, 'act10d5', 1, 56);
    await next(page, 57);
    const shots = page.locator('[data-story-backdrop]');
    const visible = await shots.evaluateAll(layers => {
      const animations = layers.flatMap(layer => layer.getAnimations());
      animations.forEach(a => a.pause());
      return [4000,8000,12000,15000].map(time => {
        animations.forEach(a => { a.currentTime = time; });
        return layers.filter(layer => {
          const style = getComputedStyle(layer);
          return style.visibility === 'visible' && Number(style.opacity) > .99;
        }).map(layer => layer.getAttribute('data-story-backdrop'));
      });
    });
    expect(visible).toEqual(['bg_cher_0','bg_cher_5','bg_school','bg_schoolyard'].map(name => ['backgrounds/' + name + '.png']));
    const jump = page.getByRole('slider', { name:'Jump to line' });
    await jump.fill('57');
    await jump.fill('58');
    await expect(shots).toHaveCount(1);
    await expect(shots).toHaveAttribute('data-story-backdrop', 'backgrounds/bg_schoolyard.png');
    await jump.fill('57');
    await jump.blur();
    await page.emulateMedia({ reducedMotion:'reduce' });
    await next(page, 57);
    await expect(shots).toHaveCount(1);
    await expect(shots).toHaveAttribute('data-story-backdrop', 'backgrounds/bg_schoolyard.png');
    await expect(page.locator('[data-story-dissolve]')).toHaveCount(0);
  });

  test('slot placement, copy, masks and opacity settle without replay in ' + theme, async ({ page }) => {
    await page.emulateMedia({ reducedMotion:'no-preference', colorScheme:theme });
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await open(page, 'act17mini', 1, 310);
    await next(page, 311);
    const copy = page.locator('[data-performer="l"][data-story-copy]');
    await expect(copy).toHaveAttribute('data-story-track', '2');
    const samples = await copy.evaluate(actor => {
      const tween = actor.getAnimations()[0];
      tween.pause();
      return [2000,2800,3200].map(time => {
        tween.currentTime = time;
        const style = getComputedStyle(actor);
        return [Number(style.opacity), parseFloat(style.translate), Number(style.scale)];
      });
    });
    expect(samples[0][0]).toBe(0);
    expect(samples[1][0]).toBeCloseTo(.4, 3);
    const narrow = page.viewportSize()!.width <= 720;
    const spacing = narrow ? 25 : 21;
    const offset = -.35 * (narrow ? 9 : 13);
    expect(samples[1][1]).toBeCloseTo((.25 * spacing + offset) / 2, 3);
    expect(samples[2]).toEqual([.8,expect.closeTo(offset, 3),1.2]);
    const jump = page.getByRole('slider', { name:'Jump to line' });
    for (const n of [313,312]) {
      await jump.fill(String(n));
      const position = await copy.evaluate(el => getComputedStyle(el).translate.split(' ').map(parseFloat));
      expect(position).toEqual([expect.closeTo(offset, 3),expect.closeTo(70 / 10.8, 3)]);
      await expect(copy).toHaveCSS('opacity', '0.8');
      await expect(copy).toHaveCSS('scale', '1.2');
      await expect(page.locator('[data-story-track]')).toHaveCount(0);
    }
    await page.emulateMedia({ reducedMotion:'reduce' });
    await open(page, 'act18mini', 4, 379);
    const [monster, kaltsit] = await centres(page);
    expect(monster - kaltsit).toBeCloseTo(spacing / 400, 2);
    await open(page, 'act23side', 4, 194);
    for (const actor of ['l','r']) await expect(page.locator('[data-performer="' + actor + '"]')).toHaveCSS('opacity', '0.6');
    await open(page, 'main_16', 20, 16);
    await expect(page.locator('[data-story-material="greenscreen_weak"] img')).toHaveCSS('filter', /sepia\(0.28\)/);
    await jump.fill('19');
    const masked = page.locator('[data-story-material="greenscreen_middle"]');
    await expect(masked.locator('[data-story-silhouette]')).toHaveCSS('filter', 'brightness(0)');
    await expect(masked.locator('[data-slot="m"]')).toHaveCSS('filter', /sepia\(0.62\)/);
    await expect(masked.locator('[data-slot="m"]')).toHaveCSS('mask-image', /linear-gradient.*20%.*70%/);
    await expect(page.locator('[data-story-track], [data-story-passing-cast]')).toHaveCount(0);
  });
}
