/**
 * node scripts/tools/dev-story-media.cjs /absolute/path/to/videos [--reader /absolute/path/to/story-reader]
 * Development only. No private file is placed in public/ or added to Next's routes.
 */
const { constants, promises: fs } = require('node:fs');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { pipeline } = require('node:stream/promises');

const root = resolve(__dirname, '../..');
const hostname = '127.0.0.1';
const port = 3274;
const videos = new Set(['01.mp4', '02.mp4', '03.mp4', 'main_13_01.mp4', 'SS01.mp4', 'TA02.mp4']);
const illustrations = new Set(['act3mainss_01', 'act3mainss_02', 'act4mainss_01', 'act47side_01', 'act49side_01', 'act49side_02']);

async function directory(path) {
  if (!path || resolve(path) !== await fs.realpath(path) || !(await fs.stat(path)).isDirectory()) {
    throw new Error('Expected an explicit directory without symlinks.');
  }
  return resolve(path);
}

// Match the raw request target, before URL decoding or dot-segment normalization.
function mediaFile(url, roots) {
  const film = /^\/__local-story\/videos\/([^/]+)$/.exec(url);
  if (film && videos.has(film[1])) return [join(roots.video, film[1]), 'video/mp4'];
  const art = /^\/__local-story\/illustrations\/(\w+)\/\1\[ui\](\.json|\/(?:0|[1-9]\d{0,2})\.png)$/.exec(url);
  if (art && illustrations.has(art[1])) {
    return [join(roots.art, art[1], art[1] + '[ui]' + art[2]), art[2] === '.json' ? 'application/json' : 'image/png'];
  }
  const lines = roots.reader && /^\/story-reader\/([\w-]+(?:\/\d+)?\.json)$/.exec(url);
  if (lines) return [join(roots.reader, lines[1]), 'application/json'];
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !size || (!match[1] && !match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start <= end) return { start, end };
}

async function serveFile(req, res, path, type) {
  if (await fs.realpath(path) !== path || !(await fs.lstat(path)).isFile()) return res.writeHead(404).end();
  const file = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || await fs.realpath(path) !== path) return res.writeHead(404).end();
    const size = stat.size;
    const film = type === 'video/mp4';
    if (film) res.setHeader('Accept-Ranges', 'bytes');
    const partial = film && req.headers.range !== undefined;
    const range = partial ? byteRange(req.headers.range, size) : undefined;
    if (partial && !range) return res.writeHead(416, { 'Content-Range':'bytes */' + size }).end();
    if (range) res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + size);
    res.writeHead(range ? 206 : 200, {
      'Content-Type': type,
      'Content-Length': range ? range.end - range.start + 1 : size,
    });
    if (req.method === 'HEAD' || !size) return res.end();
    await pipeline(file.createReadStream({ ...range, autoClose:false }), res);
  } finally { await file.close(); }
}

async function privateServer({ video, art, reader }, next) {
  const roots = { video:await directory(video), art:await directory(art), reader:reader && await directory(reader) };
  return createServer((req, res) => {
    const host = hostname + ':' + req.socket.localPort;
    const { origin, 'sec-fetch-site':site } = req.headers;
    const local = req.url.startsWith('/__local-story') || (reader && req.url.startsWith('/story-reader/'));
    if (local) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
    if (req.socket.remoteAddress !== hostname || req.headers.host !== host ||
        (origin !== undefined && origin !== 'http://' + host) ||
        (local && site !== undefined && !['same-origin', 'none'].includes(site))) return res.writeHead(403).end();
    if (!local) return next(req, res);
    if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405, { Allow:'GET, HEAD' }).end();
    const entry = mediaFile(req.url, roots);
    if (!entry) return res.writeHead(404).end();
    serveFile(req, res, ...entry).catch(() => {
      if (!res.headersSent) res.writeHead(404).end();
      else res.destroy();
    });
  });
}

// Next writes next-env.d.ts and may edit tsconfig during development. Keep
// its project root and generated declarations separate from a running dev app.
async function mirror() {
  const dir = join(root, '.cache/story-media-dev');
  await fs.mkdir(dir, { recursive:true });
  await directory(dir);
  for (const name of ['components','config','data','endfield','lib','node_modules','public','scripts','styles','workers']) {
    const link = join(dir, name);
    const target = join(root, name);
    try { await fs.symlink(target, link, 'dir'); }
    catch (error) {
      if (error.code !== 'EEXIST' || await fs.readlink(link) !== target) throw error;
    }
  }
  // Next's route watcher does not descend into a symlinked pages root.
  await fs.cp(join(root, 'pages'), join(dir, 'pages'), { recursive:true });
  for (const name of ['package.json','tsconfig.json']) await fs.copyFile(join(root, name), join(dir, name));
  // The custom server re-reads configuration from its project directory.
  await fs.writeFile(join(dir, 'next.config.js'), `
    const conf = require('../../next.config.js')();
    module.exports = {
      ...conf, devIndicators:false, experimental:{ ...conf.experimental, externalDir:true },
      webpack(config, options) {
        const result = conf.webpack(config, options);
        result.cache = false;
        result.devtool = false;
        return result;
      },
    };
  `);
  return dir;
}

async function launch(args) {
  if (process.env.NODE_ENV === 'production' || process.env.ARKPEDIA_WORKER === '1') throw new Error('Development only.');
  if (args.length !== 1 && !(args.length === 3 && args[1] === '--reader')) {
    throw new Error('Pass the videos directory and optionally --reader <story-reader directory>.');
  }
  const [video, , reader] = args;
  const art = join(root, '.cache/local-story/illustrations');
  let handler;
  const server = await privateServer({ video, art, reader }, (req, res) => handler(req, res));
  process.env.NODE_ENV = 'development';
  process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA = '1';
  process.env.NEXT_DIST_DIR = '.cache/story-media-next';
  if (reader) process.env.NEXT_PUBLIC_LOCAL_STORY_READER = '1';
  const dir = await mirror();
  const app = require('next')({ dev:true, webpack:true, hostname, port, dir });
  await app.prepare();
  handler = app.getRequestHandler();
  server.listen(port, hostname, () => console.log('Story Reader on http://' + hostname + ':' + port + '/story'));
}

module.exports = { privateServer };
if (require.main === module) launch(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
