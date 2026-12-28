import { expect, test, type Page } from '@playwright/test';
import { signatures, bossSignatures } from '../../lib/is-planner/visionSignatures';
import { existsSync, readFileSync } from 'node:fs';

const source = 'data/is-planner/guide-7.json';
test.skip(!existsSync(source) || !JSON.parse(readFileSync(source, 'utf8')).floor2, 'Requires the optional Floor 2 layouts');
const path = '/game-modes/is?season=7&floor=2&view=route';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

// All pixels come from an offscreen test canvas. Never invoke a real picker.
async function mockWindow(page: Page, inventory: Record<string, string> = {}) {
  await page.addInitScript(({ scout, boss, combat, inventory }) => {
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: async (options: DisplayMediaStreamOptions) => {
      if (options.audio !== false || typeof options.video !== 'object' || options.video.displaySurface !== 'window') throw new Error();
      const icons: Record<string, HTMLImageElement> = {};
      for (const [key, src] of Object.entries(inventory)) {
        const image = new Image();
        image.src = src;
        await image.decode();
        icons[key] = image;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 540;
      const ctx = canvas.getContext('2d')!;
      function icon(image: HTMLImageElement, x: number, y: number, size: number) {
        const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
        const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
        ctx.drawImage(image, x + (size - w) / 2, y + (size - h) / 2, w, h);
      }
      const stream = canvas.captureStream(8);
      const track = stream.getVideoTracks()[0];
      const body = document.body;
      body.dataset.pickers = String(Number(body.dataset.pickers ?? 0) + 1);
      const surface = body.dataset.surface ?? 'window';
      track.getSettings = () => ({ displaySurface: surface });
      const timer = window.setInterval(() => {
        body.dataset.sharing = track.enabled ? 'active' : 'paused';
        ctx.clearRect(0, 0, 1080, 540);
        if (body.dataset.tile === 'hidden') return;
        if (body.dataset.inventory) {
          ctx.fillStyle = '#22252a';
          ctx.fillRect(0, 0, 1080, 540);
          const parts = body.dataset.inventory === 'movement';
          icon(parts ? icons.engine : icons.beacon, 240, 220, 64);
          icon(parts ? icons.spring : icons.canned, 360, 220, 64);
          if (parts) {
            ctx.fillStyle = '#000';
            ctx.fillRect(290, 266, 16, 24);
            ctx.font = 'bold 20px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fff';
            ctx.fillText('2', 298, 278);
          }
          return;
        }
        if (body.dataset.strip) {
          ctx.fillStyle = '#22252a';
          ctx.fillRect(145, 470, 385, 70);
          icon(icons.beacon, 220, 486, 48);
          ctx.fillStyle = 'rgb(96,122,211)';
          ctx.fillRect(990, 66, 64, 64);
          icon(icons.engine, 995, 71, 53);
          if (body.dataset.stars) {
            for (const [i, [dx, dy]] of [[19, -30], [26, -25], [31, -17]].entries()) {
              ctx.fillStyle = '#a03535';
              ctx.fillRect(1018 + dx, 94 + dy, 8, 8);
              ctx.fillStyle = i < Number(body.dataset.stars) ? '#fff' : '#111';
              ctx.fillRect(1020 + dx, 96 + dy, 4, 4);
            }
          }
        }
        if (body.dataset.tile === 'third' || body.dataset.tile === 'no-hud' || body.dataset.tile === 'numeral') {
          if (body.dataset.tile !== 'no-hud') {
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#ffc300';
            ctx.beginPath();
            ctx.moveTo(511.5, 33);
            ctx.quadraticCurveTo(508.5, 38, 511.5, 43);
            for (const x of [515.7, 520.5, 525.3]) {
              ctx.moveTo(x, 33);
              ctx.lineTo(x, 43);
            }
            ctx.moveTo(529.5, 33);
            ctx.quadraticCurveTo(532.5, 38, 529.5, 43);
            ctx.stroke();
            if (body.dataset.tile === 'numeral') return;
          }
          for (let i = 0; i < 81; i++) {
            ctx.fillStyle = '#' + boss.slice(3 * i, 3 * i + 3);
            ctx.fillRect(718 + i % 9 * 5, 232 + Math.floor(i / 9) * 5, 5, 5);
          }
          ctx.fillStyle = '#fff';
          ctx.fillRect(216, 251, 8, 12);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#fff';
          ctx.beginPath();
          for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            ctx.moveTo(240 + 20 * dx, 254 + 20 * dy);
            ctx.lineTo(240 + 36 * dx, 254 + 36 * dy);
          }
          ctx.stroke();
          return;
        }
        const x = body.dataset.tile === 'B1' ? 440 : 340;
        const view = body.dataset.view;
        const place = () => {
          ctx.save();
          if (view === 'zoom' || view === 'pan') {
            const pitch = 1.32;
            ctx.translate(view === 'zoom' ? 276 - 340 * pitch : 480 - 440 * pitch,
              (view === 'zoom' ? 448 : 300) - 400 * pitch);
            ctx.scale(pitch, pitch);
          }
        };
        if (body.dataset.roads && !view) {
          ctx.fillStyle = '#12251a';
          ctx.fillRect(0, 0, 1080, 540);
          for (let i = 0; i < 81; i++) {
            ctx.fillStyle = '#' + combat.slice(3 * i, 3 * i + 3);
            for (const y of [278, 378]) ctx.fillRect(418 + i % 9 * 5, y + Math.floor(i / 9) * 5, 5, 5);
          }
          // A clearly lit A1–B1 agrees with the template. In the variant,
          // B1–B2 is visible and a textured gap replaces A1–A2.
          ctx.fillStyle = '#b0b1b2';
          ctx.fillRect(370, 398, 40, 4);
          if (body.dataset.roads === 'variant') {
            ctx.fillRect(438, 330, 4, 40);
            const gap = ctx.createLinearGradient(322, 330, 358, 330);
            gap.addColorStop(0, '#102d1a');
            gap.addColorStop(1, '#193623');
            ctx.fillStyle = gap;
            ctx.fillRect(322, 330, 36, 40);
          }
        }
        // The HUD stays still as the board moves underneath it.
        place();
        for (let i = 0; i < 81 && view !== 'pan'; i++) {
          ctx.fillStyle = '#' + scout.slice(3 * i, 3 * i + 3);
          ctx.fillRect(318 + i % 9 * 5, 278 + Math.floor(i / 9) * 5, 5, 5);
        }
        ctx.restore();
        ctx.fillStyle = '#fff';
        const glyph = body.dataset.tile === 'B1'
          ? ['....##.', '...###.', '...###.', '..#.##.', '.#..##.', '.#..##.', '#...##.', '#######', '....##.', '....##.', '...####']
          : ['.######', '.#.....', '.#.....', '.#.....', '.#####.', '.....##', '......#', '......#', '......#', '##...##', '.#####.'];
        glyph.forEach((row, v) => row.split('').forEach((on, u) => {
          if (on === '#') ctx.fillRect(949 + u * 2, 87 + v * 2, 2, 2);
        }));
        place();
        ctx.fillRect(x - 24, 397, 8, 12);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
          ctx.moveTo(x + 20 * dx, 400 + 20 * dy);
          ctx.lineTo(x + 36 * dx, 400 + 36 * dy);
        }
        ctx.stroke();
        ctx.fillStyle = '#80a030';
        if (!view) ctx.fillRect(531, 91, 18, 18);
        ctx.restore();
      }, 140);
      const stop = track.stop.bind(track);
      track.stop = () => {
        clearInterval(timer);
        stop();
        body.dataset.sharing = 'stopped';
      };
      window.addEventListener('end-test-window', () => track.dispatchEvent(new Event('ended')), { once: true });
      return stream;
    } });
  }, { inventory, scout: signatures.EXPEDITION, combat: signatures.BATTLE_NORMAL, boss: bossSignatures.BATTLE_MID_BOSS_SHDBJG });
}

