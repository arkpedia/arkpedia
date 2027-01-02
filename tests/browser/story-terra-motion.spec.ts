import { test, expect } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra map effects');
test.beforeEach(async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(mobile => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: location.search.includes('low=1') ? 4 : 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    Object.defineProperty(navigator, 'connection', { value: {
      saveData: location.search.includes('save=1'), effectiveType: location.search.includes('slow=1') ? '3g' : '4g',
    } });
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
    const clear = WebGLRenderingContext.prototype.clear;
    WebGLRenderingContext.prototype.clear = function(mask: number) {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.dataset.terraMotion) {
        this.canvas.dataset.frames = String(Number(this.canvas.dataset.frames ?? 0) + 1);
      }
      clear.call(this, mask);
    };
  }, isMobile);
});

test('zoom starts capped map animation before inspection, with no overview geometry', async ({ page, isMobile }) => {
  const requests: string[] = [];
  page.on('request', r => { if (r.url().includes('/map-motion-v17/') || r.url().includes('/models3d-v16/')) requests.push(r.url()); });
  await page.goto('/story');
  await expect(page.locator('[data-terra-effect]').first()).toBeAttached();
  const active = page.locator('canvas[data-terra-motion][data-motion="running"]');
  await expect(active).toHaveCount(0);
  expect(requests).toEqual([]);
  const plus = page.getByRole('button', { name: 'Zoom in', exact: true });
  for (let i = 0; i < 6; i++) await plus.click();
  await expect(active.first()).toBeInViewport();
  await expect.poll(() => active.first().getAttribute('data-frames').then(Number)).toBeGreaterThan(2);
  expect(await active.count()).toBeLessThanOrEqual(isMobile ? 1 : 3);
  expect(requests.some(url => url.includes('/models3d-v16/'))).toBe(false);
  await expect(page.locator('[data-inspect]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(active).toHaveCount(0);
});

test('water tracks the painted tile, stops behind a dialog and hands off to orbit', async ({ page }) => {
  await page.goto('/story?place=sami');
  const canvas = page.locator('canvas[data-terra-motion="sami"]');
  await expect(canvas).toHaveAttribute('data-effects', /waterfall/);
  await expect(page.locator('[data-effect-site="sami"] [data-terra-effect="water"]')).toHaveCount(0);
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  const frames = async () => Number(await canvas.getAttribute('data-frames'));
  await expect.poll(frames).toBeGreaterThan(1);
  const start = Date.now(), before = await frames();
  await page.waitForTimeout(500);
  expect(await frames() - before).toBeLessThanOrEqual(Math.ceil((Date.now() - start) * .012) + 1);
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'cover-map';
    document.body.append(dialog);
    dialog.showModal();
  });
  await expect(canvas).toHaveAttribute('data-motion', 'paused');
  const frozen = await frames();
  await page.waitForTimeout(300);
  expect(await frames()).toBe(frozen);
  await page.evaluate(() => document.querySelector('#cover-map')!.remove());
  await expect.poll(frames).toBeGreaterThan(frozen);
  await page.goto('/story?story=act18d3');
  const selected = page.locator('canvas[data-terra-motion="under-tides"]');
  await expect(selected).toHaveAttribute('data-motion', 'running');
  await page.locator('[data-inspect]').press('Enter');
  await expect(page.locator('canvas[data-terra-model="under-tides"]')).toBeVisible();
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(selected).toHaveAttribute('data-motion', 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(selected).toHaveCount(0);
});

test('cloth replaces the still flag only after its backing is decoded and recovers on context loss', async ({ page }) => {
  await page.goto('/story?story=main_9');
  const canvas = page.locator('canvas[data-terra-motion="hillock"]');
  const tile = page.locator('[data-detail="hillock"][data-state="ready"]');
  await expect(canvas).toHaveAttribute('data-effects', /cloth/);
  await expect(tile).toHaveCSS('visibility', 'hidden');
  await expect.poll(() => canvas.evaluate(el => getComputedStyle(el.parentElement!).backgroundImage)).toContain('blob:');
  await canvas.evaluate(el => el.dispatchEvent(new Event('webglcontextlost')));
  await expect(canvas).toHaveCount(0);
  await expect(tile).toBeVisible();
});

test('reduced motion, device and connection limits avoid even requesting map meshes', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => { if (r.url().includes('/map-motion-v17/')) requests.push(r.url()); });
  for (const flag of ['low', 'save', 'slow', 'reduced']) {
    if (flag === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/story?place=sami&' + flag + '=1');
    await expect(page.locator('[data-detail="sami"][data-state="ready"]').first()).toBeAttached();
    await page.waitForTimeout(320);
    await expect(page.locator('canvas[data-terra-motion]')).toHaveCount(0);
    expect(requests).toEqual([]);
  }
});

