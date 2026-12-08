import { expect, test, type Page } from '@playwright/test';
import { stubYouTube, youtube } from './youtube-stub';
import { signedHeads, stubMonsterSiren } from './monster-siren-stub';

// The fixed entrance fixture is historical; its lifecycle must outlive its event window.
const schedulePath = '/schedule?past=1';
const eventPath = '/events/' + encodeURIComponent("[Rerun] The Masses' Travels Rerun");
const adelePath = '/events/' + encodeURIComponent('[Rerun] So Long, Adele Rerun');
const crossingPath = '/events/' + encodeURIComponent('[Story Collection] Crossing');
const dialog = (page: Page) => page.getByRole('dialog', { name: "Opening The Masses' Travels" });
// A short, data-only native timeline keeps lifecycle tests independent of CDN availability.
// Real recovered shader/art packs are reviewed separately on the checked-source Preview.
const scene = { schemaVersion: 1, width: 1280, height: 720, duration: 4,
  clip: 'fixture', nodes: [], curves: [], textures: [], materials: [], shaders: [],
  sound: { file: 'entrance.wav', offset: .05, duration: .1 } };
async function media(page: Page, fail: boolean | 'slow' = false) {
  const requests: string[] = [];
  const wav = Buffer.alloc(44 + 9600);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(9600, 40);
  await page.route('**/event-transitions/players/**', async route => {
    const file = new URL(route.request().url()).pathname.split('/').at(-1)!;
    requests.push(file);
    if (file === 'menu.webp' && fail !== true) return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=', 'base64') });
    if (fail === 'slow') await new Promise(resolve => setTimeout(resolve, 2500));
    if (fail) return route.fulfill({ status: 404, body: 'unavailable' });
    if (file === 'scene.json') return route.fulfill({ json: scene });
    return route.fulfill({ contentType: 'audio/wav', body: wav });
  });
  return requests;
}
async function eventLink(page: Page, destination = eventPath) {
  await expect(page.getByRole('button', { name: 'Past', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const link = page.locator(`a[href="${destination}"]`).first();
  // Keep the historical fixture reachable after newer events fill the first batch.
  while (!await link.count()) {
    const more = page.locator('.load-on-scroll');
    if (!await more.count()) break;
    const count = await page.locator('.events-row').count();
    await more.scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.events-row').count()).toBeGreaterThan(count);
  }
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  return link;
}
async function open(page: Page) {
  await page.goto(schedulePath);
  return eventLink(page);
}
async function unlocked(page: Page) {
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).not.toBe('hidden');
  await expect.poll(() => page.evaluate(() => document.documentElement.style.scrollbarGutter)).toBe('');
}
for (const theme of ['dark', 'light']) {
  test(`clicking or tapping anywhere skips without a corner button (${theme})`, async ({ page, isMobile }) => {
    await media(page);
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    for (const corner of [false, true]) {
      const link = await open(page); await link.click();
      await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
      const skip = dialog(page).getByRole('button', { name: 'Skip intro', exact: true });
      await expect(skip).toBeFocused();
      await expect(skip).toHaveText('');
      const viewport = page.viewportSize()!;
      const position = corner ? { x: 2, y: viewport.height - 2 } : { x: viewport.width / 2, y: viewport.height / 2 };
      if (isMobile) await page.touchscreen.tap(position.x, position.y);
      else await page.mouse.click(position.x, position.y);
      await unlocked(page);
      await expect(page.locator('#page-content')).toBeFocused();
      await expect(page).toHaveURL(/\/events\//);
      await expect(page.getByRole('heading', { level: 1 })).toContainText("Masses' Travels");
      await page.goBack(); await expect(page).toHaveURL(/\/schedule\?past=1$/);
    }
  });
  test(`native entrance uses the viewport, docks and leaves Back usable (${theme})`, async ({ page }) => {
    const requests = await media(page);
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    const link = await open(page); await link.click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
    await expect(page.locator('.artwork-heading')).toHaveCSS('opacity', '0');
    await expect(page.locator('.event-detail-sticky-nav')).toHaveCSS('opacity', '0');
    const launchTime = page.getByRole('button', { name: 'Launch Time', exact: true, includeHidden: true });
    await expect(launchTime).toHaveCSS('opacity', '0');
    const glass=page.locator('.artwork-glass').first();
    await expect(glass).toHaveCSS('opacity','1');
    await expect(glass).toHaveCSS('backdrop-filter','blur(5px)');
    await expect(glass.locator(':scope > *').first()).toHaveCSS('opacity','0');
    const bounds = await dialog(page).boundingBox();
    const viewport = page.viewportSize()!;
    expect(Math.abs(bounds!.width - viewport.width)).toBeLessThan(2);
    expect(Math.abs(bounds!.height - viewport.height)).toBeLessThan(2);
    expect(await page.evaluate(() => document.elementFromPoint(innerWidth - 2, innerHeight / 2)?.tagName)).toBe('CANVAS');
    await expect(dialog(page)).toHaveAttribute('data-phase', 'docking');
    await unlocked(page);
    await expect(page.locator('.artwork-heading')).toHaveCSS('opacity', '1');
    await expect(page.locator('.event-detail-sticky-nav')).toHaveCSS('opacity', '1');
    await expect(launchTime).toHaveCSS('opacity', '1');
    await expect(page.locator('#event-section-panel-banner')).toHaveCSS('opacity', '1');
    await expect(glass.locator(':scope > *').first()).toHaveCSS('opacity','1');
    await expect(page.locator('[data-event-entrance-art="act42sre"] img')).toHaveAttribute('src', /menu.webp/);
    expect(requests).not.toContain('entrance.wav'); // Audio is opt-in.
    await page.goBack(); await expect(page).toHaveURL(/\/schedule\?past=1$/); await unlocked(page);
    await page.goForward(); await expect(page).toHaveURL(/\/events\//); await unlocked(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
for (const key of ['Escape', 'Enter', 'Space']) test(`${key} releases the modal, focus and scroll lock`, async ({ page }) => {
  await media(page);
  let link = await open(page); await link.focus(); await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible(); await page.keyboard.press(key); await unlocked(page);
  await expect(page.locator('#page-content')).toBeFocused();
  await expect(page).toHaveURL(/\/events\//); await page.goBack(); await expect(page).toHaveURL(/\/schedule\?past=1$/); link = page.locator(`a[href="${eventPath}"]`).first(); await link.click();
  await expect(dialog(page)).toBeVisible(); await page.keyboard.press(key);
  await unlocked(page); await expect(page.locator('#page-content')).toBeFocused();
});
test('reduced motion avoids the entrance and its downloads', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests = await media(page); const link = await open(page); await link.click();
  await expect(page).toHaveURL(/\/events\//); await unlocked(page);
  expect(requests).not.toContain('scene.json');
  await expect(page.locator('.artwork-heading')).toHaveCSS('opacity', '1');
  expect(await page.locator('.artwork-heading').evaluate(el=>el.getAnimations().length)).toBe(0);
});
test('missing entrance assets leave a usable event page', async ({ page }) => {
  await media(page, true); const link = await open(page); await link.click();
  await expect(page).toHaveURL(/\/events\//); await unlocked(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText("Masses' Travels");
  await expect(page.locator('.event-page-art img')).not.toHaveAttribute('src', /menu.webp/);
});
test('Back and a reduced-motion change cancel an active entrance', async ({ page }) => {
  await media(page); const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await expect(page).toHaveURL(/\/events\//); await page.goBack(); await expect(page).toHaveURL(/\/schedule\?past=1$/); await unlocked(page);
  await page.locator(`a[href="${eventPath}"]`).first().click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await unlocked(page);
});
test('cold-tap SFX waits for its download, uses its cue and holds event music', async ({ page }) => {
  await stubYouTube(page, 'allow', { mediaConsent: true, dataSaver: true });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 1, values: { eventMusic: true } }));
    const starts: number[] = []; Object.assign(window, { __entranceStarts: starts });
    // Compare against the same native clock read used to schedule the cue. A second
    // currentTime read can cross an audio render quantum before the spy executes.
    const clock = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime')!;
    const reads = new WeakMap<BaseAudioContext, number>();
    Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { ...clock, get(this: BaseAudioContext) {
      const value = clock.get!.call(this) as number; reads.set(this, value); return value;
    } });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(when = 0, ...rest) {
      starts.push(when - (reads.get(this.context) ?? this.context.currentTime)); return original.call(this, when, ...rest);
    };
  });
  const requests = await media(page);
  await page.route('**/entrance.wav', async route => {
    // Real cold taps can take longer than the old 120 ms sound-only deadline.
    await new Promise(resolve => setTimeout(resolve, 350));
    await route.fallback();
  });
  const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __entranceStarts: number[] }).__entranceStarts.length)).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __entranceStarts: number[] }).__entranceStarts[0])).toBeCloseTo(.05, 2);
  expect(requests).toContain('entrance.wav');
  expect(await page.evaluate(() => (window as unknown as { __pageYt?: { state: number } }).__pageYt?.state)).not.toBe(1);
  await unlocked(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pageYt?: { state: number } }).__pageYt?.state)).toBe(1);
});

