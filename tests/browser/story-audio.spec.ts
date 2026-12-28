import { test, expect, type Page } from '@playwright/test';
import { SETTINGS_KEY } from '../../lib/settings/siteSettings';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1', 'Uses the released Story catalogue');

// Keep the real index and script, but use silent PCM for every recording.
// Distinct durations identify the intro, loop and effects in Web Audio.
function silence(samples: number) {
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(samples * 2, 40);
  return b;
}

async function setup(page: Page, { events = false, media = false, volume = 32, saveData = false } = {}) {
  const reads: string[] = [];
  await page.route('**/story-audio/**', route => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    reads.push(name);
    if (name === 'index.json') return route.continue();
    const samples = name.includes('_intro.') ? 1600 : name.includes('_loop.') ? 3200 : 800;
    return route.fulfill({ contentType:'audio/wav', body:silence(samples), headers:{ 'Access-Control-Allow-Origin':'*' } });
  });
  await page.addInitScript(({ key, events, media, volume, saveData }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version:3, values:{ eventMusic:events } }));
    localStorage.setItem('musicVolume', String(volume));
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version:1, analytics:false, externalMedia:media, externalMediaChosen:true, savedAt:Date.now(),
    }));
    Object.defineProperty(navigator, 'connection', { value:{ saveData, effectiveType:'3g' } });
    const play = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    sessionStorage.removeItem('audioEvents');
    const record = (v: string) => sessionStorage.setItem('audioEvents', (sessionStorage.getItem('audioEvents') || '') + v + ' ');
    AudioBufferSourceNode.prototype.start = function(...args) {
      record((this.loop ? 'loop' : 'shot') + Math.round(this.buffer!.duration * 1000));
      play.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function(...args) { record('stop'); stop.apply(this, args); };
  }, { key:SETTINGS_KEY, events, media, volume, saveData });
  const panel = page.getByRole('region', { name:'Story audio' });
  const audio = page.getByRole('button', { name:'Story audio', exact:true });
  const lane = (name:string) => panel.getByRole('switch', { name, exact:true });
  const button = (name:string) => panel.getByRole('button', { name, exact:true });
  const level = (name:string) => panel.getByRole('slider', { name, exact:true });
  const log = () => page.evaluate(() => sessionStorage.getItem('audioEvents') || '');
  return { reads, panel, audio, lane, button, level, log };
}

const scene = '/story/read?chapter=main_0&part=0#line-0';
const quiet = '/story/read?chapter=act30side&part=0#line-0';

test('two switches, two levels and mute remember a single enabled lane across reload', async ({ page }) => {
  const { reads, panel, audio, lane, button, level, log } = await setup(page);
  await page.goto(scene);
  await audio.click();
  await expect(panel.getByRole('switch')).toHaveCount(2);
  await expect(panel.getByRole('slider')).toHaveCount(2);
  await expect(panel.locator('input[type="file"],code,details,[data-audio-cue]')).toHaveCount(0);
  await expect(lane('Music')).not.toBeChecked();
  await expect(lane('Sound effects')).not.toBeChecked();
  expect(reads).toEqual([]);
  await lane('Music').click();
  await expect.poll(log).toContain('loop400');
  await level('Music volume').fill('24');
  await level('Sound effects volume').fill('0');
  await button('Mute all').click();
  await expect.poll(log).toContain('stop');
  reads.length = 0;
  await page.reload();
  await audio.click();
  await expect(button('Resume audio')).toBeVisible();
  await expect(level('Music volume')).toHaveValue('24');
  await expect(level('Sound effects volume')).toHaveValue('0');
  expect(reads).toEqual([]);
  await button('Resume audio').click();
  await expect(lane('Music')).toBeChecked();
  await expect(lane('Sound effects')).not.toBeChecked();
  await expect.poll(log).toContain('loop400');
});