test('tracking waits for confirmation, updates positions, pauses edits, and stops on leaving Floor 2', async ({ page, isMobile }) => {
  await mockWindow(page);
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path);
  const body = page.locator('body');
  const energy = page.getByRole('spinbutton', { name: 'Energy', exact: true });
  await button(page, 'Track window').click();
  await expect(button(page, 'Start tracking')).toBeVisible();
  await expect(energy).toHaveCount(0);
  await button(page, 'Start tracking').click();
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(button(page, /A1 · Start · You/)).toBeVisible();
  await expect(button(page, 'Confirm move')).toHaveCount(0);
  await expect(energy).toHaveValue('5');
  await expect(button(page, /A2 · Scout/)).toBeVisible();
  await button(page, /A2 · Scout/).click();
  await button(page, 'Edit tile').click();
  await button(page, 'Safe House').click();
  await button(page, /B1 · Unknown/).click();
  await button(page, 'Viewpoint').click();
  await button(page, 'Route via here').click();
  await expect(button(page, /Via Viewpoint/)).toBeVisible();
  await energy.fill('7');
  await expect(body).toHaveAttribute('data-sharing', 'paused');
  await expect(energy).toHaveValue('7');
  await body.evaluate(el => { el.dataset.tile = 'B1'; });
  await button(page, 'Resume').click();
  await expect(button(page, /B1 · Viewpoint · You/)).toBeVisible();
  await expect(energy).toHaveValue('4');
  await expect(button(page, /A2 · Safe House/)).toBeVisible();
  await expect(button(page, /Via Viewpoint/)).toHaveCount(0);
  await body.evaluate(el => { el.dataset.tile = 'hidden'; });
  await expect(page.getByText('Waiting for map')).toBeVisible();
  await expect(button(page, /B1 · Viewpoint · You/)).toBeVisible();
  await button(page, 'Pause').click();
  await expect(body).toHaveAttribute('data-sharing', 'paused');
  await button(page, 'Resume').click();
  await button(page, 'Stage list').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await button(page, 'Floor map').click();
  await expect(button(page, 'Track window')).toBeVisible();
  await expect(energy).toHaveValue('4');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('tracking rejects a monitor, releases a canceled review and handles browser Stop sharing', async ({ page }) => {
  await mockWindow(page);
  await page.goto(path);
  const body = page.locator('body');
  await body.evaluate(el => { el.dataset.surface = 'monitor'; });
  await button(page, 'Track window').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(page.getByText(/Choose a game window/)).toBeVisible();
  await body.evaluate(el => { el.dataset.surface = 'window'; });
  await button(page, 'Track window').click();
  await expect(button(page, 'Start tracking')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await page.evaluate(() => window.dispatchEvent(new Event('end-test-window')));
  await expect(page.getByText('Window sharing ended.')).toBeVisible();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await button(page, 'Stop').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
});

test('starting over releases either live or paused captures and a run reset ends sharing', async ({ page }) => {
  await mockWindow(page);
  await page.goto(path);
  const body = page.locator('body');
  const setup = button(page, 'Start at A1');
  for (const paused of [false, true]) {
    await button(page, 'Track window').click();
    await button(page, 'Start tracking').click();
    await expect(body).toHaveAttribute('data-sharing', 'active');
    if (paused) await button(page, 'Pause').click();
    await button(page, 'New map').click();
    await button(page, 'Start over').click();
    await expect(body).toHaveAttribute('data-sharing', 'stopped');
    await expect(setup).toBeVisible();
  }
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await button(page, 'Reset run').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(page).not.toHaveURL(/view=route/);
});

test('a confirmed map follows zoomed movement without an exit, holds on loss and recovers without restarting', async ({ page, isMobile }) => {
  await mockWindow(page);
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path);
  const body = page.locator('body');
  const energy = page.getByRole('spinbutton', { name: 'Energy', exact: true });
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await expect(energy).toHaveValue('5');
  await expect(button(page, /A2 · Scout/)).toBeVisible();
  await body.evaluate(el => { el.dataset.view = 'zoom'; el.dataset.tile = 'B1'; });
  await expect(button(page, /B1 · Unknown · You/)).toBeVisible();
  await expect(energy).toHaveValue('4');
  await body.evaluate(el => { el.dataset.tile = 'hidden'; });
  await expect(page.getByText(/Showing the last confirmed map/)).toBeVisible();
  await expect(button(page, /B1 · Unknown · You/)).toBeVisible();
  await body.evaluate(el => { el.dataset.tile = 'A1'; });
  await expect(button(page, /A1 · Start · You/)).toBeVisible();
  await expect(energy).toHaveValue('5');
  await body.evaluate(el => { el.dataset.tile = 'B1'; el.dataset.view = 'pan'; });
  await expect(page.getByText(/Showing the last confirmed map/)).toBeVisible();
  await expect(energy).toHaveValue('5');
  await button(page, 'Set position').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Current tile B1' }).click();
  await button(page, 'Confirm position').click();
  await expect(button(page, /B1 · Unknown · You/)).toBeVisible();
  await expect(energy).toHaveValue('4');
  await expect(button(page, /A2 · Scout/)).toBeVisible();
  await button(page, 'New map').click();
  await button(page, 'Start over').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(button(page, 'Start at A1')).toBeVisible();
});

test('an off-center starting view can be identified once for either a snapshot or live tracking', async ({ page }) => {
  await mockWindow(page);
  await page.goto(path);
  await page.locator('body').evaluate(el => { el.dataset.tile = 'B1'; el.dataset.view = 'pan'; });
  for (const live of [false, true]) {
    await button(page, live ? 'Track window' : 'Read map').click();
    if (!live) await button(page, 'Capture window').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Set position' }).click();
    await dialog.getByRole('button', { name: 'Start at A1' }).click();
    await dialog.getByRole('button', { name: 'Current tile B1' }).click();
    await button(page, live ? 'Start tracking' : /Use layout 1 · Start A1/).click();
    await expect(button(page, /B1 · Unknown · You/)).toBeVisible();
    await expect(page.getByRole('spinbutton', { name: 'Energy', exact: true })).toHaveValue('4');
    if (live) await button(page, 'Stop').click();
    await expect(button(page, 'Undo move')).toBeDisabled();
    await button(page, 'New map').click();
    await button(page, 'Start over').click();
  }
});

test('a live map follows only confirmed next-floor geometry and keeps both drafts', async ({ page, isMobile }) => {
  test.skip(!JSON.parse(readFileSync(source, 'utf8')).floorLayouts, 'Requires multiple floors');
  await mockWindow(page);
  await page.goto(path);
  const body = page.locator('body');
  const energy = page.getByRole('spinbutton', { name: 'Energy', exact: true });
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await expect(energy).toHaveValue('5');
  await body.evaluate(el => { el.dataset.tile = 'numeral'; });
  await expect(page.getByText(/Floor 3 in view/)).toBeVisible();
  await expect(energy).toHaveValue('5');
  await expect(page).toHaveURL(/floor=2&view=route/);
  await body.evaluate((el, tile) => { el.dataset.tile = tile; }, isMobile ? 'no-hud' : 'third');
  await expect(button(page, /A3 · Start · You/)).toBeVisible({ timeout: 9000 });
  await expect(button(page, /F3 · Boss/)).toBeVisible();
  await expect(page).toHaveURL(/floor=3&view=route/);
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await expect(energy).toHaveValue('0');
  await expect(button(page, 'Pause')).toBeVisible();
  await body.evaluate(el => { el.dataset.tile = 'hidden'; });
  await expect(page.getByText('Waiting for map')).toBeVisible();
  if (!isMobile) {
    await button(page, 'Floor 2').click();
    await expect(body).toHaveAttribute('data-sharing', 'paused');
    await expect(energy).toHaveValue('5');
    await body.evaluate(el => { el.dataset.tile = 'third'; });
    await button(page, 'Resume').click();
    await expect(page.getByText(/already has a saved map/)).toBeVisible();
    await expect(energy).toHaveValue('5');
  }
  await button(page, 'Stop').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await page.goto(path);
  await expect(energy).toHaveValue('5');
  await expect(button(page, /A2 · Scout/)).toBeVisible();
});

test('one-shot capture names another floor and waits for the reader before opening it', async ({ page }) => {
  test.skip(!JSON.parse(readFileSync(source, 'utf8')).floorLayouts, 'Requires multiple floors');
  await mockWindow(page);
  await page.goto(path);
  const body = page.locator('body');
  await body.evaluate(el => { el.dataset.tile = 'third'; });
  await button(page, 'Read map').click();
  await button(page, 'Capture window').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(page.getByRole('dialog')).toContainText('Floor 3');
  await expect(page).toHaveURL(/floor=2&view=route/);
  await button(page, /Use layout 1 · Start A3 · Boss F3/).click();
  await expect(page).toHaveURL(/floor=3&view=route/);
  await expect(button(page, /A3 · Start · You/)).toBeVisible();
});

test('live connection checks adapt the route, preserve manual overrides and survive reload', async ({ page, isMobile }) => {
  test.setTimeout(60000);
  await mockWindow(page);
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  }
  await page.goto(path);
  const body = page.locator('body');
  const summary = page.locator('summary').filter({ hasText: 'Connections' });
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await button(page, /A2 · Scout/).click();
  await button(page, 'Route via here').click();
  await expect(button(page, /Via Scout/)).toContainText('5 Energy');
  await body.evaluate(el => { el.dataset.roads = 'variant'; });
  await expect(summary).toContainText('2 updated');
  await summary.click();
  await expect(button(page, 'Undo B1–B2')).toBeVisible();
  await expect(button(page, 'Undo A1–A2')).toBeVisible();
  await expect(page.getByText(/Matches the template · .*A1–B1/)).toBeVisible();
  await expect(button(page, /Via Scout/)).toContainText('7 Energy');
  await expect(page.getByRole('spinbutton', { name: 'Energy', exact: true })).toHaveValue('5');
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await body.evaluate(el => { el.dataset.tile = 'hidden'; });
  await expect(page.getByText('Waiting for map')).toBeVisible();
  await expect(summary).not.toContainText('checked');
  await expect(button(page, 'Undo A1–A2')).toBeVisible();
  await button(page, 'Undo B1–B2').click();
  await expect(button(page, /Via Scout/)).toContainText('11 Energy');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await button(page, 'Stop').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await page.reload();
  await summary.click();
  await expect(summary).toContainText('1 manual');
  await button(page, 'Undo A1–A2').click();
  await expect(button(page, 'Undo A1–A2')).toHaveCount(0);
  await expect(summary).toContainText('2 manual');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await body.evaluate(el => { el.dataset.roads = 'variant'; });
  await expect(summary).not.toContainText('camera differs');
  await expect(button(page, 'Undo A1–A2')).toHaveCount(0);
  await button(page, /B1 · Combat/).click();
  await button(page, 'Edit tile').click();
  const pair = button(page, 'B2');
  await expect(pair).toHaveAttribute('aria-pressed', 'false');
  await pair.click();
  await expect(pair).toHaveAttribute('aria-pressed', 'true');
  await pair.click();
  await expect(pair).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Done').click();
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await expect(summary).toContainText('2 manual');
  await expect(summary).not.toContainText('camera differs');
  await expect(button(page, 'Undo B1–B2')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await button(page, 'Stop').click();
});

// Run these journeys with native icons from the local content worktree.
// The assets stay outside the app test sources.
function nativeIcons() {
  const root = process.env.IS7_ITEM_ICONS ?? 'public/is7-demo';
  const names = { engine: 'scrap_m_03', spring: 'scrap_m_04', beacon: 'relic_final_3', canned: 'relic_legacy_22' };
  const icons: Record<string, string> = {};
  for (const [name, icon] of Object.entries(names)) {
    const file = root + '/rogue_6_' + icon + '.webp';
    test.skip(!existsSync(file), 'Supply IS7_ITEM_ICONS to test the native inventory artwork.');
    icons[name] = 'data:image/webp;base64,' + readFileSync(file).toString('base64');
  }
  return icons;
}

test('inventory review keeps the same window, reads charges, resolves shared icons and protects unchecked suggestions', async ({ page, isMobile }) => {
  test.setTimeout(65000);
  await mockWindow(page, nativeIcons());
  if (isMobile) {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  }
  await page.goto(path);
  const body = page.locator('body');
  const dialog = page.getByRole('dialog');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await button(page, 'Scan inventory').click();
  await body.evaluate(el => { el.dataset.inventory = 'movement'; });
  await button(page, 'Scan window').click();
  await expect(dialog.getByText('Standard Engine')).toBeVisible();
  await expect(dialog.getByText('Heavy Spring')).toBeVisible();
  await button(page, 'Review').click();
  const uses = (name: string) => dialog.getByRole('group', { name: name + ' · Uses left' });
  await expect(uses('Standard Engine').getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(uses('Heavy Spring').getByRole('button', { name: 'Unknown' })).toHaveAttribute('aria-pressed', 'true');
  await uses('Heavy Spring').getByRole('button', { name: '1' }).click();
  await button(page, 'Collectibles').click();
  await body.evaluate(el => { el.dataset.inventory = 'collectible'; });
  await button(page, 'Scan window').click();
  await expect(button(page, /Pulsating Beacon/)).toBeVisible();
  await expect(button(page, /Featured Canned Meat/)).toHaveCount(4);
  await button(page, 'Review').click();
  await expect(button(page, /Featured Canned Meat/).first()).toHaveAttribute('aria-pressed', 'false');
  await button(page, /Featured Canned Meat - β/).click();
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(dialog.getByText(/Pending · Movement 2 · Collectibles 2 add/)).toBeVisible();
  await body.evaluate(el => { delete el.dataset.inventory; });
  await button(page, 'Apply inventory').click();
  await expect(button(page, 'Movement items · 2')).toBeVisible();
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await expect(body).toHaveAttribute('data-pickers', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await button(page, 'Spend').click();
  await expect(page.getByText(/Compared with walking/)).toBeVisible();
  await button(page, 'Walk').click();
  await expect(page.getByText(/Walk without using/)).toBeVisible();
  await button(page, 'Scan inventory').click();
  await button(page, 'Collectibles').click();
  await expect(button(page, /Featured Canned Meat - β/)).toContainText('Owned');
  await button(page, /Pulsating Beacon/).click();
  await button(page, 'Apply inventory').click();
  await body.evaluate(el => { el.dataset.tile = 'B1'; });
  await expect(button(page, /B1 · Unknown · You/)).toBeVisible();
  await button(page, 'Stop').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await page.reload();
  await expect(button(page, 'Movement items · 2')).toBeVisible();
  await page.goto(path.replace('floor=2', 'floor=3'));
  await button(page, 'Start at A3').click();
  await button(page, /Layout 1 · Boss F3/).click();
  await expect(button(page, 'Movement items · 1')).toBeVisible();
  await expect(page.getByText(/carried from Floor 2/)).toBeVisible();
  await button(page, 'New map').click();
  await button(page, 'Start over').click();
  await page.reload();
  await button(page, 'Start at A3').click();
  await button(page, /Layout 1 · Boss F3/).click();
  await expect(button(page, 'Movement items')).toBeVisible();
});

test('map collectible suggestions wait for explicit acceptance and cancellation releases the scan', async ({ page }) => {
  await mockWindow(page, nativeIcons());
  await page.goto(path);
  const body = page.locator('body');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await body.evaluate(el => { el.dataset.strip = 'yes'; });
  await button(page, /Scan inventory · 2 found/).click();
  await expect(button(page, /Pulsating Beacon/)).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Apply inventory')).toBeDisabled();
  await button(page, 'Movement').click();
  await expect(page.getByText('Standard Engine')).toBeVisible();
  await button(page, 'Include').click();
  await expect(button(page, 'Apply inventory')).toBeEnabled();
  await button(page, 'Cancel').click();
  await expect(button(page, 'Scan inventory')).toBeVisible();
  await body.evaluate(el => { el.dataset.stars = '2'; });
  await button(page, /Scan inventory · 1 found/).click();
  await button(page, 'Include').click();
  const uses = page.getByRole('group', { name: 'Standard Engine · Uses left' });
  await expect(uses.getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Apply inventory').click();
  await body.evaluate(el => { el.dataset.stars = '1'; });
  await button(page, /Scan inventory · 1 found/).click();
  await expect(uses.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Previously · 2')).toBeVisible();
  await expect(button(page, 'Apply inventory')).toBeDisabled();
  await button(page, 'Cancel').click();
  await button(page, 'Scan inventory').click();
  await button(page, 'Scan window').click();
  await button(page, 'Stop sharing').click();
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(button(page, 'Track window')).toBeVisible();
});

test('a screenshot updates the pinned checklist only on acceptance, with manual removal and conflicts', async ({ page, isMobile }) => {
  const { beacon } = nativeIcons();
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  else await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path);
  const png = await page.evaluate(async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 540;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#22252a';
    ctx.fillRect(0, 0, 1080, 540);
    const height = 64 * image.naturalHeight / image.naturalWidth;
    ctx.drawImage(image, 240, 252 - height / 2, 64, height);
    return canvas.toDataURL().split(',')[1];
  }, beacon);
  const dialog = page.getByRole('dialog');
  const target = page.getByRole('combobox', { name: 'Target ending' });
  await target.click();
  await page.getByRole('option', { name: 'Reconcile' }).click();
  await button(page, 'Start at E4').click();
  await button(page, /Layout 10 · Exits C1/).click();
  await button(page, 'Scan inventory').click();
  await button(page, 'Collectibles').click();
  const upload = dialog.locator('input[type=file]');
  await upload.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
  await expect(dialog.getByRole('status')).toContainText('Choose a PNG');
  await upload.setInputFiles({ name: 'inventory.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(button(page, /Pulsating Beacon/)).toContainText('For Reconcile');
  await expect(button(page, 'Scan window')).toHaveCount(0);
  await button(page, 'Apply inventory').click();
  await expect(button(page, 'Checklist · 1/3')).toBeVisible();
  await page.reload();
  await target.click();
  await page.getByRole('option', { name: 'Reboot' }).click();
  await expect(button(page, /Conflicts with Reboot/)).toBeVisible();
  await button(page, 'Scan inventory').click();
  await button(page, 'Collectibles').click();
  await dialog.getByRole('button', { name: /Pulsating Beacon/ }).click();
  await button(page, 'Apply inventory').click();
  await expect(button(page, /Conflicts with Reboot/)).toHaveCount(0);
  await target.click();
  await page.getByRole('option', { name: 'Reconcile' }).click();
  await expect(button(page, 'Checklist · 0/3')).toBeVisible();
});

test('a rescan protects edited charges and pagehide discards the unfinished review', async ({ page }) => {
  await mockWindow(page, nativeIcons());
  await page.goto(path);
  const body = page.locator('body');
  const dialog = page.getByRole('dialog');
  await button(page, 'Track window').click();
  await button(page, 'Start tracking').click();
  await button(page, 'Movement items').click();
  await button(page, /\+ Standard Engine/).click();
  await button(page, 'Done').click();
  await button(page, 'Scan inventory').click();
  await body.evaluate(el => { el.dataset.inventory = 'movement'; });
  await button(page, 'Scan window').click();
  await expect(dialog.getByText('Previously · 1')).toBeVisible();
  await expect(dialog.getByText('Heavy Spring')).toBeVisible();
  await button(page, 'Review').click();
  await button(page, 'Skip').click();
  await expect(button(page, 'Apply inventory')).toBeDisabled();
  await button(page, 'Scan window').click();
  await expect(body).toHaveAttribute('data-sharing', 'active');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(body).toHaveAttribute('data-sharing', 'stopped');
  await expect(button(page, 'Track window')).toBeVisible();
  await button(page, 'Movement items · 1').click();
  await expect(dialog.getByRole('spinbutton', { name: /Standard Engine/ })).toHaveValue('1');
});
