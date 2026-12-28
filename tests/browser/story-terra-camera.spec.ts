import sites from '../../lib/story/terraSites.json';
import { standardTerraDevice } from './story-views';
import { expect, test, type Page } from '@playwright/test';

const map = (page: Page) => page.locator('[data-terra] [role="region"]');
const atlas = (page: Page) => map(page).locator('[data-terra-motion="atlas"]');
const projection = (page: Page) => atlas(page).evaluate(el => {
  const { left, top, width } = el.getBoundingClientRect();
  return { left, top, width };
});
const settle = async (page: Page) =>
  expect.poll(() => atlas(page).evaluate(el => el.getAnimations().filter(a => a.playState === 'running').length)).toBe(0);

async function enableHolograms(page: Page) {
  await page.addInitScript(standardTerraDevice);
  await page.addInitScript(() => localStorage.setItem('arkpedia:terra:animation', 'high'));
}

async function emptyTerrain(page: Page) {
  return map(page).evaluate(surface => {
    const rect = surface.getBoundingClientRect();
    // Chromium can retarget a touch near the edge of a card. Verify
    // the whole fingertip fits on open terrain before tapping.
    const clear = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      return hit && surface.contains(hit) && !hit.closest('button,a,[data-region]');
    };
    const offsets = [-22, 0, 22];
    for (let y = rect.top + 45; y < rect.bottom - 22; y += 20) {
      for (let x = 30; x < innerWidth - 80; x += 20) {
        if (offsets.every(dx => offsets.every(dy => clear(x + dx, y + dy)))) return { x, y };
      }
    }
    throw new Error('No visible open terrain');
  });
}

test('story focus shades the map behind the selected model, scans and story cards', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  await page.goto('/story?story=main_10');
  const world = atlas(page);
  const shade = world.locator('[data-terra-shade]');
  await expect(world.locator('[data-detail=victoria][data-state=ready]').first()).toBeAttached();
  await expect(shade).toHaveCSS('opacity', '0.77');
  const spotlight = async (id: string) => {
    await expect(shade).toHaveAttribute('data-spotlight', id);
    const { focus } = sites.find(site => site.key === id)!;
    const spot = await shade.evaluate(el => {
      const css = getComputedStyle(el);
      const read = (key: string) => parseFloat(css.getPropertyValue('--spot-' + key));
      return { radial: css.backgroundImage.startsWith('radial-gradient('),
        x: read('x'), y: read('y') - 400, radius: read('radius') };
    });
    expect(spot.radial).toBe(true);
    expect(spot.x).toBeCloseTo(focus.x);
    expect(spot.y).toBeCloseTo(focus.y);
    expect(spot.radius).toBeCloseTo(focus.radius);
  };
  await spotlight('victoria');
  await expect(shade).toHaveCSS('pointer-events', 'none');
  await expect(shade).toHaveCSS('transition-property', 'opacity');
  await expect(world).toHaveCSS('opacity', '1');
  const over = async (selector: string) => world.locator(selector).first().evaluate(el =>
    +getComputedStyle(el).zIndex > +getComputedStyle(document.querySelector('[data-terra-shade]')!).zIndex);
  expect(await over('[data-detail=victoria]')).toBe(true);
  await expect(world.locator('[data-route], [data-node], [data-reticle], [data-inspect]')).toHaveCount(0);
  await map(page).locator('[data-node][data-story-id=main_11]').dispatchEvent('click');
  await page.waitForFunction(() => document.querySelector('[data-story-build=in][data-hologram=highbury]'));
  expect(await over('[data-story-build=in]')).toBe(true);
  await spotlight('highbury');
  await expect(world.locator('[data-story-build]')).toHaveCount(0);
  expect(await over('[data-detail=highbury]')).toBe(true);
  // A solid backdrop for even one frame darkens the subject on exit.
  // Observe both fades at the mutation, before the next browser paint.
  const fades = await shade.evaluateHandle(el => {
    const openings: (string | null)[] = [];
    const observer = new MutationObserver(() => {
      if (el.getAttribute('data-terra-shade') === 'false' && Number(getComputedStyle(el).opacity) > 0) {
        openings.push(el.getAttribute('data-spotlight'));
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ['data-terra-shade', 'data-spotlight'] });
    return { openings, observer };
  });
  await page.locator('[data-inspect]').press('Enter');
  await expect(shade).toHaveCSS('opacity', '0');
  await page.keyboard.press('Escape');
  await expect(shade).toHaveCSS('opacity', '0.77');
  await settle(page);
  const { x, y } = await emptyTerrain(page);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(shade).toHaveCSS('opacity', '0');
  await expect(world).toHaveAttribute('data-focused', 'false');
  await expect(shade).not.toHaveAttribute('data-spotlight');
  expect(await fades.evaluate(({ openings, observer }) => {
    observer.disconnect();
    return openings;
  })).toEqual(['highbury', 'highbury']);
});

