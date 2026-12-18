import { chromium, expect, test, type Page } from '@playwright/test';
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
// A recovered Unity vertex shader in the shape the player links: buffers and all.
const vertex = `#version 300 es
#define HLSLCC_ENABLE_UNIFORM_BUFFERS 1
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
layout(std140) uniform UnityPerDraw { vec4 hlslcc_mtx4x4unity_ObjectToWorld[4]; };
#else
uniform vec4 hlslcc_mtx4x4unity_ObjectToWorld[4];
#endif
uniform vec4 hlslcc_mtx4x4unity_MatrixVP[4]; in vec4 in_POSITION0;
void main(){gl_Position=mat4(hlslcc_mtx4x4unity_MatrixVP[0],hlslcc_mtx4x4unity_MatrixVP[1],hlslcc_mtx4x4unity_MatrixVP[2],hlslcc_mtx4x4unity_MatrixVP[3])*mat4(hlslcc_mtx4x4unity_ObjectToWorld[0],hlslcc_mtx4x4unity_ObjectToWorld[1],hlslcc_mtx4x4unity_ObjectToWorld[2],hlslcc_mtx4x4unity_ObjectToWorld[3])*in_POSITION0;}`;
const quad = { parent: null, active: true, alpha: 1, position: [0, 0], z: 0, pivot: [.5, .5], anchorMin: [.5, .5], anchorMax: [.5, .5], scale: [1, 1, 1], rotation: [0, 0, 0, 1] };
const plainImage = { texture: null, rect: { x: 0, y: 0, width: 1, height: 1 }, offset: { x: 0, y: 0 }, spriteSize: [1, 1], border: [0, 0, 0, 0], color: [1, 1, 1, 1], material: 0, type: 0, preserveAspect: false, fill: 1, fillMethod: 0, clockwise: true, origin: 0 };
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
type EntranceFrame = { phase: string; stage: number[]; canvas: number[]; art: number[] | null; mark: number[] | null };
// `routes`: every route event in order, as "ms start|error|done url (why)", so a failure names
// the navigation that cut an entrance short, not only when it happened.
type EntranceLog = { phases: string[]; times: number[]; opened: number[]; frames: EntranceFrame[]; clicks: number[]; routeStarts: number[]; routeErrors: number[]; routes: string[]; contextLost: number[]; before?: unknown };
// What the entrance did, written down in the page as it happens. A test reads the list afterwards
// instead of racing a phase that lasts half a second. `frames` also measures every drawn frame:
// the entrance frame, the landing art, and where a red marker in the scene sits on the screen.
const recorded = new WeakSet<Page>();
async function record(page: Page, frames = false) {
  if (recorded.has(page)) return;
  recorded.add(page);
  await page.addInitScript(frames => {
    const log: EntranceLog = { phases: [], times: [], opened: [], frames: [], clicks: [], routeStarts: [], routeErrors: [], routes: [], contextLost: [] };
    Object.assign(window, { __entrance: log });
    const note = (phase: string) => { log.phases.push(phase); log.times.push(Math.round(performance.now())); };
    // A press that ends in a new document takes this record with it: keep what the last
    // document saw, so a failure can tell a link pressed before the page woke from the rest.
    try {
      const before = sessionStorage.getItem('__entrance');
      if (before) log.before = JSON.parse(before);
      addEventListener('pagehide', () => sessionStorage.setItem('__entrance', JSON.stringify({ ...log, frames: log.frames.length, before: undefined, left: Math.round(performance.now()) })));
    } catch { /* No storage: the record covers this document only. */ }
    // The provider gives up without a word when a route starts more than 500 ms after its
    // click, when loading passes 1.8 s, or when the GPU context is lost. These times say which.
    document.addEventListener('click', () => log.clicks.push(performance.now()), true);
    document.addEventListener('webglcontextlost', () => log.contextLost.push(performance.now()), true);
    const router = () => {
      const events = (window as unknown as { next?: { router?: { events?: { on: (name: string, handler: (...args: never[]) => void) => void } } } }).next?.router?.events;
      if (events) {
        const note = (what: string, url: unknown, why = '') => log.routes.push(`${Math.round(performance.now())} ${what} ${String(url)}${why ? ` (${why})` : ''} at ${location.pathname}`);
        events.on('routeChangeStart', (url: unknown) => { log.routeStarts.push(performance.now()); note('start', url); });
        events.on('routeChangeError', (error: unknown, url: unknown) => {
          log.routeErrors.push(performance.now());
          const e = error as { cancelled?: boolean; message?: string } | null;
          note('error', url, `${e?.cancelled ? 'cancelled: ' : ''}${e?.message ?? ''}`);
        });
        events.on('routeChangeComplete', (url: unknown) => note('done', url));
        events.on('beforeHistoryChange', (url: unknown) => note('history', url));
        events.on('hashChangeStart', (url: unknown) => note('hash start', url));
        events.on('hashChangeComplete', (url: unknown) => note('hash done', url));
      }
      else setTimeout(router, 20);
    };
    router();
    const showModal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function() {
      if (this.matches('.event-entrance')) { log.opened.push(performance.now()); note('open'); }
      return showModal.call(this);
    };
    new MutationObserver(records => {
      for (const record of records) {
        const box = record.target;
        if (!(box instanceof HTMLDialogElement) || !box.matches('.event-entrance')) continue;
        if (record.attributeName === 'open') { if (!box.open) note('closed'); }
        else if (box.open && box.dataset.phase !== 'black' && log.phases.at(-1) !== box.dataset.phase) note(box.dataset.phase!);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase', 'open'] });
    if (!frames) return;
    const box = (element: Element) => { const r = element.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
    let last = -1;
    const sample = (time: number) => {
      const dialog = document.querySelector<HTMLDialogElement>('dialog.event-entrance[open]'), phase = dialog?.dataset.phase;
      if (!dialog || !phase || phase === 'black') return;
      const stage = dialog.querySelector('.event-entrance-stage')!, canvas = dialog.querySelector('canvas')!;
      const art = document.querySelector('[data-event-entrance-art]'), gl = canvas.getContext('webgl2');
      let mark: number[] | null = null;
      if (gl && canvas.width > 1) {
        // The player keeps its drawing buffer, so the row read here is the frame on screen.
        const row = new Uint8Array(canvas.width * 4), rect = canvas.getBoundingClientRect();
        gl.readPixels(0, Math.floor(canvas.height / 2), canvas.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        let first = -1, end = -1;
        for (let x = 0; x < canvas.width; x++) if (row[x * 4] > 128 && row[x * 4 + 1] < 64) { if (first < 0) first = x; end = x + 1; }
        if (first >= 0) mark = [rect.left + first * rect.width / canvas.width, rect.left + end * rect.width / canvas.width];
      }
      if (time === last) log.frames.pop();
      last = time;
      log.frames.push({ phase, stage: box(stage), canvas: box(canvas), art: art ? box(art) : null, mark });
    };
    // Measure after each animation callback, so the reading follows the entrance's own draw.
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => request(time => { callback(time); sample(time); });
  }, frames);
}
const entranceLog = (page: Page) => page.evaluate(() => (window as unknown as { __entrance: EntranceLog }).__entrance);
const DOCKED = ['open', 'playing', 'docking', 'fading', 'closed'];
// A failed test that recorded its entrance says what the entrance did, in the job's log and
// beside the screenshot.
test.beforeEach(({ page }) => record(page));
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const log = await page.evaluate(() => (window as unknown as { __entrance?: EntranceLog }).__entrance ?? null).catch(() => null);
  if (!log) return;
  const body = JSON.stringify({ ...log, frames: log.frames.length, now: await page.evaluate(() => Math.round(performance.now())).catch(() => null), url: page.url() });
  console.log(`entrance record for "${info.title}": ${body}`);
  await info.attach('entrance-record.json', { body, contentType: 'application/json' });
});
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
    const requests = await media(page); await record(page);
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
    await unlocked(page);
    // Docking lasts 560 ms: read it from the record, a poll for the attribute can miss it.
    expect((await entranceLog(page)).phases).toEqual(DOCKED);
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
// Where the page scrollbar takes room (Windows, Linux, macOS set to always show it) the entrance
// has the whole window while the event page stops at the scrollbar. The artwork must already sit
// on the page's frame while it plays, so nothing moves when it is handed to the page.
for (const [shape, viewport] of [['a tall window', { width: 1440, height: 1000 }], ['a wide window', { width: 1440, height: 700 }]] as const) {
  test(`the entrance art stays where it lands beside a page scrollbar (${shape})`, async ({ baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the page scrollbar takes room on a desktop');
    test.setTimeout(90_000);
    // Playwright hides scrollbars by default. Without --hide-scrollbars, Chromium on Linux (CI)
    // draws bars that take room. macOS draws overlay bars: there, point
    // ARKPEDIA_CLASSIC_SCROLLBAR_BROWSER at a script that starts the test browser with
    // `-AppleShowScrollBars Always` after its other arguments.
    const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], executablePath: process.env.ARKPEDIA_CLASSIC_SCROLLBAR_BROWSER || undefined });
    try {
      const page = await browser.newPage({ baseURL, viewport, storageState: testInfo.project.use.storageState });
      await media(page); await record(page, true);
      const fragment = `#version 300 es
out highp vec4 result; void main(){result=vec4(1.0,0.0,0.0,1.0);}`;
      await page.route('**/event-transitions/**/scene.json', route => route.fulfill({ json: { ...scene, duration: 1.2, sound: null,
        nodes: [{ ...quad, name: 'marker', position: [90, 0], size: [560, 2000], uniforms: {}, image: plainImage }],
        shaders: [{ name: 'marker', vertex, fragment, defaults: {}, samplers: {}, blend: [{ name: '<noninit>', val: 5 }, { name: '<noninit>', val: 10 }] }],
        materials: [{ name: 'marker', shader: 0, values: {}, textures: {} }],
      } }));
      let log: EntranceLog | null = null, bar = 0;
      // A machine too busy to load the scene in time is given the event page with no entrance.
      // That is a different promise from this one, so such a visit is repeated, not judged.
      for (let attempt = 0; attempt < 3 && !log?.phases.includes('docking'); attempt++) {
        const link = await open(page);
        bar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
        if (!bar) break;
        await link.click();
        await expect(page).toHaveURL(/\/events\//);
        await expect.poll(async () => { const { phases } = await entranceLog(page); return !phases.length || phases.at(-1) === 'closed'; }, { timeout: 20_000 }).toBe(true);
        await unlocked(page);
        log = await entranceLog(page);
      }
      test.skip(!bar && !process.env.CI, 'this browser draws an overlay scrollbar, which takes no room');
      expect(bar, 'the page scrollbar takes room in this browser').toBeGreaterThan(0);
      expect(log!.phases, 'the entrance played and docked').toEqual(['open', 'playing', 'docking', 'fading', 'closed']);
      const frames = log!.frames, drawn = frames.filter(frame => frame.mark);
      expect(drawn.filter(frame => frame.phase === 'playing').length, 'frames measured while playing').toBeGreaterThan(3);
      // While it plays it has the whole window, the scrollbar's strip included.
      for (const frame of frames.filter(frame => frame.phase === 'playing')) {
        expect(frame.canvas[0], `playing canvas ${frame.canvas}`).toBeLessThanOrEqual(0);
        expect(frame.canvas[0] + frame.canvas[2], `playing canvas ${frame.canvas}`).toBeGreaterThanOrEqual(viewport.width - .5);
      }
      const landing = frames.filter(frame => frame.phase !== 'playing');
      expect(landing.length, 'frames measured while docking').toBeGreaterThan(3);
      const art = landing.at(-1)!.art!;
      expect(art[2], 'the landing art stops at the scrollbar').toBeCloseTo(viewport.width - bar, 0);
      // From the first docking frame the entrance's frame is the landing art's frame: no travel.
      for (const frame of landing) for (const side of [0, 1, 2, 3]) expect(Math.abs(frame.stage[side] - frame.art![side]), `${frame.phase} frame ${frame.stage} on art ${frame.art}`).toBeLessThanOrEqual(1);
      // And the artwork inside it never moved: the marker's edges are where they were while it played.
      const [left, right] = drawn[0].mark!;
      for (const frame of drawn) for (const [side, at] of [[0, left], [1, right]]) expect(Math.abs(frame.mark![side] - at), `${frame.phase} marker ${frame.mark} began at ${[left, right]}`).toBeLessThanOrEqual(1);
      // It is drawn at the landing art's size, which is the page's frame and not the window's.
      const fit = Math.max(art[2] / scene.width, art[3] / scene.height);
      expect(Math.abs(right - left - 560 * fit), `marker ${right - left} wide, ${560 * fit} at the page's size`).toBeLessThanOrEqual(2);
    } finally { await browser.close(); }
  });
}
// The provider ties a route to the press that asked for it. It allowed half a second between
// the two, which a busy page overruns: the reader then got the event with no entrance.
test('a route that starts late after its press still opens the entrance', async ({ page }) => {
  await media(page);
  const link = await open(page);
  // A busy page: the thread is held between the press and the route starting. This listener
  // runs after the provider has seen the press and before the link acts on it.
  await link.evaluate(anchor => anchor.addEventListener('click', () => { const until = performance.now() + 700; while (performance.now() < until); }, { once: true }));
  await link.click();
  // That the entrance opens is the whole promise here. Whether its pack then loads inside the
  // 1.8 s it is allowed is another test's, so this one does not wait for it to play.
  await expect(dialog(page)).toBeVisible();
  const { clicks, routeStarts } = await entranceLog(page);
  expect(routeStarts[0] - clicks[0], 'the route started late').toBeGreaterThan(600);
});
for (const key of ['Escape', 'Enter', 'Space']) test(`${key} releases the modal, focus and scroll lock`, async ({ page }) => {
  await media(page); await record(page);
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
// Next reports a render that a newer one replaced as a cancelled error naming its page, and a
// slow page's two renders can both be for the event being entered: that must not end the
// entrance (it did on CI). A navigation that fails outright still does.
test('a cancelled render of the event keeps its entrance, a failed navigation ends it', async ({ page }) => {
  await media(page); const link = await open(page); await link.click();
  await expect(dialog(page)).toBeVisible();
  const routeError = (cancelled: boolean) => page.evaluate(([cancelled, path]) => {
    const events = (window as unknown as { next: { router: { events: { emit: (name: string, ...args: unknown[]) => void } } } }).next.router.events;
    events.emit('routeChangeError', Object.assign(new Error(cancelled ? 'Cancel rendering route' : 'Failed to load'), { cancelled }), path, { shallow: false });
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, [cancelled, eventPath] as const);
  await routeError(true);
  expect((await entranceLog(page)).phases, 'a cancelled render closed the entrance').not.toContain('closed');
  await expect(dialog(page)).toBeVisible();
  await routeError(false);
  await unlocked(page);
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
      const lobby = { starts: [] as { phase: string; at: number }[], audio: null as HTMLAudioElement | null };
      Object.assign(window, { __crossingLobby: lobby });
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
    const requests = await media(page); await record(page);
    await page.route('**/act20mini/*/scene.json', route => route.fulfill({ json: { ...scene, duration: 6, sound: null } }));
    await page.goto(schedulePath, { waitUntil: 'domcontentloaded' });
    const link = await eventLink(page, crossingPath);
    if (isMobile) await link.tap();
    else await link.click();
    const intro = page.getByRole('dialog', { name: 'Opening Crossing', exact: true });
    const playback = page.locator('[data-page-audio]');
    const lobby = () => page.evaluate(() => {
      const { starts, audio } = (window as unknown as {
        __crossingLobby: { starts: { phase: string; at: number }[]; audio: HTMLAudioElement | null };
      }).__crossingLobby;
      const opened = (window as unknown as { __entrance: EntranceLog }).__entrance.opened[0];
      return {
        phases: starts.map(start => start.phase),
        // Counted from the moment the entrance opened, which is before its animation clock
        // starts. A slow machine can only lengthen this, so the bound needs no allowance.
        // Counted from the first sighting of the playing phase it came up short: that
        // sighting trails the clock by however long the page took to show the phase.
        cueDelay: starts[0] && opened !== undefined ? starts[0].at - opened : null,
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
      expect(began.cueDelay, 'the music waits for its 1.4 s cue').toBeGreaterThanOrEqual(1400);
    } else await expect(playback).toHaveCount(0);
    await expect(intro).toBeHidden({ timeout: 20_000 });
    expect((await entranceLog(page)).phases).toEqual(DOCKED);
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
  await record(page);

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
  await expect(intro).toBeHidden();
  expect((await entranceLog(page)).phases).toEqual(DOCKED);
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

test('Vremya manual replay changes the lobby and artwork in place and restores focus', async ({ page, isMobile }) => {
  test.setTimeout(60_000);
  await stubYouTube(page, 'allow', { dataSaver: false });
  const siren = await stubMonsterSiren(page);
  await page.addInitScript(() => localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: { eventMusic: true } })));
  await media(page);
  await page.route('**/event-preview/entrances/act55side-kv2/scene.json', route => route.fulfill({ json: { ...scene, sound: null } }));
  await page.route('**/music-catalogue.json', route => route.fulfill({ json: { songs: [
    { cid: '232216', title: 'Fire' }, { cid: '125025', title: 'Snow' },
  ] } }));
  await page.goto('/events/' + encodeURIComponent("[Side Story – Celebration] Vremya, v Put'!"));
  const initialUrl = page.url();
  const trigger = page.locator('.event-detail-nav').getByRole('button', { name: 'Watch intro' });
  await trigger.click();
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toHaveAttribute('aria-current', 'true');
  const setting = page.locator('.event-intro-list input[type=checkbox]');
  await expect(setting).toBeChecked();
  const choice = page.getByRole('button', { name: 'Snow', exact: true });
  if (isMobile) await choice.tap(); else await choice.press('Enter');
  await expect(page.locator('dialog.event-entrance[open]')).toHaveAttribute('data-phase', 'playing');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('[data-event-entrance-art="act55side"] img')).toHaveAttribute('src', /act55side-kv2\/menu\.webp$/);
  await expect.poll(() => siren.files.at(-1)).toContain('/125025');
  await expect(page).toHaveURL(initialUrl);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