test('a slow pack cannot leave a blocking black screen', async ({ page }) => {
  await page.clock.install();
  await media(page, 'slow'); const link = await open(page); await link.click();
  await expect(dialog(page)).toBeVisible();
  // The pack's 2500 ms delay runs in Node; advance only the browser's 1800 ms watchdog.
  await page.clock.runFor(2000);
  // Observe the virtual deadline immediately; a later failed download must not satisfy it.
  expect(await dialog(page).isVisible()).toBe(false);
  await expect(page).toHaveURL(/\/events\//); await unlocked(page);
});
test('modified event links leave the current page without an intro', async ({ page }) => {
  await media(page); const link = await open(page);
  await link.click({ modifiers: ['Control'] });
  await expect(page).toHaveURL(/\/schedule\?past=1$/); await unlocked(page);
});

test('unavailable SFX leaves animation and theme handoff usable without an idle audio context', async ({ page }) => {
  await stubYouTube(page);
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 1, values: { eventMusic: true } }));
    const contexts: AudioContext[] = []; Object.assign(window, { __entranceContexts: contexts });
    const resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function() { contexts.push(this); return resume.call(this); };
  });
  await media(page);
  await page.route('**/entrance.wav', route => route.fulfill({ status: 404, body: 'unavailable' }));
  const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __entranceContexts: AudioContext[] }).__entranceContexts[0]?.state)).toBe('suspended');
  await unlocked(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pageYt?: { state: number } }).__pageYt?.state)).toBe(1);
});

