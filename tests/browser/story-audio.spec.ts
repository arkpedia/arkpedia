import { test, expect, type Page } from '@playwright/test';
import { SETTINGS_KEY } from '../../lib/settings/siteSettings';
import { storyTimingFixture } from './storyTimingFixture';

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
  const offline = !!process.env.STORY_READER_FIXTURE_DIR;
  if (offline) await storyTimingFixture(page);
  await page.route('**/story-audio/**', route => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    reads.push(name);
    if (name === 'index.json') {
      if (!offline) return route.continue();
      const path = process.env.STORY_READER_AUDIO_INDEX;
      return path ? route.fulfill({ path, contentType:'application/json',
        headers:{ 'Access-Control-Allow-Origin':'*' } }) : route.abort();
    }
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

type Ramp = { id:number; level:number; from?:number; ms:number };
async function observeRamps(page:Page) {
  await page.addInitScript(() => {
    const starts = new Map<AudioParam,number>();
    const levels = new Map<AudioParam,number>();
    const ids = new Map<AudioParam,number>();
    const observed:Ramp[] = [];
    const hold = AudioParam.prototype.setValueAtTime;
    const ramp = AudioParam.prototype.linearRampToValueAtTime;
    AudioParam.prototype.setValueAtTime = function(value, at) {
      starts.set(this, at);
      levels.set(this, value);
      return hold.call(this, value, at);
    };
    AudioParam.prototype.linearRampToValueAtTime = function(value, at) {
      if (!ids.has(this)) ids.set(this, ids.size);
      const ms = Math.round((at - (starts.get(this) ?? at)) * 1000);
      observed.push({ id:ids.get(this)!, from:levels.get(this), level:value, ms });
      sessionStorage.setItem('readerRamps', JSON.stringify(observed));
      return ramp.call(this, value, at);
    };
  });
  return () => page.evaluate(():Ramp[] => JSON.parse(sessionStorage.getItem('readerRamps') ?? '[]'));
}

test('master volume, two lane levels and mute remember a single enabled lane across reload', async ({ page }) => {
  const { reads, panel, audio, lane, button, level, log } = await setup(page);
  await page.goto(scene);
  await audio.click();
  await expect(panel.getByRole('switch')).toHaveCount(2);
  await expect(panel.getByRole('slider')).toHaveCount(3);
  await expect(level('Master volume')).toHaveValue('100');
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
  await expect.poll(async () => (await log()).match(/shot100/g)?.length).toBe(5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ending]')).toBeVisible();
  await expect.poll(async () => (await log()).match(/shot100/g)?.length, {timeout:10000}).toBe(18);
});

test('a volume adjustment uses an independent control during a minute-long score fade', async ({ page }) => {
  const { audio, lane, level, log } = await setup(page);
  const ramps = await observeRamps(page);
  await page.goto('/story/read?chapter=act16side&part=0#line-163');
  await audio.click();
  await lane('Music').click();
  await expect.poll(log).toContain('loop400');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await ramps()).some(r => r.ms === 60000 && r.level === 0)).toBe(true);
  const fade = (await ramps()).find(r => r.ms === 60000)!;
  await audio.click();
  await level('Music volume').fill('23');
  await expect.poll(async () => (await ramps()).some(r => r.ms === 20 && r.level === .23 && r.id !== fade.id)).toBe(true);
  await level('Master volume').fill('50');
  await expect.poll(async () => (await ramps()).some(r => r.ms === 20 && r.level === .115 && r.id !== fade.id)).toBe(true);
  await expect(level('Music volume')).toHaveValue('23');
  expect((await ramps()).filter(r => r.id === fade.id).at(-1)).toEqual(fade);
});

test('a later bookmark restores a loop without restarting its fifty-second fade', async ({ page }) => {
  const { audio, lane } = await setup(page);
  const ramps = await observeRamps(page);
  await page.goto('/story/read?chapter=act51side&part=0#line-3');
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await ramps()).some(r => r.level === .5 && r.ms === 0)).toBe(true);
  expect((await ramps()).some(r => r.ms === 50000)).toBe(false);
});

for (const [chapter, part, line, gain, seconds] of [
  ['act33side',4,22,.3,20], ['act51side',0,0,.5,50], ['story_ctrail_set_1',0,9,0,15],
  ['act12mini',5,210,1,6], ['act21side',9,28,.5,2],
] as const) test('authored effect gain and duration for ' + chapter + '/' + part, async ({ page }) => {
  const { audio, lane } = await setup(page);
  const ramps = await observeRamps(page);
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line);
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await ramps()).some(r => r.ms === seconds * 1000 && r.level === gain),
    { timeout:8000 }).toBe(true);
});

