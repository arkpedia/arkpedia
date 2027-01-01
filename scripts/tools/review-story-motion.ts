/**
 * Offline review only. Run from the app with local ffmpeg and ffprobe:
 * npm run story:review-motion -- /absolute/videos [--h264]
 *
 * Reads compiled scenes from .cache/local-story/illustrations. Writes only
 * ignored .cache/story-motion-candidate.json with a null revision.
 * --h264 makes new files in .cache/story-motion-h264 and records their
 * checksums in .cache/story-motion-candidate-h264.json. Existing films are
 * never overwritten. No release, automatic build or upload step.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants as flags } from 'node:fs';
import { mkdir, open, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import sharp from 'sharp';
import { motionLimits, storyFilms, storyIllustrations, type StoryFilm, type StoryMotionInventory } from '../../lib/story/storyMotion';
import { parseStoryTimeline } from '../../lib/story/storyPanelTimeline';
import { STORY_REVISION } from '../../lib/story/storyRelease';

const cache = resolve(__dirname, '../../.cache');
const converted = join(cache, 'story-motion-h264');
const sceneRoot = join(cache, 'local-story/illustrations');

async function directory(path:string) {
  assert(isAbsolute(path) && resolve(path) === await realpath(path) && (await stat(path)).isDirectory(),
    'Expected an absolute directory without symlinks');
}

async function entry(path:string, limit:number) {
  assert.equal(await realpath(path), path, 'Symlinked media is not accepted');
  const file = await open(path, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK);
  try {
    const info = await file.stat();
    assert(info.isFile() && info.size > 0 && info.size <= limit);
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of file.createReadStream({ autoClose:false })) {
      bytes += chunk.length;
      assert(bytes <= limit);
      hash.update(chunk);
    }
    assert.equal(bytes, info.size);
    return { bytes, sha256:hash.digest('hex') };
  } finally { await file.close(); }
}

const input = (path:string) => ['-protocol_whitelist','file','-f','mov','-i',path];
const ffmpeg = (args:string[]) => execFileSync('ffmpeg', ['-nostdin','-v','error','-xerror', ...args],
  { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
function probe(path:string) {
  const { streams, format } = JSON.parse(execFileSync('ffprobe', ['-v','error', ...input(path),
    '-count_frames','-show_entries','stream=codec_type,codec_tag_string,codec_name,profile,level,width,height,pix_fmt,nb_frames,nb_read_frames,duration:format=duration',
    '-of','json'], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }));
  const [video, audio] = streams;
  assert(streams.length === 2 && video.codec_type === 'video' && audio.codec_type === 'audio');
  assert(audio.codec_name === 'aac' && audio.codec_tag_string === 'mp4a' && audio.profile === 'LC');
  assert(video.codec_name === 'vp9' && video.codec_tag_string === 'vp09' && video.profile === 'Profile 0' ||
    video.codec_name === 'h264' && video.codec_tag_string === 'avc1' && video.profile === 'Main' && video.level === 40);
  assert(video.pix_fmt === 'yuv420p' && video.width <= 1920 && video.height <= 1080);
  assert(+video.nb_frames > 0 && video.nb_frames === video.nb_read_frames && +audio.nb_read_frames > 0);
  assert(+format.duration > 0 && +format.duration <= 180);
  const aac = ffmpeg([...input(path), '-map','0:a:0','-c:a','copy','-f','hash','-hash','sha256','pipe:1']).trim();
  assert(/^SHA256=[a-f0-9]{64}$/.test(aac));
  return { codec:video.codec_name as 'vp9'|'h264', frames:+video.nb_read_frames, duration:+format.duration,
    seconds:+video.duration, width:video.width, height:video.height, aac };
}

async function review(videos:string, h264:boolean) {
  await directory(videos);
  await directory(cache);
  await directory(sceneRoot);
  if (h264) {
    await mkdir(converted, { recursive:true, mode:0o700 });
    await directory(converted);
    assert(resolve(videos) !== converted);
  }
  const films:StoryMotionInventory['films'] = {};
  const illustrations:StoryMotionInventory['illustrations'] = {};
  for (const id of Object.keys(storyFilms) as StoryFilm[]) {
    const name = storyFilms[id];
    const original = join(videos, name);
    const source = await entry(original, motionLimits.film);
    const before = probe(original);
    if (h264) {
      // Encode sequentially, with bounded threads. Preserve timestamps and
      // the original AAC bitstream. Never overwrite source or existing files.
      const output = join(converted, name);
      ffmpeg(['-n', ...input(original), '-map','0:v:0','-map','0:a:0','-map_metadata','-1','-map_chapters','-1',
        '-c:v','libx264','-threads','3','-preset','fast','-crf','18','-maxrate','2400k','-bufsize','4800k',
        '-profile:v','main','-level:v','4.0','-pix_fmt','yuv420p','-fps_mode','passthrough',
        '-c:a','copy','-movflags','+faststart', output]);
      const after = probe(output);
      assert(after.codec === 'h264' && before.frames === after.frames && before.aac === after.aac);
      assert(before.width === after.width && before.height === after.height);
      assert(Math.abs(before.seconds - after.seconds) < .002 && Math.abs(before.duration - after.duration) < .002);
      films[id] = { ...await entry(output, motionLimits.film), codec:after.codec };
    } else {
      films[id] = { ...source, codec:before.codec };
    }
    console.log(name, films[id]!.codec, before.frames, 'frames', before.duration, 'seconds', films[id]!.bytes, 'bytes');
  }
  for (const art of storyIllustrations) {
    const prefix = join(sceneRoot, art, art + '[ui]');
    const document = await entry(prefix + '.json', motionLimits.document);
    const file = await open(prefix + '.json', flags.O_RDONLY | flags.O_NOFOLLOW);
    const text = await file.readFile('utf8').finally(() => file.close());
    const { scene, sources } = parseStoryTimeline(text, art);
    assert(scene.textures.length > 0 && sources.size === scene.textures.length);
    const textures = [];
    let pixels = 0;
    for (const [i, name] of scene.textures.entries()) {
      assert.equal(name, art + '[ui]/' + i + '.png');
      const path = join(prefix, i + '.png');
      textures.push(await entry(path, motionLimits.texture));
      const image = sharp(path, { limitInputPixels:motionLimits.pixels, failOn:'warning' });
      const { format, width, height } = await image.metadata();
      pixels += width * height;
      assert(format === 'png' && width <= 8192 && height <= 8192 && pixels <= motionLimits.pixels);
      await image.stats();
    }
    assert(textures.reduce((size, item) => size + item.bytes, 0) <= 24_000_000);
    illustrations[art] = { document, textures };
    console.log(art, textures.length, 'textures', pixels, 'pixels');
  }
  const candidate = { version:1, storyRevision:STORY_REVISION, repository:'arkpedia-image-assets', assetRevision:null, films, illustrations };
  const path = join(cache, h264 ? 'story-motion-candidate-h264.json' : 'story-motion-candidate.json');
  const temp = path + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(candidate, null, 2) + '\n', { flag:'wx', mode:0o600 });
  await rename(temp, path);
  console.log('Review inventory complete. No asset revision selected.');
}

const [videos, option, ...extra] = process.argv.slice(2);
if (!videos || (option && option !== '--h264') || extra.length) {
  console.error('Expected an absolute videos directory and optional --h264.');
  process.exitCode = 1;
} else {
  review(videos, option === '--h264').catch(error => {
    console.error('Story motion review failed. Check local tools, input files, output conflicts and media limits.',
      error instanceof assert.AssertionError ? error.message : '');
    process.exitCode = 1;
  });
}
