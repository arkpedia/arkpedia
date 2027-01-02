import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { motionFiles, storyMotionFixture } from './storyMotionFixture';
import { mockStoryReferences } from './storyReferenceFixture';
import catalogue from '../../config/story-catalogue-supplement.json';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

const reader = (chapter:string, part:number, line:number) =>
  '/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line;

const privateMedia = process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1';

async function inScene(page:Page, player:Locator, video?:Locator) {
  const scene = page.getByRole('article', { name:'Scene', exact:true });
  await expect(scene.locator('[data-story-film-player]')).toBeVisible();
  await expect(page.locator(':is(dialog, [role=dialog]) [data-story-film-player]')).toHaveCount(0);
  await expect(player).toHaveAttribute('role', 'region');
  const skip = player.getByRole('button', { name:'Skip cutscene' });
  await expect(skip).toBeInViewport();
  const bounds = await scene.boundingBox();
  expect(await player.boundingBox()).toEqual(bounds);
  // The right side of the top edge belongs to WebKit's native volume control.
  const control = (await skip.boundingBox())!;
  expect(control.x + control.width).toBeLessThan(bounds!.x + bounds!.width / 2);
  if (video) {
    await expect(video).toHaveAccessibleName(/\S/);
    await expect(video).toHaveAccessibleDescription(/\S/);
    await expect(video).toHaveCSS('object-fit', 'contain');
    expect(await video.boundingBox()).toEqual(bounds);
    expect(await video.evaluate((v:HTMLVideoElement) => v.paused && v.muted && v.controls && v.playsInline)).toBe(true);
  }
}

test('ordinary reading has no illustration prompt, picker or private file requests', async ({ page }) => {
  test.skip(privateMedia, 'Default reader configuration');
  await storyMotionFixture(page);
  const requests:string[] = [];
  page.on('request', request => { if (request.url().includes('/__local-story/illustrations/')) requests.push(request.url()); });
  for (const [chapter,part,line] of [['act49side',22,35],['main_17',2,114],['act47side',17,124]] as const) {
    await page.emulateMedia({ reducedMotion:chapter === 'main_17' ? 'reduce' : 'no-preference' });
    await page.goto(reader(chapter,part,line));
    await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
    await expect(page.getByText('In-game sequence', {exact:true})).toHaveCount(0);
    await expect(page.locator('[data-story-trigger="art"], [aria-label="In-game sequence"], input[webkitdirectory], input[accept*=".png"]')).toHaveCount(0);
    await expect(page.getByText(/Choose your scene folder|Choose scene folder|Replay sequence/)).toHaveCount(0);
  }
  expect(requests).toEqual([]);
});

// A small, silent, solid-colour WebM made in the browser. No game video
// files are part of the test or the site.
async function localVideo(page:Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d')!;
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType:'video/webm' });
    const data = new Promise<Blob>(resolve => { recorder.ondataavailable = event => resolve(event.data); });
    recorder.start();
    for (let frame = 0; frame < 4; frame++) {
      context.fillRect(0, 0, 32, 32);
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    recorder.stop();
    const blob = await data;
    for (const track of stream.getTracks()) track.stop();
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return { name:'private.webm', mimeType:'video/webm', buffer:Buffer.from(bytes) };
}