test('zoom pauses live meshes, then resumes the same painted canvas', async ({ page }) => {
  await page.goto('/story?place=main_5');
  const city = page.locator('canvas[data-terra-motion=lungmen]');
  await expect(city).toHaveAttribute('data-motion', 'running');
  const frames = await city.evaluate(async el => {
    const values: string[] = [];
    for (let i = 0; i < 6; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: i % 2 ? -10 : 10,
      }));
      await new Promise(resolve => setTimeout(resolve, 60));
      values.push(el.getAttribute('data-motion') + '/' + el.getAttribute('data-frames'));
    }
    return values;
  });
  expect(new Set(frames).size).toBe(1);
  expect(frames[0]).toMatch(/^paused\//);
  await expect(city).toHaveAttribute('data-motion', 'running');
});

for (const [key, story, effect, hotspot] of [
  ['kjerag', 'act14side', 'train', 2], ['victoria', 'main_10', 'gear', 1],
  ['kazdel', 'act17mini', 'rigid', 0], ['dewville', '1stact', 'rigid', 2],
  ['crisscrossing-shadows', 'act13d0', 'rigid', 1], ['qualifiers-bar', 'act13d5', 'rigid', 0],
  ['rim-billiton', 'act16mini', 'rigid', 1], ['roka-lake', 'act24side', 'rigid', 2],
  ['sami', 'act15mini', 'rigid', 2], ['ideal-city', 'act20side', 'rigid', 2], ['glasgow-gym', 'main_12', 'rigid', 0],
] as const) {
  test(key + ' moves real geometry, preserves the inspector target and returns to the still tile', async ({ page, isMobile }) => {
    await page.addInitScript(() => {
      const send = WebGLRenderingContext.prototype.uniformMatrix4fv;
      WebGLRenderingContext.prototype.uniformMatrix4fv = function(location, transpose, data) {
        if (this.canvas instanceof HTMLCanvasElement && data instanceof Float32Array) {
          const pose = data.join(',');
          if (this.canvas.dataset.pose && this.canvas.dataset.pose !== pose) this.canvas.dataset.advanced = 'yes';
          this.canvas.dataset.pose = pose;
        }
        send.call(this, location, transpose, data);
      };
    });
    await page.goto('/story?story=' + story);
    const canvas = page.locator('canvas[data-terra-motion="' + key + '"]');
    const tile = page.locator('[data-detail="' + key + '"][data-state="ready"]');
    await expect(canvas).toHaveAttribute('data-effects', new RegExp(effect));
    await expect(canvas).toHaveAttribute('data-advanced', 'yes');
    await expect(tile).toHaveCSS('visibility', 'hidden');
    expect(await canvas.evaluate(el => +getComputedStyle(el.parentElement!).zIndex >
      +getComputedStyle(document.querySelector('[data-terra-shade]')!).zIndex)).toBe(true);
    await page.locator('[data-inspect]').press('Enter');
    const model = page.locator('canvas[data-terra-model="' + key + '"]');
    await expect(model).toHaveAttribute('data-advanced', 'yes');
    const marker = page.locator('[data-model-anchor="' + hotspot + '"]');
    await expect(marker).toBeVisible();
    const spot = (await marker.boundingBox())!;
    const x = spot.x + spot.width / 2, y = spot.y + spot.height / 2;
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(page.locator('[data-model-detail]').nth(hotspot)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(canvas).toHaveAttribute('data-motion', 'running');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(canvas).toHaveCount(0);
    await expect(tile).toBeVisible();
  });
}

for (const mode of ['auto', 'ultra']) {
  test(mode + ' paints throughout a sustained pan and never drops the decoded image on promotion', async ({ page }) => {
    await page.addInitScript(mode => localStorage.setItem('arkpedia:terra:animation', mode), mode);
    await page.goto('/story?place=main_10');
    const frame = page.getByRole('region', { name: 'Story map', exact: true });
    const live = page.locator('canvas[data-terra-motion=victoria]');
    await expect(live).toHaveAttribute('data-motion', 'running');
    const start = await live.evaluate((canvas: HTMLCanvasElement) => {
      const copy = CanvasRenderingContext2D.prototype.drawImage;
      if (canvas.dataset.renderer === 'shared') {
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
          if (this.canvas === canvas) canvas.dataset.frames = String(Number(canvas.dataset.frames ?? 0) + 1);
          Reflect.apply(copy, this, args);
        };
      }
      return Number(canvas.dataset.frames ?? 0);
    });
    const b = (await frame.boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) {
      await page.mouse.move(x + Math.min(94, b.width * .17) * Math.sin(i * Math.PI / 24), y);
      await page.waitForTimeout(36);
      if (i % 4) continue;
      await expect(live).toHaveAttribute('data-motion', 'running');
      const hidden = await frame.locator('img[data-detail][data-state=ready]:not([data-replaced])').evaluateAll(nodes =>
        nodes.filter(n => +getComputedStyle(n).opacity < .02 || n.hasAttribute('data-arrived')).map(n => n.getAttribute('data-detail')));
      expect(hidden).toEqual([]);
    }
    await expect(frame).toHaveAttribute('data-drag', '');
    expect(Number(await live.getAttribute('data-frames'))).toBeGreaterThan(start + 1);
    await page.mouse.up();
  });
}