test('official event music prepares its address under the intro and starts from the CDN at handoff', async ({ page }) => {
  await stubYouTube(page, 'allow', { dataSaver: false });
  const siren = await stubMonsterSiren(page); await signedHeads(page);
  await page.addInitScript(() => localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 2, values: { eventMusic: true } })));
  await media(page); const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => siren.links).toContain('232236');
  expect(siren.resolves).toEqual([]);
  expect(siren.cdn.filter(request => request.method === 'GET')).toEqual([]);
  await unlocked(page);
  await expect(page.locator('[data-page-audio]')).toHaveAttribute('data-page-audio', 'playing');
  expect(siren.resolves).toEqual([]);
  expect(siren.cdn.some(request => request.method === 'GET' && request.url.includes('/232236.wav'))).toBe(true);
});

for (const consent of [true, false]) {
  test(`Crossing's verified lobby music ${consent ? 'starts during the entrance and continues through docking' : 'stays silent without media consent'}`, async ({ page, isMobile }) => {
    test.setTimeout(60_000);
    await stubYouTube(page, 'allow', { dataSaver: false, mediaConsent: false });
    const siren = await stubMonsterSiren(page); await signedHeads(page);
    await page.route('**/music-catalogue.json', route => route.fulfill({ json: {
      songs: [{ cid: '232227', title: 'Crossing' }],
    } }));
    await page.addInitScript(consent => {
      localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: { eventMusic: true } }));
      localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
        version: 1, analytics: false, externalMedia: consent, externalMediaChosen: true, savedAt: Date.now() - 1,
      }));
      const lobby = { starts: [] as { phase: string; at: number }[], animationStarted: null as number | null, audio: null as HTMLAudioElement | null };
      Object.assign(window, { __crossingLobby: lobby });
      new MutationObserver(records => {
        if (lobby.animationStarted === null && records.some(record => record.target instanceof HTMLDialogElement
          && record.target.matches('dialog.event-entrance[data-phase="playing"]'))) lobby.animationStarted = performance.now();
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function() {
        if (this instanceof HTMLAudioElement && /(?:music-audio\/232227|\/232227\.wav)/.test(this.src)) {
          lobby.audio = this;
          const phase = document.querySelector<HTMLDialogElement>('dialog.event-entrance[open]')?.dataset.phase ?? 'closed';
          lobby.starts.push({ phase, at: performance.now() });
        }
        return play.call(this);
      };
    }, consent);
    const requests = await media(page);
    await page.route('**/act20mini/*/scene.json', route => route.fulfill({ json: { ...scene, duration: 6, sound: null } }));
    await page.goto(schedulePath, { waitUntil: 'domcontentloaded' });
    const link = await eventLink(page, crossingPath);
    if (isMobile) await link.tap();
    else await link.click();
    const intro = page.getByRole('dialog', { name: 'Opening Crossing', exact: true });
    const playback = page.locator('[data-page-audio]');
    const lobby = () => page.evaluate(() => {
      const { starts, animationStarted, audio } = (window as unknown as {
        __crossingLobby: { starts: { phase: string; at: number }[]; animationStarted: number | null; audio: HTMLAudioElement | null };
      }).__crossingLobby;
      return {
        phases: starts.map(start => start.phase),
        cueDelay: starts[0] && animationStarted !== null ? starts[0].at - animationStarted : null,
        time: audio?.currentTime ?? 0, paused: audio?.paused ?? true,
      };
    });
    await expect(intro).toHaveAttribute('data-phase', 'playing');
    let playingTime = 0;
    if (consent) {
      await expect(playback).toHaveAttribute('data-page-audio', 'playing');
      await expect(intro).toHaveAttribute('data-phase', 'playing');
      await expect.poll(async () => (await lobby()).time).toBeGreaterThan(0);
      playingTime = (await lobby()).time;
      const began = await lobby();
      expect(began.phases).toEqual(['playing']);
      expect(began.cueDelay).toBeGreaterThanOrEqual(1300);
    } else await expect(playback).toHaveCount(0);
    await expect(intro).toHaveAttribute('data-phase', 'docking');
    await expect(intro).toBeHidden();
    if (consent) {
      await expect(playback).toHaveAttribute('data-page-audio', 'playing');
      const landed = await lobby();
      expect(landed.phases).toEqual(['playing']);
      expect(landed.paused).toBe(false);
      expect(landed.time).toBeGreaterThan(playingTime);
    } else {
      expect((await lobby()).phases).toEqual([]);
      expect([...siren.links, ...siren.resolves, ...siren.files]).toEqual([]);
    }
    expect(requests).not.toContain('entrance.wav');
  });
}