test('a local film plays on request, cannot turn pages and stays with its own cue', async ({ page }) => {
  test.skip(!privateMedia, 'Private development file chooser');
  await page.route('**/__local-story/videos/**', route => route.abort());
  await page.goto(reader('act45side', 16, 0));
  const open = page.getByRole('button', { name:'In-game cutscene' });
  await open.click();
  const player = page.locator('[data-story-film-player="ss01"]');
  await expect(player).toContainText('SS01.mp4');
  await expect(player.locator('video')).toHaveCount(0);
  const input = player.locator('input');
  await input.setInputFiles({ name:'bad.txt', mimeType:'text/plain', buffer:Buffer.from('bad') });
  await expect(player.getByRole('alert')).toBeVisible();
  await input.setInputFiles(await localVideo(page));
  const video = player.locator('video');
  await expect(video).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => video.evaluate((v:HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await inScene(page, player, video);
  await video.evaluate((v:HTMLVideoElement) => v.play());
  await expect.poll(() => video.evaluate((v:HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  await video.evaluate((v:HTMLVideoElement) => v.pause());
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="1"]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await open.click();
  await expect(video).toHaveAttribute('src', /^blob:/);
  await player.getByRole('button', { name:'Remove video' }).click();
  await expect(video).toHaveCount(0);
});

test('the 14-22 opening film is selectable without adding a transcript or changing the next index', async ({ page }) => {
  const requests = await storyMotionFixture(page);
  await page.goto('/story?view=list&chapter=main_14');
  const film = page.locator('[data-story-film="02"]');
  const location = '/story/read?chapter=main_14&part=39';
  await expect(film).toHaveAttribute('href', location);
  await expect(film.locator('xpath=ancestor::article').locator('.story-chapter-name')).toHaveAttribute('href', location);
  expect(requests).toEqual([]);
  await film.click();
  await expect(page).toHaveURL(location);
  const player = page.locator('[data-story-film-player="02"]');
  await expect(player).toContainText('14-22');
  await inScene(page, player);
  await expect(page.locator('[data-line], [data-reader-transcript]')).toHaveCount(0);
  if (privateMedia) await expect(player.locator('video')).toHaveAttribute('src', '/__local-story/videos/02.mp4');
  else {
    await expect(player.locator('input[type=file]')).toHaveCount(0);
    if (motionFiles) await expect(player.locator('video')).toHaveAttribute('src', /^blob:/, { timeout:15000 });
    else await expect(player.locator('[data-story-film-caption="02"]')).toContainText('Amiya');
    expect(requests).toEqual(['videos/02.mp4.json']);
  }
  if (privateMedia || motionFiles) await inScene(page, player, player.locator('video'));
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  const next = page.getByRole('link', { name:/Continue to 14-22/ });
  await expect(next).toHaveAttribute('href', '/story/read?chapter=main_14&part=41#line-0');
  await expect(next).toBeFocused();
  await page.getByRole('button', { name:'Watch cutscene' }).click();
  await expect(player).toBeVisible();
  await player.getByRole('button', { name:'Skip cutscene' }).click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').main_14 ?? [], STORY_PROGRESS_KEY)).toEqual([]);
  await next.click();
  await expect(page).toHaveURL(/chapter=main_14&part=41#line-0$/);
  await expect(page.locator('[data-line="0"]').first()).toBeVisible();
  await expect(player).toHaveCount(0);
});

test('a forward turn presents the cutscene at its beat and a seek cancels it', async ({ page }) => {
  await storyMotionFixture(page);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('main_13', 11, 151));
  await expect(page.locator('[data-line="151"]')).toBeVisible();
  const player = page.locator('[data-story-film-player="main_13_01"]');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="152"]')).toBeVisible();
  await expect(player).toHaveCount(0);
  await expect(player).toBeVisible();
  await player.getByRole('button', { name:'Skip cutscene' }).click();
  await expect(page.locator('[data-line="152"]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(900);
  await expect(player).toHaveCount(0);
  await expect(page.locator('[data-line="151"]')).toBeVisible();
});

test('the 14-22 opening follows the 14-21 fade, with Skip continuing to the original After section', async ({ page }) => {
  await storyMotionFixture(page, true);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('main_14',38,389));
  await expect(page.locator('[data-line="389"]').first()).toBeVisible();
  const now = new Date();
  await page.clock.install({ time:now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.keyboard.press('ArrowRight');
  const player = page.locator('[data-story-film-player="02"]');
  await page.clock.fastForward(5900);
  await expect(player).toHaveCount(0);
  await page.clock.fastForward(200);
  await inScene(page, player);
  await player.getByRole('button', { name:'Skip cutscene' }).click();
  await page.clock.resume();
  await expect(page).toHaveURL(/chapter=main_14&part=41#line-0$/);
  await expect(page.locator('[data-line="0"]').first()).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').main_14 ?? [], STORY_PROGRESS_KEY)).toEqual([38]);
});

test('a manually opened final film does not reopen on the next turn', async ({ page }) => {
  await storyMotionFixture(page, true);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act49side',22,81));
  const button = page.getByRole('button', { name:'In-game cutscene' });
  await button.click();
  const player = page.locator('[data-story-film-player="ta02"]');
  await inScene(page, player);
  await player.getByRole('button', { name:'Skip cutscene' }).click();
  await expect(button).toBeFocused();
  const now = new Date();
  await page.clock.install({ time:now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ending]')).toBeVisible();
  await page.clock.fastForward(3200);
  await expect(player).toHaveCount(0, { timeout:800 });
  await page.clock.fastForward(4000);
  await page.clock.resume();
  await expect(page).toHaveURL(/chapter=act49side&part=24#line-0$/);
});

test('an unplayed final film interrupts the outro once and resumes its remaining four seconds', async ({ page }) => {
  await storyMotionFixture(page, true);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act49side',22,81));
  await expect(page.getByRole('button', { name:'In-game cutscene' })).toBeVisible();
  const now = new Date();
  await page.clock.install({ time:now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ending]')).toBeVisible();
  const player = page.locator('[data-story-film-player="ta02"]');
  await page.clock.fastForward(2900);
  await expect(player).toHaveCount(0);
  await page.clock.fastForward(200);
  await inScene(page, player);
  await page.clock.fastForward(8000);
  await expect(player).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  await page.clock.fastForward(3900);
  await expect(page.locator('[data-story-ending]')).toBeVisible();
  await page.clock.fastForward(200);
  await page.clock.resume();
  await expect(page).toHaveURL(/chapter=act49side&part=24#line-0$/);
});

test('opening metadata preserves the first frame and a seek restores the stationary camera endpoint', async ({ page }) => {
  await storyMotionFixture(page, true);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('act28side', 1, 0));
  const warp = page.locator('[data-story-warp="chiyu01"]');
  await expect(warp).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(warp).toHaveCount(0);
  await page.goto(reader('main_16', 1, 2));
  const art = page.locator('[data-story-key-art="act3mainss_01"] img');
  await expect(art).toHaveAttribute('src', /66_i27\.png$/);
  await expect(art).toHaveCSS('scale', '0.9');
  await expect(art).toHaveCSS('animation-name', 'none');
});

test('moving illustrations keep the underlying still covered through both camera paths and reduced-motion seeks', async ({ page }) => {
  test.skip(privateMedia, 'Release media paths only');
  await storyMotionFixture(page);
  for (const [part, line, duration, from, to] of [[1,2,30,1.2,.9], [13,236,20,1.05,1]]) {
    await page.emulateMedia({ reducedMotion:'no-preference' });
    const previous = part === 1 ? 0 : line - 1;
    await page.goto(reader('main_16', part, previous));
    await expect(page.locator('[data-line="' + previous + '"]').first()).toHaveCount(1);
    if (part === 1) await page.locator('[data-reader-choice="0"] [data-answer="0"]').press('Enter');
    else await page.keyboard.press('ArrowRight');
    const surface = page.locator('[data-story-key-art="act3mainss_01"] ' + (motionFiles ? 'canvas' : 'img'));
    await expect(surface).toHaveCount(1, { timeout:15000 });
    for (const viewport of [{ width:920, height:560 }, { width:390, height:844 }]) {
      await page.setViewportSize(viewport);
      const samples = await surface.evaluate((el, seconds) => {
        const panel = el.parentElement!.getBoundingClientRect();
        const moves = el.getAnimations().filter(m => m.effect?.getTiming().duration === seconds * 1000);
        return [0,.5,.9999].map(f => {
          for (const motion of moves) {
            motion.pause();
            motion.currentTime = (motion.effect!.getTiming().delay ?? 0) + f * seconds * 1000;
          }
          const box = el.getBoundingClientRect();
          return { scale:Number(getComputedStyle(el).scale), moves:moves.length,
            gap:Math.max(box.left-panel.left, panel.right-box.right, box.top-panel.top, panel.bottom-box.bottom) };
        });
      }, duration);
      expect(samples[0].moves).toBe(2);
      expect(samples[0].scale).toBeCloseTo(from);
      expect(samples[2].scale).toBeCloseTo(to);
      for (const sample of samples) expect(sample.gap).toBeLessThan(.5);
    }
    await page.emulateMedia({ reducedMotion:'reduce' });
    const seek = page.getByRole('slider', { name:'Jump to line' });
    await seek.fill(String(previous + 1));
    await seek.fill(String(line + 1));
    await expect(surface).toHaveCSS('animation-name','none');
    await expect(surface).toHaveCSS('scale',String(to));
    const panel = (await surface.locator('..').boundingBox())!;
    const box = (await surface.boundingBox())!;
    expect(box.x).toBeLessThanOrEqual(panel.x);
    expect(box.y).toBeLessThanOrEqual(panel.y);
    expect(box.x + box.width).toBeGreaterThanOrEqual(panel.x + panel.width);
    expect(box.y + box.height).toBeGreaterThanOrEqual(panel.y + panel.height);
  }
});

test('tutorial and home details only leave the scene on request', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('main_0', 0, 138));
  const tutorial = page.getByRole('button', { name:'In-game battle tutorial' });
  await tutorial.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Texas');
  await expect(dialog).toContainText('Exusiai');
  await expect(dialog).toContainText('Prologue, Part 2');
  await expect(dialog.getByRole('link')).toHaveAttribute('target', '_blank');
  await page.keyboard.press('Escape');
  await expect(tutorial).toBeVisible();
  await tutorial.click();
  await dialog.getByRole('button', { name:'Continue after the battle' }).click();
  await expect(page).toHaveURL(/chapter=main_0&part=1#line-0/);
  await page.goto(reader('main_0', 1, 74));
  await page.getByRole('button', { name:'Return to the in-game home screen' }).click();
  await expect(page).toHaveURL(/part=1#line-74/);
  await expect(dialog).toContainText('PRTS');
  await expect(dialog.getByRole('button', { name:'Continue to 0-1 · Collapse' })).toBeVisible();
  await dialog.getByRole('link', { name:'Back to Stories' }).click();
  await expect(page).toHaveURL(/story\?view=list&chapter=main_0/);
});

test('the prologue waits for the authored battle and home beats and continues on the existing indices', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  const now = new Date();
  await page.clock.install({ time:now });
  await page.goto(reader('main_0', 0, 138));
  await expect(page.locator('[data-story-trigger="battleTutorial"]')).toBeVisible();
  await page.clock.pauseAt(new Date(now.getTime() + 60_000));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ending]')).toHaveCount(1);
  const veil = page.locator('[data-story-ending] [data-story-veil]');
  await expect(veil).toHaveCSS('animation-delay','0.6s');
  await expect(veil).toHaveCSS('animation-duration','0.4s');
  await page.clock.fastForward(950);
  await expect(page).toHaveURL(/part=0#line-138$/);
  await page.clock.fastForward(100);
  await expect(page).toHaveURL(/part=1#line-0$/);
  await page.goto(reader('main_0', 1, 74));
  await page.getByRole('button', { name:'Return to the in-game home screen' }).click();
  await page.getByRole('button', { name:'Continue to 0-1 · Collapse' }).click();
  await expect(page.locator('[data-story-ending]')).toHaveCount(1);
  const image = page.locator('[data-story-ending] [data-story-backdrop="images/avg_ep00.png"]');
  await expect(image).toHaveAttribute('data-story-backdrop-until','1');
  const close = page.locator('[data-story-ending] [data-story-fade]');
  await expect(close).toHaveCSS('animation-delay','0.6s');
  await expect(close).toHaveCSS('animation-duration','0.4s');
  await expect(veil).toHaveCSS('animation-delay','1s');
  await expect(veil).toHaveCSS('animation-duration','1s');
  await page.clock.fastForward(1950);
  await expect(page).toHaveURL(/part=1#line-74$/);
  await page.clock.fastForward(100);
  await expect(page).toHaveURL(/part=2#line-0$/);
});

async function localSequence(page:Page, art:string) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'blue';
    context.fillRect(0,0,4,4);
    return canvas.toDataURL().split(',')[1];
  });
  const doc = { name:art, version:1, reference:[1280,720], textures:[art + '[ui]/0.png'],
    entries:[0], autoplay:[], clips:[{ length:1, tracks:[{ node:0, prop:'alpha', keys:[[0,0,1,1],[1,1,1,1]] }] }],
    nodes:[{ parent:null, pivot:[.5,.5], anchorMin:[0,0], anchorMax:[1,1], anchoredPosition:[0,0],
      rot:[0,0,0,1], scale:[1,1,1], sizeDelta:[0,0], active:true,
      graphic:{ enabled:true, color:[1,1,1,1], sprite:{tex:0,uv:[0,0,1,1]} } }] };
  return [
    { name:art + '[ui].json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(doc)) },
    { name:'0.png', mimeType:'image/png', buffer:Buffer.from(png,'base64') },
  ];
}

test('two blocked entry intervals play in order, and a seek restores the supplied endpoint', async ({ page }) => {
  test.skip(!privateMedia, 'Private development file chooser');
  await page.route('**/__local-story/illustrations/**', route => route.abort());
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act49side', 22, 35));
  const open = page.getByRole('button', { name:'In-game sequence' });
  const canvas = page.locator('[data-story-key-art="act49side_02"] canvas');
  await open.click();
  const picker = page.getByRole('dialog').locator('input[type=file]').first();
  const files = await localSequence(page, 'act49side_02');
  await picker.setInputFiles(files[0]);
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await picker.setInputFiles(files);
  await expect(canvas).toHaveAttribute('data-entry','1');
  expect(await canvas.evaluate((el:HTMLCanvasElement) =>
    Array.from(el.getContext('2d')!.getImageData(640,360,1,1).data))).toEqual([0,0,255,255]);
  await page.getByRole('slider', { name:'Jump to line' }).fill('35');
  await expect(canvas).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).blur();
  await page.keyboard.press('ArrowRight');
  await expect(canvas).toHaveCount(2);
  const first = page.locator('[data-story-panel-passing] canvas');
  const second = page.locator('[data-story-panel-turn] canvas');
  await expect(first).toHaveAttribute('data-entry','0.3');
  await expect.poll(async () => Number(await second.getAttribute('data-entry'))).toBeGreaterThan(.3);
  await page.keyboard.press('ArrowLeft');
  await expect(canvas).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('36');
  await expect(canvas).toHaveAttribute('data-entry','1');
  await open.click();
  await page.getByRole('button', { name:'Remove sequence' }).click();
  await expect(page.locator('[data-story-fracture] canvas')).toHaveAttribute('data-entry','1');
  await expect(page.locator('[data-story-key-art="act49side_02"]:not([data-story-fracture]) canvas')).toHaveCount(0);
});

test('TA-11 draws both fallback impacts, holds on seek and clears for the next CG', async ({ page }) => {
  test.skip(privateMedia, 'Ordinary reader without the private scene');
  await storyMotionFixture(page, true);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act49side', 22, 34));
  await expect(page.locator('[data-line="34"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const painting = page.locator('[data-story-fracture] canvas');
  await expect(painting).toHaveCount(2);
  const first = page.locator('[data-story-fracture][data-story-panel-passing] canvas');
  const second = page.locator('[data-story-fracture][data-story-panel-turn] canvas');
  await expect(first).toHaveAttribute('data-entry', '0.3');
  await expect.poll(async () => Number(await second.getAttribute('data-entry'))).toBeGreaterThan(.3);
  await page.keyboard.press('ArrowLeft');
  await expect(painting).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('act49side', 22, 35));
  await expect(painting).toHaveAttribute('data-entry','1');
  await expect(painting).toHaveCSS('animation-name','none');
  expect(await painting.evaluate((el:HTMLCanvasElement) =>
    el.getContext('2d')!.getImageData(820,333,1,1).data[0])).toBeGreaterThan(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('69');
  await expect(painting).toHaveCount(0);
  await expect(page.locator('[data-story-key-art="act49side_01"] img')).toHaveAttribute('src', /70_i16_1\.png$/);
});

test('TA-11 keeps its still and navigation after a rejected illustration fetch', async ({ page, baseURL, isMobile }) => {
  test.skip(privateMedia, 'Release media paths only');
  await mockStoryReferences(page, baseURL!, isMobile);
  await page.route(/\/story-reader\/act49side(?:\/22)?\.json$/, route => {
    const local = process.env.STORY_READER_FIXTURE_DIR;
    const headers = { 'Access-Control-Allow-Origin':'*' };
    const episode = route.request().url().endsWith('/22.json');
    if (local) return route.fulfill({ headers, contentType:'application/json',
      path:join(local, episode ? 'act49side/22.json' : 'act49side.json') });
    // Keep the same cue and line addresses in CI without a local script package.
    if (!episode) return route.fulfill({ headers, json:{
      title:'TA-11', url:'', revision:catalogue.source, artRevision:catalogue.artRevision, minutes:1, cast:[], pairs:[],
      sections:[{ index:22, code:'TA-11', title:'TA-11', tag:'', minutes:1, cast:[], pairs:[], path:'obt/sample' }],
    } });
    return route.fulfill({ headers, json:Array.from({ length:70 }, (_, i) => ({
      kind:'narration', text:'Line ' + i, cues:i === 68 ? [{ kind:'panel', group:'display', id:'2', plane:'cgover',
        animeKv:'act49side_01', entryFrom:0, entryTo:.3 }] : [],
    })) });
  });
  // Exercise the browser's rejected fetch, distinct from the HTTP 404 above.
  // Observe uncaught exceptions directly without suppressing browser diagnostics.
  await page.addInitScript(() => {
    const failures:string[] = [];
    Object.assign(window, { readerFailures:failures });
    window.addEventListener('error', event => failures.push(event.message));
    window.addEventListener('unhandledrejection', event => failures.push(String(event.reason)));
  });
  const rejected:string[] = [];
  page.on('requestfailed', request => rejected.push(decodeURIComponent(request.url())));
  await page.route('**/story-motion/illustrations/**', route => route.abort('failed'));
  await page.goto(reader('act49side', 22, 39));
  await expect(page.locator('[data-line="39"]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="40"]').first()).toBeVisible();
  await expect.poll(() => rejected.some(url => url.endsWith('/act49side_01/act49side_01[ui].json'))).toBe(true);
  await page.getByRole('slider', { name:'Jump to line' }).fill('69');
  const still = page.locator('[data-story-key-art="act49side_01"] img');
  await expect(still).toHaveAttribute('src', /70_i16_1\.png$/);
  await expect(still).toBeVisible();
  await expect(page).toHaveURL(/#line-68$/);
  expect(await page.evaluate(() => (window as typeof window & { readerFailures:string[] }).readerFailures)).toEqual([]);
});

test('a reduced-motion seek settles released TA-11 art without a local picker', async ({ page }) => {
  test.skip(privateMedia, 'Release media paths only');
  const requests = await storyMotionFixture(page);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('act49side',22,35));
  const panel = page.locator('[data-story-key-art="act49side_02"]');
  await expect(panel).not.toHaveAttribute('data-panel-camera');
  const main = 'illustrations/act49side_02/act49side_02[ui]';
  await expect.poll(() => requests).toContain(main + '.json');
  if (motionFiles) {
    await expect(page.locator('[data-story-fracture]')).toHaveCount(0, { timeout:15000 });
    await expect(panel.locator('canvas[data-clock]')).toHaveAttribute('data-entry','1', { timeout:15000 });
    expect(requests.filter(path => path.startsWith(main + '/')).sort())
      .toEqual([0,1,2,3,4].map(i => main + '/' + i + '.png'));
  } else {
    await expect(page.locator('[data-story-fracture] canvas')).toHaveAttribute('data-entry','1');
    expect(requests.some(path => path.endsWith('.png'))).toBe(false);
  }
  await expect(page.locator('input[type=file], [data-story-trigger="art"]')).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('69');
  await expect(panel).toHaveCount(0);
});

test('TR-28 stays on the first console entry and the warnings only appear on the error', async ({ page }) => {
  test.skip(privateMedia, 'Release media paths only');
  await storyMotionFixture(page);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('main_17', 2, 96));
  const seek = page.getByRole('slider', { name:'Jump to line' });
  const panel = page.locator('[data-story-key-art="act4mainss_01"]');
  for (const [line, fraction, still] of [
    [97, .3, '73_i03_1.png'], [108, .6, 'kv_01.png'], [114, .8, '73_i03_2.png'], [115, 1, 'kv_02.png'],
  ] as const) {
    await seek.fill(String(line));
    if (!motionFiles) {
      const image = line === 97 ? page.locator('[data-story-backdrop] img').last() : panel.locator('img');
      await expect(image).toHaveAttribute('src', new RegExp('/' + still.replace('.', '[.]') + '$'));
      continue;
    }
    const canvas = panel.locator('canvas');
    await expect(canvas).toHaveAttribute('data-entry', String(fraction), { timeout:15000 });
    expect(Number(await canvas.getAttribute('data-clock'))).toBeCloseTo(8.583333 * fraction);
    const red = await canvas.evaluate((el:HTMLCanvasElement) => {
      const pixels = el.getContext('2d')!.getImageData(0,0,el.width,el.height).data;
      let warnings = 0;
      for (let i=0; i<pixels.length; i+=4*17) {
        const r = pixels[i];
        if (r > 44 && r > 1.35 * pixels[i+1] && r > 1.25 * pixels[i+2]) warnings++;
      }
      return warnings * 4 * 17 / pixels.length;
    });
    if (line === 97) expect(red).toBeLessThan(.01);
    else expect(red).toBeGreaterThan(.3);
  }
});

test('unsupported video codecs show the description without fetching a film', async ({ page }) => {
  test.skip(privateMedia, 'Release media paths only');
  const requests = await storyMotionFixture(page);
  await page.addInitScript(() => { HTMLVideoElement.prototype.canPlayType = () => ''; });
  await page.goto(reader('main_8',36,120));
  await page.getByRole('button', { name:'In-game cutscene' }).click();
  const player = page.locator('[data-story-film-player="01"]');
  await expect(player.locator('[data-story-film-caption="01"]')).toContainText('Amiya');
  await expect(player.locator('video, input[type=file]')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
});

test('a malformed film response leaves a skippable description and no local chooser', async ({ page }) => {
  test.skip(privateMedia, 'Release media paths only');
  let requests = 0;
  await page.route('**/story-motion/videos/01.mp4.json', route => {
    requests++;
    return route.fulfill({
      contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' }, body:'["AAAA"]',
    });
  });
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('main_8',36,120));
  await page.getByRole('button', { name:'In-game cutscene' }).click();
  const player = page.locator('[data-story-film-player="01"]');
  await expect(player.locator('[data-story-film-caption="01"]')).toContainText('Amiya');
  await expect(player.locator('video, input[type=file]')).toHaveCount(0);
  expect(requests).toBe(2);
  await player.getByRole('button', { name:'Skip cutscene' }).click();
  await expect(player).toHaveCount(0);
  await expect(page.locator('[data-line="120"]')).toBeVisible();
});

test('the five video cues select only their reviewed files, with no picker when a film is missing', async ({ page }) => {
  const release = await storyMotionFixture(page);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  const requests:string[] = [];
  page.on('request', request => { if (request.url().includes('/__local-story/videos/')) requests.push(request.url()); });
  for (const [chapter, part, line, film] of [
    ['act45side',16,0,'ss01'], ['act49side',22,81,'ta02'], ['main_13',11,152,'main_13_01'],
    ['main_17',21,396,'03'], ['main_8',36,120,'01'],
  ] as const) {
    await page.goto(reader(chapter,part,line));
    const button = page.getByRole('button', { name:'In-game cutscene' });
    await expect(button).not.toHaveAttribute('aria-haspopup');
    await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
    const name = film === 'ss01' || film === 'ta02' ? film.toUpperCase() : film;
    const player = page.locator('[data-story-film-player="' + film + '"]');
    const video = player.locator('video');
    await expect(player).toHaveCount(0);
    const before = release.length;
    await button.click();
    await inScene(page, player);
    if (privateMedia) await expect(video).toHaveAttribute('src', '/__local-story/videos/' + name + '.mp4');
    else {
      await expect(player.locator('input[type=file]')).toHaveCount(0);
      await expect.poll(() => release.slice(before).filter(path => path.startsWith('videos/')))
        .toEqual(['videos/' + name + '.mp4.json']);
      expect(requests).toEqual([]);
      if (!motionFiles) {
        await expect(player.locator('[data-story-film-caption="' + film + '"]')).toBeVisible();
        await expect(player.getByRole('alert')).toContainText('unavailable');
        await expect(video).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(player).toHaveCount(0);
        await expect(button).toBeFocused();
        continue;
      }
      await expect(video).toHaveAttribute('src', /^blob:/, { timeout:15000 });
    }
    await expect.poll(() => video.evaluate((v:HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    await inScene(page, player, video);
    await video.evaluate((v:HTMLVideoElement) => v.play());
    await expect.poll(() => video.evaluate((v:HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    await video.evaluate((v:HTMLVideoElement) => v.pause());
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  }
});

test('Script and Focus keep the cutscene in the scene and return controls to the selected line', async ({ page }) => {
  await storyMotionFixture(page, true);
  const location = reader('act45side',16,0);
  await page.goto(location);
  await page.emulateMedia({ reducedMotion:'reduce' });
  const button = page.getByRole('button', { name:'In-game cutscene' });
  const player = page.locator('[data-story-film-player="ss01"]');
  for (const mode of ['scene', 'script']) {
    if (mode === 'script') await page.getByRole('button', { name:'Script', exact:true }).click();
    await button.focus();
    await page.keyboard.press('h');
    const view = page.locator('[data-mode="' + mode + '"][data-focus]');
    await expect(view).toBeVisible();
    await button.press('Enter');
    await inScene(page, player);
    await expect(view.locator('[inert] [data-line-controls]')).toHaveCount(1);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('h');
    await expect(player).toBeVisible();
    await expect(view).toBeVisible();
    await expect(page).toHaveURL(location);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await expect(view).toBeVisible();
    await page.keyboard.press('h');
    await expect(page).toHaveURL(location);
  }
});

test('the film or its description begins after both blockers and a seek cancels the pending cue', async ({ page }) => {
  await storyMotionFixture(page, true);
  const now = new Date();
  await page.clock.install({ time:now });
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('main_8', 36, 119));
  await expect(page.locator('[data-line="119"]')).toBeVisible();
  await page.clock.pauseAt(new Date(now.getTime()+60_000));
  const cue = page.locator('[data-story-film-player="01"]');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-clear]')).toHaveCSS('animation-delay','1s');
  await expect(page.locator('[data-story-clear]')).toHaveCSS('animation-duration','0.4s');
  // The two portrait fades play inside their four- and one-second waits.
  const arrival = page.locator('[data-performer="m"]').filter({ has:page.locator('img[src*="char_010_chen"]') });
  await expect(arrival).toHaveCSS('animation-delay','8.4s');
  await expect(arrival).toHaveCSS('animation-duration','1s');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('data-story-dialogue-at','9.4');
  await page.clock.fastForward(1350);
  await expect(cue).toHaveCount(0);
  await page.clock.fastForward(100);
  if (privateMedia) await expect(cue.locator('video')).toHaveAttribute('src','/__local-story/videos/01.mp4');
  else await expect(cue.locator('[data-story-film-caption="01"]')).toContainText('Amiya');
  await page.keyboard.press('Escape');
  await expect(cue).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.clock.fastForward(1550);
  await expect(cue).toHaveCount(0);
  await expect(page.locator('[data-line="119"]')).toBeVisible();
});

test('nonblocking fades, camera and curtain motion continue across normal dialogue turns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  for (const [chapter,part,line,duration,tracks] of [
    ['main_15',3,337,40,[['[data-panel-id="cgitem_60_i01"] img','story-panel-scale',40]]],
    ['act34side',15,169,20,[
      ['[data-story-backdrop="backgrounds/51_g13_seabornnest.png"] > div','story-pan',20],
      ['[data-story-backdrop="backgrounds/51_g13_seabornnest.png"] > div','story-focus',4],
      ['[data-story-curtain="0"]','story-curtain',8],
      ['[data-story-curtain="4"]','story-curtain',8],
    ]],
  ] as const) {
    await page.goto(reader(chapter,part,line-1));
    await expect(page.locator('[data-line="' + (line-1) + '"]').first()).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-line="' + line + '"]').first()).toBeVisible();
    await expect(page.locator('[data-story-dialogue-at]')).toHaveCount(0);
    const motions = [['[data-story-veil]', 'story-cover', duration], ...tracks] as const;
    for (const [selector, name, seconds] of motions) {
      const timing = await page.locator(selector).evaluate((node, id) => {
        const running = node.getAnimations().find(a => a.id === id || a instanceof CSSAnimation && a.animationName === id);
        if (!running) throw new Error('Missing motion ' + id);
        const timing = running.effect!.getTiming();
        running.pause();
        running.currentTime = Number(timing.duration) / 4;
        return [timing.delay,timing.duration];
      }, name);
      expect(timing).toEqual([0,seconds*1000]);
    }
    // Deliberate turns retain active effects. A rapid double-tap settles them.
    await page.waitForTimeout(140);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-line="' + (line+1) + '"]').first()).toBeVisible();
    for (const [selector, name, seconds] of motions) {
      const time = await page.locator(selector).evaluate((node, id) =>
        node.getAnimations().find(a => a.id === id || a instanceof CSSAnimation && a.animationName === id)?.currentTime, name);
      expect(time).toBeCloseTo(seconds*250, 0);
    }
    await page.getByRole('slider', { name:'Jump to line' }).fill(String(line+1));
    await expect(page.locator('[data-story-veil]')).toHaveCSS('opacity','0.4');
    for (const [selector, name] of motions) {
      expect(await page.locator(selector).evaluate((node, id) =>
        node.getAnimations().some(a => a.id === id || a instanceof CSSAnimation && a.animationName === id), name)).toBe(false);
    }
  }
});

test('ongoing curtain exits keep their remaining time and disappear on completion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  const edges = page.locator(':not([data-story-until]) > [data-story-curtain][data-story-opening]');
  for (const [part,line,count,delay,duration] of [[23,120,2,0,8000], [9,95,1,2400,6000]] as const) {
    await page.goto(reader('act33side',part,line-1));
    await expect(page.locator('[data-line="' + (line-1) + '"]').first()).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(edges).toHaveCount(count);
    const time = delay + duration / 2;
    const timing = await edges.evaluateAll((nodes, ms) => nodes.map(node => {
      const animation = node.getAnimations()[0];
      animation.pause();
      animation.currentTime = ms;
      const timing = animation.effect!.getTiming();
      return [timing.delay, timing.duration];
    }), time);
    expect(timing).toEqual(Array(count).fill([delay,duration]));
    await page.waitForTimeout(140);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-line="' + (line+1) + '"]').first()).toBeVisible();
    await expect(edges).toHaveCount(count);
    const held = await edges.evaluateAll(nodes => nodes.map(node => node.getAnimations()[0]?.currentTime));
    expect(held).toEqual(Array(count).fill(time));
    await edges.evaluateAll(nodes => nodes.forEach(node => node.getAnimations()[0].finish()));
    await expect(page.locator('[data-story-curtain]')).toHaveCount(0);
  }
});

test('a fast skip, a seek and reduced motion never replay historical curtain exits', async ({ page }) => {
  const now = new Date();
  await page.clock.install({ time:now });
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act33side',23,119));
  await expect(page.locator('[data-line="119"]')).toBeVisible();
  await page.clock.pauseAt(new Date(now.getTime()+60_000));
  const edges = page.locator('[data-story-curtain]');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-curtain][data-story-opening]')).toHaveCount(2);
  await page.clock.fastForward(50);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="121"]')).toBeVisible();
  await expect(edges).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('121');
  await expect(edges).toHaveCount(0);
  await seek.blur();
  await page.clock.fastForward(250);
  await page.keyboard.press('ArrowRight');
  await expect(edges).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await seek.fill('120');
  await seek.blur();
  await expect(edges).toHaveCount(2);
  await page.clock.fastForward(250);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="120"]')).toBeVisible();
  await expect(edges).toHaveCount(0);
});

test('an unchanged foreground image retains its focus transition until a seek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act29side',23,364));
  await expect(page.locator('[data-line="364"]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const item = page.locator('[data-panel-id="cgitem_44_i18"]:not([data-story-panel-passing])');
  await expect(page.locator('[data-line="365"]').first()).toBeAttached();
  const duration = await item.evaluate(node => {
    const focus = node.getAnimations().find(a => a.id === 'story-focus')!;
    focus.pause();
    focus.currentTime = 5000;
    return focus.effect!.getTiming().duration;
  });
  expect(duration).toBe(10000);
  await page.waitForTimeout(140);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="366"]').first()).toBeVisible();
  const current = () => item.evaluate(node => node.getAnimations().find(a => a.id === 'story-focus')?.currentTime);
  expect(await current()).toBeCloseTo(5000,0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('366');
  expect(await current()).toBeUndefined();
  await expect(item).toHaveCSS('filter', 'blur(5px)');
});

test('a same-turn blocker cuts short white flashes before the following tint', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act33side',16,176));
  await expect(page.locator('[data-line="176"]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const flashes = page.locator('[data-story-fade="wash"]');
  await expect(flashes).toHaveCount(3);
  const levels = await flashes.evaluateAll(nodes => nodes.map(node => (node as HTMLElement).style.opacity));
  expect(levels).toEqual(['0.32','0.15','0.32']);
  await expect(page.locator('[data-story-veil]')).toHaveCSS('animation-delay','1.56s');
});

test('local sequence seeks and reduced motion use the final clip fraction and camera transform', async ({ page }) => {
  test.skip(!privateMedia, 'Private development file chooser');
  await page.route('**/__local-story/illustrations/**', route => route.abort());
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto(reader('main_16', 1, 2));
  await page.getByRole('button', { name:'In-game sequence' }).click();
  const picker = page.getByRole('dialog').locator('input[type=file]').first();
  await picker.setInputFiles(await localSequence(page, 'act3mainss_01'));
  const canvas = page.locator('[data-story-key-art="act3mainss_01"] canvas');
  await expect(canvas).toHaveAttribute('data-entry','0.2');
  await expect(canvas).toHaveCSS('scale','0.9');
  await expect(canvas).toHaveCSS('animation-name','none');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('1');
  await expect(canvas).toHaveCount(0);
  await seek.fill('3');
  await expect(canvas).toHaveAttribute('data-entry','0.2');
  expect(await canvas.evaluate((el:HTMLCanvasElement) =>
    el.getContext('2d')!.getImageData(640,360,1,1).data[3])).toBeCloseTo(51, 0);
});

test('slow playback scales the backing store only and seeks restore full resolution', async ({ page }) => {
  test.skip(!privateMedia, 'Private development file chooser');
  await page.route('**/__local-story/illustrations/**', route => route.abort());
  await page.emulateMedia({ reducedMotion:'no-preference' });
  const now = new Date();
  await page.clock.install({ time:now });
  await page.goto(reader('main_16', 1, 2));
  const open = page.getByRole('button', { name:'In-game sequence' });
  await open.click();
  const picker = page.getByRole('dialog').locator('input[type=file]').first();
  await picker.setInputFiles(await localSequence(page, 'act3mainss_01'));
  const canvas = page.locator('[data-story-key-art="act3mainss_01"] canvas');
  const size = () => canvas.evaluate((el:HTMLCanvasElement) => [el.width,el.height,el.offsetWidth,el.offsetHeight]);
  await expect(canvas).toHaveAttribute('data-entry','0.2');
  const original = await size();
  expect(original.slice(0,2)).toEqual([1280,720]);
  await open.click();
  await page.clock.pauseAt(new Date(now.getTime()+60_000));
  await page.getByRole('button', { name:'Replay sequence' }).click();
  for (let frame=0; frame<8; frame++) await page.clock.fastForward(100);
  expect(await size()).toEqual([480,270,...original.slice(2)]);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('1');
  await seek.fill('3');
  await expect(canvas).toHaveAttribute('data-entry','0.2');
  expect(await size()).toEqual(original);
});

test('photo, interview and cut-in keep their scripted styles on turns and seeks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act17side', 3, 71));
  await expect(page.locator('[data-line="71"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const photo = page.locator('[data-story-panel="item"][data-panel-style="photo"]');
  await expect(photo).toHaveCSS('animation-name', /story-panel-expand/);
  await page.goto(reader('act51side', 1, 52));
  await expect(page.locator('[data-panel-style="2"]')).toContainText('Botani');
  await page.goto(reader('act26side', 16, 62));
  const cut = page.locator('[data-panel-style="cutin"]');
  await expect(cut).toHaveAttribute('data-panel-fade', 'horiz_expand_center');
  await expect(cut).toHaveCSS('--panel-offset', '1.5625cqw 0cqh');
});

test('one local sequence folder supplies both sides of the same turn', async ({ page }, testInfo) => {
  test.skip(!privateMedia, 'Private development file chooser');
  await page.route('**/__local-story/illustrations/**', route => route.abort());
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto(reader('act49side', 22, 68));
  await page.getByRole('button', { name:'In-game sequence' }).click();
  const directory = testInfo.outputPath('fixture');
  for (const art of ['act49side_02', 'act49side_01']) {
    const [json,png] = await localSequence(page, art);
    const images = join(directory, art + '[ui]');
    await mkdir(images, { recursive:true });
    await writeFile(join(directory, json.name), json.buffer);
    await writeFile(join(images, png.name), png.buffer);
  }
  await page.getByRole('dialog').locator('input[webkitdirectory]').setInputFiles(directory);
  const scene = (art:string) => page.locator('[data-story-key-art="' + art + '"] canvas');
  await expect(scene('act49side_01')).toHaveAttribute('data-entry','0.3');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('68');
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(scene('act49side_02')).toHaveAttribute('data-entry','1');
  await expect.poll(async () => Number(await scene('act49side_01').getAttribute('data-entry'))).toBeGreaterThan(0);
  await page.keyboard.press('ArrowLeft');
  await expect(scene('act49side_01')).toHaveCount(0);
});