test('open terrain drops the storyline in place, including an inherited close-up and the first map gesture', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story?story=act13d0');
  const node = (id: string) => map(page).locator(`[data-story-id="${id}"]`);
  const emblem = map(page).locator('[data-region="rhodes-island"] img');
  await expect(emblem).toHaveAttribute('src', /Rhodes(%20| )Island\.webp/);
  expect(await emblem.evaluate(el => getComputedStyle(el).filter)).not.toMatch(/brightness|invert/);
  await node('act15d5').click();
  await expect(node('act15d5')).toHaveAttribute('aria-current', 'true');
  await settle(page);
  await node('act13d0').click();
  await expect(node('act13d0')).toHaveAttribute('aria-current', 'true');
  await settle(page);
  await node('act15d5').click();
  await expect(node('act15d5')).toHaveAttribute('aria-current', 'true');
  if (isMobile) {
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name:'Zoom in', exact:true }).click();
  }
  await settle(page);
  const before = await projection(page);
  const { x, y } = await emptyTerrain(page);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.locator('[data-node],[data-route]')).toHaveCount(0);
  await expect(map(page)).toBeFocused();
  await settle(page);
  const after = await projection(page);
  for (const key of ['left', 'top', 'width'] as const) expect(Math.abs(after[key] - before[key])).toBeLessThan(.1);
  await page.keyboard.press('ArrowLeft');
  await settle(page);
  const moved = await projection(page);
  expect(moved.left - after.left).toBeCloseTo(80, 1);
  expect(moved.width).toBeCloseTo(before.width, 1);
  await page.keyboard.press('-');
  await settle(page);
  expect((await projection(page)).width).toBeCloseTo(before.width * .8, 1);
  await page.getByRole('button', { name:'Fit', exact:true }).click();
  await settle(page);
  expect((await projection(page)).width).toBeLessThan(before.width / 2);
});

test('dismissing during a flight freezes its rendered position and cancels the transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story?story=act13d0');
  const target = map(page).locator('[data-story-id="act15d5"]');
  await expect(target).toBeVisible();
  await expect(page.locator('[data-inspect]')).toBeVisible();
  await settle(page);
  // Pause at the exact midpoint so slow devices also exercise the in-flight case.
  const mid = await target.evaluate(async button => {
    const atlas = document.querySelector('[data-terra-motion="atlas"]')!;
    (button as HTMLButtonElement).click();
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      const flight = atlas.getAnimations().find(a => 'transitionProperty' in a && a.transitionProperty === 'transform');
      if (!flight) continue;
      flight.pause();
      await flight.ready.catch(() => undefined);
      if (flight.playState !== 'paused') continue;
      flight.currentTime = Number(flight.effect!.getTiming().duration) / 2;
      await new Promise(requestAnimationFrame);
      if (!atlas.getAnimations().includes(flight)) continue;
      const { left, top, width } = atlas.getBoundingClientRect();
      return { left, top, width };
    }
    throw new Error('Expected a camera transition');
  });
  const { x, y } = await emptyTerrain(page);
  await page.mouse.click(x, y);
  await expect(map(page)).toBeFocused();
  await expect(page.locator('[data-node]')).toHaveCount(0);
  expect(await atlas(page).evaluate(el => el.getAnimations().length)).toBe(0);
  const held = await projection(page);
  for (const key of ['left', 'top', 'width'] as const) expect(Math.abs(held[key] - mid[key])).toBeLessThan(.1);
});