test('regional holograms reverse in place and hand off to decoded landmarks without duplicate art', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('arkpedia:terra:entrance', '1'));
  await page.goto('/story');
  await expect(page.locator('[data-landmark]').first()).toBeAttached();
  const atlas = page.locator('[data-terra-motion=atlas]');
  const sequence = await atlas.evaluate(async el => {
    const zoom = (factor: number) => el.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: -Math.log(factor) / .002,
    }));
    const sample = async (dir: string, reached: (value: number) => boolean) => {
      const until = performance.now() + 4000;
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame);
        const node = el.querySelector<HTMLElement>('[data-terra-build]');
        const value = Number(node?.dataset.progress);
        if (node && node.dataset.terraBuild === dir && reached(value)) return { node, value };
      }
      throw new Error('No regional scan in direction ' + dir);
    };
    zoom(2.15);
    await new Promise(resolve => setTimeout(resolve, 90));
    zoom(2.3 / 2.15);
    await new Promise(resolve => setTimeout(resolve, 90));
    if (el.querySelector('[data-terra-build]')) throw new Error('Built during wheel zoom');
    const early = await sample('in', t => t > .11);
    const visible = [...early.node.querySelectorAll('canvas')].filter(canvas => {
      const rect = canvas.getBoundingClientRect();
      return rect.left < innerWidth && rect.right > 0 && rect.bottom > 0 && rect.top < innerHeight && canvas.width > 1;
    });
    const delay = (canvas: HTMLCanvasElement) => Number(canvas.dataset.delayMs);
    const span = (canvas: HTMLCanvasElement) => Number(canvas.dataset.durationMs);
    const painted = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 0);
    visible.sort((a, b) => delay(a) - delay(b));
    const first = visible[0], last = visible.at(-1)!;
    const staggered = painted(first) && !painted(last);
    const a = await sample('in', t => t > .4);
    const onScreen = visible[Math.floor(visible.length / 2)];
    const pixels = onScreen.getContext('2d')!.getImageData(0, 0, onScreen.width, onScreen.height).data;
    let teal = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 1] > pixels[i] + 80 && pixels[i + 2] > 140) teal++;
    const id = onScreen.dataset.hologram;
    const ghosts = [...el.querySelectorAll(`[data-local-landmark], [data-preview], [data-anchor="${id}"], [data-effect-site="${id}"], [data-detail="${id}"], [data-terra-motion="${id}"]`)]
      .filter(node => getComputedStyle(node).visibility !== 'hidden').length;
    zoom(1.65 / 2.3);
    const b = await sample('out', () => true);
    const c = await sample('out', t => t < .18);
    const rewound = painted(first) && !painted(last);
    zoom(2.3 / 1.65);
    const d = await sample('in', () => true);
    return { teal, ghosts, staggered, rewound, spans: new Set(visible.map(span)).size,
      finishes: new Set(visible.map(canvas => delay(canvas) + span(canvas))).size,
      same: early.node === a.node && a.node === b.node && c.node === d.node,
      jumps: [Math.abs(a.value - b.value), Math.abs(c.value - d.value)] };
  });
  expect(sequence.staggered).toBe(true);
  expect(sequence.rewound).toBe(true);
  expect(sequence.spans).toBeGreaterThan(2);
  expect(sequence.finishes).toBeGreaterThan(2);
  expect(sequence.teal).toBeGreaterThan(30);
  expect(sequence.ghosts).toBe(0);
  expect(sequence.same).toBe(true);
  expect(Math.max(...sequence.jumps)).toBeLessThan(.17);
  await expect(page.locator('[data-local-landmark]').first()).toBeInViewport();
  await expect(page.locator('[data-terra-build]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(page.locator('[data-terra-build=out]')).toBeAttached();
  await expect(page.locator('[data-local-landmark]')).toHaveCount(0);
  await expect(page.locator('[data-hologram], [data-preview], [data-local-grid]')).toHaveCount(0);
});