test('native shader buffers, animated material values and soft masks render on the GPU', async ({ page }) => {
  await media(page);
  const transform = { name: 'mask', parent: null, active: true, alpha: 1, position: [0, 0], z: 0,
    size: [400, 400], pivot: [.5, .5], anchorMin: [.5, .5], anchorMax: [.5, .5], scale: [1, 1, 1], rotation: [0, 0, 0, 1] };
  const vertex = `#version 300 es
#define HLSLCC_ENABLE_UNIFORM_BUFFERS 1
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
layout(std140) uniform UnityPerDraw { vec4 hlslcc_mtx4x4unity_ObjectToWorld[4]; };
#else
uniform vec4 hlslcc_mtx4x4unity_ObjectToWorld[4];
#endif
uniform vec4 hlslcc_mtx4x4unity_MatrixVP[4]; in vec4 in_POSITION0;
void main(){gl_Position=mat4(hlslcc_mtx4x4unity_MatrixVP[0],hlslcc_mtx4x4unity_MatrixVP[1],hlslcc_mtx4x4unity_MatrixVP[2],hlslcc_mtx4x4unity_MatrixVP[3])*mat4(hlslcc_mtx4x4unity_ObjectToWorld[0],hlslcc_mtx4x4unity_ObjectToWorld[1],hlslcc_mtx4x4unity_ObjectToWorld[2],hlslcc_mtx4x4unity_ObjectToWorld[3])*in_POSITION0;}`;
  const fragment = `#version 300 es
uniform vec4 _Tint; uniform vec2 _Offset; out vec4 result;
void main(){result=vec4(_Tint.r,_Offset.x,0.0,1.0);}`;
  // The red channel is the animated `_Tint`: the node sets it to 0 and the shared material to
  // 1, so a value between the two proves the curve drives it. The curve stays inside that band
  // for the whole scene (0.25 rising to 0.5) and the scene outlasts the test, so the reading
  // does not depend on how long a busy machine took to reach it. Keyed 0 to 1 over 4 s, the
  // upper bound was a three-second deadline in disguise.
  await page.route('**/event-transitions/**/scene.json', route => route.fulfill({ json: { ...scene, duration: 30, nodes: [
    { ...transform, rectMask: true, maskSoftness: [80, 80] },
    { ...transform, name: 'art', parent: 0, size: [800, 800], localPosition: [0, 0, 0],
      uniforms: { _Tint: [0, 0, 0, 1], _Offset: [.75, 0, 0, 0] },
      image: { texture: null, rect: { x: 0, y: 0, width: 1, height: 1 }, offset: { x: 0, y: 0 }, spriteSize: [1, 1], border: [0, 0, 0, 0], color: [1, 1, 1, 1], material: 0, type: 0, preserveAspect: false, fill: 1, fillMethod: 0, clockwise: true, origin: 0 } },
  ], curves: [{ node: 1, property: 'uniforms._Tint.0', keys: [[0, .25, .25/30, .25/30, 0, 1/3, 1/3], [30, .5, .25/30, .25/30, 0, 1/3, 1/3]] }],
  shaders: [{ name: 'native buffer/mask fixture', vertex, fragment, defaults: {}, samplers: {}, blend: [{ name: '<noninit>', val: 5 }, { name: '<noninit>', val: 10 }] }],
  materials: [{ name: 'shared material', shader: 0, values: { _Tint: [1, 0, 0, 1] }, textures: {} }],
  } }));
  const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(900);
  const pixels = await page.locator('.event-entrance canvas').evaluate(canvas => new Promise<{ center: number[]; edge: number[]; outside: number[]; error: number }>(resolve => {
    requestAnimationFrame(() => {
      const element = canvas as HTMLCanvasElement, gl = element.getContext('webgl2')!;
      const fit = Math.max(element.width / 1280, element.height / 720);
      const read = (y: number) => { const pixel = new Uint8Array(4); gl.readPixels(Math.floor(element.width / 2), Math.round(y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return [...pixel]; };
      resolve({ center: read(element.height / 2), edge: read(element.height / 2 + 180 * fit), outside: read(1), error: gl.getError() });
    });
  }));
  expect(pixels.error).toBe(0);
  expect(pixels.center[0]).toBeGreaterThan(50); expect(pixels.center[0]).toBeLessThan(140);
  expect(pixels.center[1]).toBeCloseTo(191, -1);
  expect(pixels.edge[1]).toBeGreaterThan(20); expect(pixels.edge[1]).toBeLessThan(pixels.center[1] - 30);
  expect(pixels.outside.slice(0, 3)).toEqual([0, 0, 0]);
});

test('native channel masks reveal artwork without drawing masks or retaining the previous frame', async ({ page }) => {
  await page.clock.install();
  await media(page);
  const transform = { name: 'art', parent: null, active: true, alpha: 1, position: [0, 0], z: 0,
    size: [1280, 720], pivot: [.5, .5], anchorMin: [.5, .5], anchorMax: [.5, .5], scale: [1, 1, 1], rotation: [0, 0, 0, 1] };
  const image = (color: number[]) => ({ texture: null, rect: { x: 0, y: 0, width: 1, height: 1 }, offset: { x: 0, y: 0 }, spriteSize: [1, 1], border: [0, 0, 0, 0], color, material: null, type: 0, preserveAspect: false, fill: 1, fillMethod: 0, clockwise: true, origin: 0 });
  await page.route('**/event-transitions/**/scene.json', route => route.fulfill({ json: { ...scene, duration: 8, nodes: [
    { ...transform, image: image([0, 1, 0, 1]) },
    { ...transform, name: 'invisible channel writer', size: [200, 200], image: image([1, 0, 0, 1]), stencil: { compare: 0, operation: 2, readMask: 0, writeMask: 8, colorMask: 0 } },
    { ...transform, name: 'outside matte', image: image([0, 0, 0, 1]), stencil: { compare: 2, operation: 0, readMask: 8, writeMask: 0, colorMask: 15 } },
    { ...transform, name: 'inside artwork', size: [60, 60], image: image([0, 0, 1, 1]), stencil: { compare: 1, operation: 0, readMask: 8, writeMask: 0, colorMask: 15 } },
  ], textures: [], materials: [], shaders: [], curves: [{ node: 1, property: 'position.1', keys: [[0, 0, null, null, 0, 1/3, 1/3], [3, 0, null, null, 0, 1/3, 1/3], [4, 250, null, null, 0, 1/3, 1/3]] }] } }));
  const link = await open(page); await link.click();
  await expect(dialog(page)).toHaveAttribute('data-phase', 'playing');
  const pixels = () => page.locator('.event-entrance canvas').evaluate(canvas => {
    const element = canvas as HTMLCanvasElement, gl = element.getContext('webgl2')!, fit = Math.max(element.width / 1280, element.height / 720);
    const read = (y: number) => { const pixel = new Uint8Array(4); gl.readPixels(Math.floor(element.width / 2), Math.round(element.height / 2 + y * fit), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return [...pixel].slice(0, 3); };
    // The player preserves its drawing buffer; all samples read the same frame.
    return { center: read(0), edge: read(70), moved: read(250), error: gl.getError() };
  });
  // Hold the initial stencil layout through GPU startup, then inspect each state in one frame.
  // Separate awaited reads can otherwise observe different curve positions.
  await expect.poll(pixels).toMatchObject({ center: [0, 0, 255], edge: [0, 255, 0], moved: [0, 0, 0], error: 0 });
  // Check the final pose without queueing hundreds of intermediate GPU frames.
  // fastForward fires one RAF at the target time; the preserved buffer is read above.
  await page.clock.fastForward(4100);
  await expect.poll(pixels, { timeout: 5000 }).toMatchObject({ moved: [0, 255, 0], center: [0, 0, 0], error: 0 });
  await page.keyboard.press('Escape'); await unlocked(page);
});


test('native entrance takes audio from a playing personal song and restores it on Back', async ({page}) => {
  await stubYouTube(page);
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: { eventMusic: true } }));
    Object.assign(window, { __entranceStarts: [] as number[] });
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(when=0,...rest){
      (window as unknown as {__entranceStarts:number[]}).__entranceStarts.push(when-this.context.currentTime);
      return start.call(this,when,...rest);
    };
  });
  await media(page); await page.goto('/music?view=library');
  await page.locator('.music-library-row .music-song-row-main').first().click();
  await expect.poll(async()=>(await youtube(page))?.state).toBe(1);
  const song=(await youtube(page))!.videoId;
  await page.evaluate(()=>(window as unknown as {next:{router:{push:(path:string)=>Promise<void>}}}).next.router.push('/schedule?past=1'));
  await (await eventLink(page)).click();
  await expect(dialog(page)).toHaveAttribute('data-phase','playing');
  await expect.poll(async()=>(await youtube(page))?.state).toBe(2);
  await expect.poll(()=>page.evaluate(()=>(window as unknown as {__entranceStarts:number[]}).__entranceStarts.length)).toBe(1);
  await unlocked(page);
  await expect(page.locator('[data-page-audio]')).toHaveAttribute('data-page-audio','playing');
  await page.goBack(); await expect(page).toHaveURL(/\/schedule\?past=1$/);
  await expect.poll(async()=>(await youtube(page))?.state).toBe(1);
  expect((await youtube(page))?.videoId).toBe(song);
});