test('the music intro and its loop share one cross time', async ({ page }) => {
  const { audio, lane, log } = await setup(page);
  const ramps = await observeRamps(page);
  await page.goto('/story/read?chapter=act9d0&part=3#line-228');
  await audio.click();
  await lane('Music').click();
  await expect.poll(log).toContain('shot200 loop400');
  expect((await ramps()).filter(r => r.ms === 5000 && r.level === .4)).toHaveLength(1);
});

for (const fallback of [false, true]) test('increasing strikes retain relative gains with ' +
  (fallback ? 'fallback headroom and reduced motion' : 'peak limiting'), async ({ page }) => {
  const { audio, lane, level, button, log } = await setup(page);
  const ramps = await observeRamps(page);
  const theme = fallback ? 'light' : 'dark';
  await page.emulateMedia({ reducedMotion:fallback ? 'reduce' : 'no-preference', colorScheme:theme });
  await page.addInitScript(({ fallback, theme }) => {
    localStorage.setItem('theme', theme);
    if (fallback) BaseAudioContext.prototype.createWaveShaper = () => { throw Error('Unsupported'); };
    const outputs = new WeakMap<AudioNode,AudioNode>();
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, node, args) {
        const result = Reflect.apply(connect, node, args);
        const to = args[0];
        if (to instanceof AudioNode) outputs.set(node, to);
        if (node instanceof AudioBufferSourceNode) {
          const mix = outputs.get(to);
          const guard = mix && outputs.get(mix);
          const level = guard instanceof WaveShaperNode ? outputs.get(guard) : guard;
          if (mix instanceof GainNode && level instanceof GainNode && outputs.get(level) === node.context.destination) {
            const curve = guard instanceof WaveShaperNode ? guard.curve : null;
            sessionStorage.setItem('readerBus', JSON.stringify({
              input:mix.gain.value, level:level.gain.value, bounds:curve && [Math.min(...curve),Math.max(...curve)],
            }));
          }
        }
        return result;
      },
    });
  }, { fallback, theme });
  await page.goto('/story/read?chapter=main_14&part=11#line-27');
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await ramps()).filter(r => r.ms === 0).slice(0,5).map(r => r.level))
    .toEqual([.5,.4,.6,.8,7]);
  const bus = await page.evaluate(() => JSON.parse(sessionStorage.getItem('readerBus')!));
  expect(bus.bounds).toEqual(fallback ? null : [-1,1]);
  expect(bus.input).toBeCloseTo(fallback ? 1/7 : 1/8);
  expect(bus.level).toBeCloseTo(.32);
  await expect(level('Sound effects volume')).toHaveValue('32');
  await button('Mute all').click();
  const muted = await log();
  await page.waitForTimeout(1400);
  expect(await log()).toBe(muted);
});

for (const [chapter, part, line, file, count] of [
  ['act12side',1,99,'g_card_10cardsrelease',2],
  ['act5d0',20,45,'d_gen_fightgeneral',4],
  ['story_savage_set_1',0,141,'e_atk_rockhit',3],
] as const) test('simultaneous repeated effects play separately in ' + chapter + '/' + part, async ({ page }) => {
  const { audio, reads, lane, log } = await setup(page);
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line);
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await log()).match(/shot100/g)?.length).toBe(count);
  expect(reads.filter(read => read === file + '.mp3')).toHaveLength(1);
});

test('a later channel fade changes the live one-shot without replaying it', async ({ page }) => {
  const { audio, lane, log } = await setup(page);
  const ramps = await observeRamps(page);
  await page.route('**/story-audio/sfx/d_avg_grass.*', route => route.fulfill({
    contentType:'audio/wav', body:silence(24000), headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
  await page.goto('/story/read?chapter=act22side&part=2#line-84');
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await ramps()).some(r => r.ms === 600 && r.from === .5 && r.level === 0)).toBe(true);
  expect((await log()).match(/shot3000/g)).toHaveLength(1);
});

for (const [chapter, part, line, from, level, ms] of [
  ['act25side',4,251,1,0,3000], ['act42side',20,52,.6,0,3000],
  ['act14side',1,38,1,0,200], ['act21mini',5,258,0,.7,2500],
  ['story_asbest_set_1',0,68,1,2,200], ['story_jesica_set_1',0,31,.2,2,3000],
  ['act38side',16,35,0,.7,2000], ['act40side',2,58,0,.5,2000],
] as const) test('a channel uses its reviewed starting gain and fade in ' + chapter + '/' + part, async ({ page }) => {
  const { audio, lane } = await setup(page);
  const ramps = await observeRamps(page);
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line);
  await audio.click();
  await lane('Sound effects').click();
  await expect.poll(async () => (await ramps()).some(r => r.ms === ms &&
    Math.abs((r.from ?? NaN) - from) < .00001 && r.level === level)).toBe(true);
});