test('regional holograms yield to motion limits and never restart on a restored regional view', async ({ page }) => {
  await page.goto('/story?place=ideal-city');
  await expect(page.locator('[data-local-landmark=ideal-city]')).toBeInViewport();
  await expect(page.locator('[data-hologram]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(page.locator('[data-terra-build=out]')).toBeAttached();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-hologram], [data-local-landmark], [data-local-grid]')).toHaveCount(0);
  const atlas = page.locator('[data-terra-motion=atlas]');
  // Fit takes narrow phones below 0.4×. Enter the same 2.3× view on both.
  const fit = await atlas.evaluate(el => Number(el.parentElement!.style.getPropertyValue('--camera').match(/scale\(([^)]+)\)/)?.[1]));
  await atlas.evaluate((el, factor) => el.dispatchEvent(new WheelEvent('wheel', {
    bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: -Math.log(factor) / .002,
  })), 2.3 / fit);
  await expect(page.locator('[data-local-grid]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-hologram]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('[data-local-landmark]').first()).toBeInViewport();
  await expect(page.locator('[data-hologram]')).toHaveCount(0);
});

test('story holograms scan a selected miniature from Kazimierz and yield to immediate inspection', async ({ page, isMobile }) => {
  await page.goto('/story?story=act13side');
  await expect(page.locator('[data-detail=kazimierz][data-state=ready]')).toBeAttached();
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  const card = page.locator('[data-node][data-story-id=act12mini]');
  if (isMobile) await card.tap();
  else await card.click();
  await expect(page.locator('[data-story-build][data-hologram=kazimierz]')).toHaveCount(0);
  const entering = page.locator('[data-story-build=in][data-hologram=wanderer-hamlet]');
  await expect(entering).toHaveCSS('pointer-events', 'none');
  await expect(page.locator('[data-detail=wanderer-hamlet]')).toHaveCSS('visibility', 'hidden');
  await expect(card).toBeFocused();
  await expect(page.locator('[data-site=wanderer-hamlet]')).toBeVisible();
  await page.locator('[data-inspect]').press('Enter');
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  await expect(page.locator('[data-terra-model=wanderer-hamlet]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-site=wanderer-hamlet]')).toBeVisible();
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
});

test('story holograms rewind the same two scans when arrow navigation reverses', async ({ page, isMobile }) => {
  // Warm the destination so both scans overlap even on a cold network.
  await page.goto('/story?story=act13d5');
  await expect(page.locator('[data-detail=qualifiers-bar][data-state=ready]').first()).toBeAttached();
  await page.goto('/story?story=act9mini');
  await expect(page.locator('[data-detail=pinus-sylvestris][data-state=ready]')).toBeAttached();
  const active = page.locator('[data-node][aria-current]');
  await active.press(isMobile ? 'ArrowUp' : 'ArrowLeft');
  const result = await page.evaluate(async key => {
    const site = (id: string) => document.querySelector<HTMLCanvasElement>(`canvas[data-hologram="${id}"]`);
    const end = performance.now() + 3000;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      const a = site('pinus-sylvestris'), b = site('qualifiers-bar');
      if (!a || !b || Number(b.dataset.progress) < .24) continue;
      const p = Number(a.dataset.progress), q = Number(b.dataset.progress);
      const follows = (canvas: HTMLCanvasElement) =>
        document.querySelector('[data-site="' + canvas.dataset.hologram + '"] [data-orbit-lift]')?.getAttribute('data-progress') === canvas.dataset.progress;
      const forward = follows(b);
      const data = b.getContext('2d')!.getImageData(0, 0, b.width, b.height).data;
      const visible = data.some((v, i) => i % 4 === 3 && v > 0);
      const ghosts = document.querySelectorAll('[data-anchor=qualifiers-bar], [data-effect-site=qualifiers-bar], canvas[data-terra-motion=qualifiers-bar]').length;
      document.querySelector('[data-node][aria-current]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await new Promise(requestAnimationFrame);
      return { forward, reverse: follows(a), same: a === site('pinus-sylvestris') && b === site('qualifiers-bar'), visible, ghosts,
        directions: [a.dataset.storyBuild, b.dataset.storyBuild],
        jump: Math.max(Math.abs(Number(a.dataset.progress) - p), Math.abs(Number(b.dataset.progress) - q)) };
    }
    throw new Error('Missing paired regional story scans');
  }, isMobile ? 'ArrowDown' : 'ArrowRight');
  expect(result.same && result.visible).toBe(true);
  expect(result.forward && result.reverse).toBe(true);
  expect(result.directions).toEqual(['in', 'out']);
  expect(result.jump).toBeLessThan(.16);
  expect(result.ghosts).toBe(0);
  await expect(active).toHaveAttribute('data-story-id', 'act9mini');
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  await expect(page.locator('[data-site=pinus-sylvestris]')).toBeVisible();
});

test('story holograms skip an unchanged Sui model when its owner replaces a regional fallback', async ({ page }) => {
  await page.route('**/who-is-real.webp*', route => route.abort());
  await page.goto('/story?story=act16d5');
  const site = page.locator('[data-site=sui]');
  await expect(site).toBeVisible();
  await expect(page.locator('[data-inspect]')).toHaveCount(0);
  const original = await site.elementHandle();
  await page.locator('[data-node][data-story-id=act23side]').dispatchEvent('click');
  await expect(site.locator('[data-inspect]')).toBeVisible();
  expect(await original!.evaluate(el => el === document.querySelector('[data-site=sui]'))).toBe(true);
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
});

test('story holograms skip manga without a model and respect reduced motion', async ({ page }) => {
  await page.goto('/story?story=act23side');
  await expect(page.locator('[data-detail=sui][data-state=ready]')).toBeAttached();
  await expect(page.locator('[data-site=sui] [data-inspect]')).toBeVisible();
  const manga = 'manga-sui-s-daily-slices-time-for-reunion';
  const sibling = page.locator('[data-node="' + manga + '"]');
  await sibling.dispatchEvent('click');
  await expect(sibling).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('[data-region=sui]')).toHaveText('Yan');
  await expect(page.getByRole('link', { name: 'Read manga' })).toHaveAttribute('href', '/story/read?manga=' + manga);
  await expect(page.locator('[data-site], [data-inspect], [data-terra-references]')).toHaveCount(0);
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-node][data-story-id=act16d5]').dispatchEvent('click');
  await expect(page.locator('[data-detail=who-is-real][data-state=ready]')).toBeVisible();
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
});