test('the projected landmark cursor follows its footprint through zoom and inspection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const story of ['act18d3', 'act13side', 'act12mini']) {
    const site = sites.find(item => item.story === story)!;
    await page.goto('/story?story=' + story);
    const marker = page.locator('[data-site="' + site.key + '"]');
    const ellipse = marker.locator('[data-ground-ring] ellipse');
    await expect(ellipse).toBeVisible();
    const inspect = marker.locator('[data-inspect]');
    const checkFootprint = async () => {
      await settle(page);
      const sky = await atlas(page).boundingBox();
      const ring = (await ellipse.boundingBox())!;
      const zoom = sky!.width / 1200;
      expect(ring.height / ring.width).toBeCloseTo(.75, 2);
      expect(Math.abs(ring.x + ring.width / 2 - sky!.x - site.ground.x * zoom)).toBeLessThan(1);
      expect(Math.abs(ring.y + ring.height / 2 - sky!.y - (site.ground.y + 7 - site.ground.z) * zoom)).toBeLessThan(1);
      const lens = (await inspect.locator('span').boundingBox())!;
      expect(lens.width).toBeCloseTo(lens.height, 0);
      return ring.width;
    };
    const original = await checkFootprint();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    expect(await checkFootprint()).toBeGreaterThan(original);
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    // Fit can shrink a phone's initial framing to contain the full route.
    expect(await checkFootprint()).toBeLessThanOrEqual(original + .5);
    await map(page).focus();
    await page.keyboard.press('ArrowLeft');
    await checkFootprint();
    await inspect.press('Enter');
    await expect(inspect).toHaveAttribute('aria-pressed', 'true');
    await expect(ellipse).toHaveCount(0);
    const lens = (await marker.locator('svg[aria-hidden="true"] > g > ellipse').boundingBox())!;
    expect(lens.width).toBeCloseTo(lens.height, 0);
    await page.keyboard.press('Escape');
    await expect(inspect).toHaveAttribute('aria-pressed', 'false');
    await expect(inspect).toBeFocused();
    await expect(ellipse).toBeVisible();
    await checkFootprint();
  }
});