test('inherited event playback starts without opening the panel and yields to a saved Story mute', async ({ page }) => {
  const { audio, reads, button, lane, level, log } = await setup(page, { events:true, media:true });
  await page.goto(scene);
  await expect.poll(() => reads).toContain('m_dia_babel_loop.mp3');
  await page.keyboard.press('a');
  await expect.poll(log).toContain('loop400');
  await audio.click();
  await expect(lane('Music')).toBeChecked();
  await expect(lane('Sound effects')).toBeChecked();
  await expect(level('Music volume')).toHaveValue('32');
  await button('Mute all').click();
  reads.length = 0;
  await page.reload();
  await audio.click();
  await expect(button('Resume audio')).toBeVisible();
  await expect(lane('Music')).not.toBeChecked();
  expect(reads).toEqual([]);
});

for (const [label, media, volume] of [['no external consent',false,32], ['site muted',true,0]] as const) {
  test('no inherited reads when ' + label, async ({ page }) => {
    const { audio, reads, lane } = await setup(page, { events:true, media, volume });
    await page.goto(scene);
    await audio.click();
    await expect(lane('Music')).not.toBeChecked();
    await expect(lane('Sound effects')).not.toBeChecked();
    expect(reads).toEqual([]);
  });
}

test('a silent scene preloads the upcoming pair on 3G and hands both decodes to the actual cue', async ({ page }) => {
  const { audio, reads, lane, log } = await setup(page);
  await page.goto(quiet);
  await audio.click();
  await lane('Music').click();
  const pair = ['m_dia_street_intro.mp3', 'm_dia_street_loop.mp3'];
  await expect.poll(() => [...reads].sort()).toEqual(['index.json', ...pair]);
  expect(await log()).toBe('');
  await page.keyboard.press('Escape');
  await page.getByRole('slider', {name:'Jump to line'}).fill('12');
  await expect.poll(log, {timeout:8500}).toContain('shot200 loop400');
  for (const name of pair) expect(reads.filter(v => v === name)).toHaveLength(1);
});

test('Save Data prevents speculative reads without blocking current audio', async ({ page }) => {
  const { audio, reads, lane, log } = await setup(page, { saveData:true });
  await page.goto(scene);
  await audio.click();
  await lane('Music').click();
  await expect.poll(log).toContain('loop400');
  await page.waitForTimeout(320);
  expect(reads).toEqual(['index.json','m_dia_babel_loop.mp3']);
});

test('a mismatched audio manifest is retriable without a recording request', async ({ page }) => {
  const { audio, lane, reads, button, log } = await setup(page);
  await page.route('**/story-audio/index.json', route => route.fulfill({ json:{}, headers:{'Access-Control-Allow-Origin':'*'} }), { times:1 });
  await page.goto(scene);
  await audio.click();
  await lane('Music').click();
  await expect(button('Retry audio')).toBeVisible();
  expect(reads).toEqual([]);
  await button('Retry audio').click();
  await expect.poll(log).toContain('loop400');
});

test('a restored setting takes effect in the same tab and cancels pending playback on mute', async ({ page }) => {
  const { audio, lane, log } = await setup(page);
  await page.goto(scene);
  await audio.click();
  await expect(lane('Music')).not.toBeChecked();
  const restore = (muted:boolean) => page.evaluate(({ key, muted }) => {
    const storyAudio = { music:true, effects:false, muted, volume:{music:.31,effects:0} };
    localStorage.setItem(key, JSON.stringify({version:3, values:{storyAudio}}));
    window.dispatchEvent(new StorageEvent('storage', {key}));
  }, { key:SETTINGS_KEY, muted });
  await restore(false);
  await expect(lane('Music')).toBeChecked();
  await page.keyboard.press('Escape');
  await page.keyboard.press('a');
  await expect.poll(log).toContain('loop400');
  await restore(true);
  await expect.poll(log).toContain('stop');
});

test('an effects-only script plays the shared cue once with its original lane', async ({ page }) => {
  const { audio, reads, lane, log } = await setup(page);
  await page.goto('/story/read?chapter=act25side&part=22#line-380');
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(log).toContain('shot400');
  expect(reads.filter(f => f === 'm_avg_decisivebattle_loop.mp3')).toHaveLength(1);
  await expect(lane('Music')).not.toBeChecked();
});

test('five closing impacts and thirteen outro impacts still play with separate timing', async ({ page }) => {
  const { audio, lane, log } = await setup(page);
  await page.goto('/story/read?chapter=act15d0&part=15#line-181');
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await log()).match(/shot100/g)?.length, {timeout:10000}).toBe(18);
});