test('story holograms skip the original miniature when a flight turns back before departure', async ({ page }) => {
  await page.goto('/story?story=act9mini');
  await expect(page.locator('[data-detail=pinus-sylvestris][data-state=ready]')).toBeAttached();
  const changes = await page.evaluateHandle(() => {
    const builds: string[] = [];
    const observer = new MutationObserver(() => {
      const active = document.querySelector('[data-story-build], [data-orbit-lift]');
      if (active) builds.push(active.outerHTML.slice(0, 100));
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-story-build', 'data-orbit-lift'] });
    return { builds, observer };
  });
  const card = (story: string) => page.locator('[data-node][data-story-id="' + story + '"]');
  await card('act12mini').dispatchEvent('click');
  await expect(card('act12mini')).toHaveAttribute('aria-current', 'true');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await card('act9mini').dispatchEvent('click');
  await expect(card('act9mini')).toHaveAttribute('aria-current', 'true');
  // A live tile may have taken over from the static image by now.
  await expect(page.locator('[data-detail=pinus-sylvestris][data-state=ready]:visible, canvas[data-terra-motion=pinus-sylvestris]:visible').first()).toBeVisible();
  await page.evaluate(async () => {
    const moving = () => [...document.querySelectorAll('[data-terra-plane],[data-terra-motion=atlas],[data-site]')]
      .flatMap(el => el.getAnimations()).filter(a => 'transitionProperty' in a && a.transitionProperty === 'transform');
    await Promise.allSettled(moving().map(a => a.finished));
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
  expect(await changes.evaluate(({ observer, builds }) => { observer.disconnect(); return builds; })).toEqual([]);
  await expect(page.locator('[data-site=pinus-sylvestris] [data-reticle]')).toBeVisible();
});