test('only an incoming hologram lifts the cursor, in step with the illuminated rows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  await page.goto('/story?story=act13d0');
  const sweep = page.locator('[data-orbit-lift]');
  await expect(page.locator('[data-site="crisscrossing-shadows"] [data-reticle]')).toBeVisible();
  await expect(sweep).toHaveCount(0);
  // This route can resize the footer mid-flight on phones. Only the
  // current atlas transition should control the scan, not the labels.
  const remaining = await atlas(page).evaluateHandle(world => {
    const observed: number[] = [];
    const observer = new MutationObserver(() => {
      if (!world.querySelector('[data-story-build=in]')) return;
      const flight = world.getAnimations().find(a => 'transitionProperty' in a && a.transitionProperty === 'transform');
      observed.push(flight ? Number(flight.effect!.getComputedTiming().endTime) - Number(flight.currentTime) : 0);
      observer.disconnect();
    });
    observer.observe(world, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-story-build'] });
    return observed;
  });
  await map(page).locator('[data-story-id="act15d5"]').click();
  // Poll on animation frames so Playwright's progressively slower
  // locator retries cannot skip the rising half of the sweep.
  await page.waitForFunction(() => document.querySelector('[data-site="no-sequel"] [data-orbit-lift]'));
  // The cursor rises beyond its reserved square on compact routes. The
  // sibling containing story captions must paint over that extension.
  expect(await sweep.evaluate(lift => {
    const site = lift.closest('[data-site]')!;
    const cards = document.querySelector('[data-node][aria-current]')!.parentElement!;
    const z = (el: Element) => Number.parseInt(getComputedStyle(el).zIndex) || 0;
    return z(cards) > z(site) || (z(cards) === z(site) &&
      !!(site.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBe(true);
  const pass = await sweep.evaluate(async lift => {
    const front = lift.querySelector('[data-orbit-arc="front"]')!;
    const rear = lift.querySelector('[data-orbit-arc="rear"]')!;
    const arrow = front.querySelector('[data-orbit-spin]')!;
    // Both halves share one inward-pointing path for the whole flight.
    const source = arrow.querySelector('use')!.href.baseVal.slice(1);
    const path = document.getElementById(source)!.querySelector('path')!;
    const inward = (() => {
      const step = path.getTotalLength() / 4;
      return [0, 1, 2, 3].every(i => {
        // Each 6-unit base spans the outside rim, with the tip seven
        // units nearer to the centre along that same radius.
        const base = path.getPointAtLength(i * step + 3);
        const tip = path.getPointAtLength(i * step + 3 + step / 2);
        return Math.abs(Math.hypot(base.x, base.y) - 100) < .01 &&
          Math.hypot(tip.x - base.x * .93, tip.y - base.y * .93) < .01;
      });
    })();
    const scan = document.querySelector<HTMLCanvasElement>('[data-story-build=in][data-hologram=no-sequel]')!;
    const rise = parseFloat(getComputedStyle(lift).getPropertyValue('--lift'));
    const frames = [];
    while (lift.isConnected && scan.isConnected) {
      const progress = Number(scan.dataset.progress);
      frames.push({
        progress, cursor: Number(lift.getAttribute('data-progress')),
        height: new DOMMatrix(getComputedStyle(front).transform).f / rise,
        back: new DOMMatrix(getComputedStyle(rear).transform).f / rise,
        turn: -parseFloat(getComputedStyle(arrow).getPropertyValue('--orbit-angle')),
        descent: Number(lift.getAttribute('data-descent')), light: Number(getComputedStyle(lift).opacity),
      });
      await new Promise(requestAnimationFrame);
    }
    return { frames, inward, seated: lift.isConnected && !lift.hasAttribute('data-orbit-lift'),
      resting: new DOMMatrix(getComputedStyle(front).transform).f,
      turn: parseFloat(getComputedStyle(arrow).getPropertyValue('--orbit-angle')) };
  });
  expect(pass.inward).toBe(true);
  expect((await remaining.jsonValue())[0]).toBeLessThanOrEqual(121);
  expect(pass.seated).toBe(true);
  expect(pass.resting).toBeCloseTo(0, 3);
  expect(pass.turn).toBe(-180);
  const down = pass.frames.filter(row => row.descent > 0);
  expect(down.length).toBeGreaterThan(3);
  expect(down[0].height).toBeGreaterThan(.9);
  expect(down.at(-1)!.height).toBeLessThan(.1);
  const lit = pass.frames.filter(row => row.progress > .26 && row.progress < .8);
  expect(lit.length).toBeGreaterThan(1);
  expect(lit[0].turn).toBeLessThan(lit.at(-1)!.turn);
  for (let i = 1; i < pass.frames.length; i++) {
    expect(pass.frames[i].turn).toBeGreaterThanOrEqual(pass.frames[i - 1].turn);
  }
  for (const row of pass.frames) {
    expect(row.cursor).toBe(row.progress);
    expect(row.back).toBeCloseTo(row.height, 4);
    const frontier = (row.progress * 1.034 - .233) / .64;
    const drop = row.descent ** 2 * (3 - 2 * row.descent);
    expect(row.height).toBeCloseTo(Math.max(0, Math.min(1, frontier)) * (1 - drop), 3);
    expect(row.light).toBe(1);
  }
  await expect(sweep).toHaveCount(0);
  const cursor = page.locator('[data-ground-ring] [data-reticle]');
  const bearing = () => cursor.evaluate(el => getComputedStyle(el).transform);
  const first = await bearing();
  await expect.poll(bearing).not.toBe(first);
  expect(await cursor.evaluate(el => getComputedStyle(el).animationIterationCount)).toBe('infinite');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await map(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(sweep).toHaveCount(0);
  const inspect = page.locator('[data-inspect]');
  await inspect.press('Enter');
  await expect(cursor).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(inspect).toBeFocused();
  await expect(cursor).toHaveCount(1);
  await expect(sweep).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(cursor).toHaveCount(0);
  await expect(page.locator('[data-ground-ring] ellipse')).toBeVisible();
});

test('the grounded cursor stays still with Terra animation disabled or reduced motion', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:terra:animation', location.search.includes('act18d3') ? 'off' : 'low'));
  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/story?story=' + (reduced ? 'main_5' : 'act18d3'));
    const ring = page.locator('[data-ground-ring]');
    await expect(ring.locator('ellipse')).toBeVisible();
    await expect(ring.locator('[data-orbit-lift], [data-reticle]')).toHaveCount(0);
    expect(await ring.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  }
});

for (const [main, city, next, local] of [
  ['main_10', 'victoria', 'main_11', 'highbury'],
  ['act13side', 'kazimierz', 'act12mini', 'wanderer-hamlet'],
]) test(city + ' stays drawn while ' + local + ' builds and clears on a Story switch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  await page.goto('/story?story=' + main);
  const site = page.locator('[data-site]');
  const scan = page.locator('canvas[data-story-build]');
  await expect(site).toHaveAttribute('data-site', city);
  await expect(page.locator('[data-detail=' + city + '][data-state=ready]')).toBeAttached();
  await expect(scan).toHaveCount(0);
  await expect(site.locator('[data-orbit-lift]')).toHaveCount(0);

  // Record even a single-frame overlay. The large model used to flash
  // on the first frame before a new miniature had finished decoding.
  const events = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const observer = new MutationObserver(records => {
      for (const row of records) {
        // A held exit starts on the existing canvas at the end of the flight.
        for (const node of row.type === 'attributes' ? [row.target] : row.addedNodes) {
          if (node instanceof HTMLCanvasElement && node.dataset.storyBuild) {
            seen.push(node.dataset.hologram + ':' + node.dataset.storyBuild);
          }
        }
      }
    });
    observer.observe(document.querySelector('[data-terra-motion=atlas]')!, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['data-story-build'],
    });
    return { seen, observer };
  });
  const select = async (story: string, landmark: string, direction: string) => {
    await map(page).locator('[data-node][data-story-id="' + story + '"]').dispatchEvent('click');
    await expect(page.locator('[data-hologram=' + local + ']')).toHaveAttribute('data-story-build', direction);
    await expect(site).toHaveAttribute('data-site', landmark);
    await expect(site.locator('[data-orbit-lift]')).toHaveCount(direction === 'in' ? 1 : 0);
    await expect(scan).toHaveCount(0);
    await expect(site.locator('[data-ground-ring] [data-reticle]')).toBeAttached();
  };
  await select(next, local, 'in');
  await select(main, city, 'out');
  await expect(page.locator('[data-detail=' + city + '][data-state=ready]')).toBeAttached();
  await expect(site.locator('[data-orbit-lift]')).toHaveCount(0);
  expect(await events.evaluate(({ seen, observer }) => {
    observer.disconnect();
    return seen;
  })).toEqual([local + ':in', local + ':out']);
});

test('a standalone story gets the selection orbit and keeps its camera when dismissed on terrain', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  await page.goto('/story?place=azure-dream');
  const target = page.locator('[data-landmark=azure-dream]');
  await expect(target).toBeInViewport();
  // Even the first tap on a visible miniature must skip the lift. Detect
  // transient scans as well as any left behind after the camera settles.
  const animations = await page.evaluateHandle(() => {
    const matches = '[data-orbit-lift], [data-story-build]';
    const seen: string[] = [];
    const observer = new MutationObserver(records => {
      for (const row of records) for (const el of row.addedNodes) {
        if (el instanceof Element && (el.matches(matches) || el.querySelector(matches))) seen.push(el.tagName);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return { seen, observer };
  });
  const before = await projection(page);
  if (isMobile) await target.tap();
  else await target.click();
  await expect(page.locator('[data-site=azure-dream] [data-reticle]')).toBeVisible();
  await expect(page.locator('[data-orbit-lift], [data-story-build]')).toHaveCount(0);
  await expect(page.locator('[data-node]')).toHaveAttribute('data-story-id', 'act50side');
  await expect(page.locator('[data-terra-model], [data-route]')).toHaveCount(0);
  await settle(page);
  const selected = await projection(page);
  expect(selected.width).not.toBeCloseTo(before.width);
  await expect(page.locator('[data-ground-ring] [data-reticle]')).toBeAttached();
  expect(await animations.evaluate(({ seen, observer }) => {
    observer.disconnect();
    return seen;
  })).toEqual([]);
  const { x, y } = await emptyTerrain(page);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.locator('[data-site], [data-node]')).toHaveCount(0);
  await expect(map(page)).toBeFocused();
  await settle(page);
  const held = await projection(page);
  for (const key of ['left', 'top', 'width'] as const) expect(Math.abs(held[key] - selected[key])).toBeLessThan(.1);
});

test('the main_4 cursor and first visible scan rows overlap the tail of the atlas flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  // Discover the actual asset, then keep a decoded copy in the document
  // under test. Navigation alone need not preserve Chrome's image cache.
  await page.goto('/story?story=main_4');
  const tile = page.locator('[data-detail=extinguished-flames][data-state=ready]').first();
  await expect(tile).toBeAttached();
  const url = await tile.evaluate((image: HTMLImageElement) => image.currentSrc);
  await page.goto('/story?story=main_5');
  await expect(page.locator('[data-site=lungmen] [data-reticle]')).toBeVisible();
  const warm = await page.evaluateHandle(async url => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    return image;
  }, url);
  await settle(page);
  const first = await atlas(page).evaluate(world => {
    const button = document.querySelector<HTMLElement>('[data-node][data-story-id=main_4]')!;
    const sample = () => {
      const scan = world.querySelector<HTMLCanvasElement>('[data-story-build=in][data-hologram=extinguished-flames]');
      if (!scan || !(Number(scan.dataset.progress) > 0)) return;
      const pixels = scan.getContext('2d')!.getImageData(0, 0, scan.width, scan.height).data;
      if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) return;
      const flight = world.getAnimations().find(a => 'transitionProperty' in a && a.transitionProperty === 'transform');
      return { remaining: flight ? Number(flight.effect!.getComputedTiming().endTime) - Number(flight.currentTime) : 0,
        delay: Number(scan.dataset.delayMs), duration: Number(scan.dataset.durationMs), progress: scan.dataset.progress,
        cursor: document.querySelector<SVGElement>('[data-site=extinguished-flames] [data-orbit-lift]')?.dataset.progress };
    };
    // Capture the first painted rows as their progress is published.
    // The next animation frame may already be past the end of the flight.
    return new Promise<NonNullable<ReturnType<typeof sample>>>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        const first = sample();
        if (!first) return;
        observer.disconnect();
        clearTimeout(timeout);
        resolve(first);
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        reject(new Error('No visible scan on the satellite town'));
      }, 4000);
      observer.observe(world, { subtree: true, attributes: true, attributeFilter: ['data-progress'] });
      button.click();
    });
  });
  await warm.dispose();
  expect(first.delay).toBe(0);
  expect(first.duration).toBeGreaterThanOrEqual(540);
  expect(first.duration).toBeLessThanOrEqual(756);
  expect(first.cursor).toBe(first.progress);
  expect(first.remaining).toBeGreaterThan(0);
  expect(first.remaining).toBeLessThanOrEqual(121);
});

test('the Katorga cursor waits for a retargeted flight, cancels obsolete builds and still allows inspection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enableHolograms(page);
  await page.goto('/story?story=main_16');
  const select = (id: string) => map(page).locator('[data-node][data-story-id="' + id + '"]').dispatchEvent('click');
  await expect(page.locator('[data-site=ursus]')).toBeVisible();
  await select('act10d5');
  await select('act51side');
  await expect(page.locator('[data-story-build=in][data-hologram=katorga]')).toBeAttached();
  await expect(page.locator('[data-hologram=peterheim]')).toHaveCount(0);
  await expect(page.locator('[data-site=katorga] [data-orbit-lift]')).toBeVisible();
  await select('main_16');
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  await settle(page);
  await select('act51side');
  await page.locator('[data-site=katorga] [data-inspect]').press('Enter');
  await expect(page.locator('[data-inspecting="true"]')).toBeAttached();
  await page.keyboard.press('Escape');
  await settle(page);
  await expect(page.locator('[data-site=katorga] [data-reticle]')).toBeVisible();
  await expect(page.locator('[data-story-build], [data-orbit-lift]')).toHaveCount(0);
});