test('Adele replaces a warmed night scene at dawn and docks on the day artwork', async ({ page, isMobile }) => {
  test.setTimeout(60_000);
  const request = new Set<string>();
  const dawn = new Date(Date.UTC(2026, 11, 3, 13));
  await page.clock.setFixedTime(new Date(dawn.getTime() - 60_000));
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia-site-server', 'en');
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() - 1,
    }));
  });
  await page.route('**/act27sre/bd6f36d0c595/**', route => {
    const [, folder, file] = new URL(route.request().url()).pathname.split('/').slice(-3);
    request.add(`${folder}/${file}`);
    if (file === 'scene.json') return route.fulfill({ json: { ...scene, sound: null } });
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1cAAAAASUVORK5CYII=', 'base64') });
  });

  await page.goto(schedulePath, { waitUntil: 'domcontentloaded' });
  const link = await eventLink(page, adelePath);
  await link.focus();
  await expect.poll(() => request.has('night/scene.json')).toBe(true);
  await page.clock.setFixedTime(dawn);
  if (isMobile) await link.tap();
  else await page.keyboard.press('Enter');
  const intro = page.getByRole('dialog', { name: 'Opening So Long, Adele', exact: true });
  await expect(intro).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => request.has('day/scene.json')).toBe(true);
  await expect(page.locator('[data-event-entrance-art="act27sre"] img')).toHaveAttribute('src', /day\/menu\.webp/);
  await expect(intro).toHaveAttribute('data-phase', 'docking');
  await expect(intro).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/schedule\?past=1$/);
  await expect(page.getByRole('button', { name: 'Past', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goForward();
  await expect(page).toHaveURL(url => url.pathname === adelePath);
  await expect(intro).toBeHidden();
  await expect(page.locator('[data-event-entrance-art="act27sre"] img')).toHaveAttribute('src', /night\/menu\.webp/);
});

test('Ato uses a single intro and lobby pair per visit, including after skipping', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const path = '/events/' + encodeURIComponent('[Side Story – Carnival] Ato');
  await stubYouTube(page, 'allow', { dataSaver: false });
  const siren = await stubMonsterSiren(page);
  await signedHeads(page);
  await page.addInitScript(() => localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: { eventMusic: true } })));
  await page.route('**/music-catalogue.json', route => route.fulfill({ json: { songs: [
    { cid: '232232', title: 'Ato, initial' }, { cid: '779461', title: 'Ato, afternoon' },
  ] } }));
  await media(page);
  await page.route('**/event-preview/ato-red/scene.json', route => route.fulfill({ json: { ...scene, sound: null } }));
  await page.goto(schedulePath);
  for (const [folder, cid] of [['act44side/1b3b2a5eb38d', '232232'], ['event-preview/ato-red', '779461'], ['act44side/1b3b2a5eb38d', '232232']]) {
    const link = await eventLink(page, path);
    await link.focus();
    if (isMobile) await link.tap();
    else await link.press('Enter');
    const intro = page.getByRole('dialog', { name: 'Opening Ato', exact: true });
    await expect(intro).toHaveAttribute('data-phase', 'playing');
    await intro.getByRole('button', { name: 'Skip intro' }).click();
    await expect(page.locator('[data-event-entrance-art="act44side"] img')).toHaveAttribute('src', new RegExp(folder + '/menu\\.webp$'));
    await expect(page.locator('[data-page-audio]')).toHaveAttribute('data-page-audio', 'playing');
    await expect.poll(() => siren.files.at(-1)).toContain('/' + cid);
    await page.goBack();
    await expect(page).toHaveURL(/\/schedule\?past=1$/);
  }
});
