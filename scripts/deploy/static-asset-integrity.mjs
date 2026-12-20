import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);
const prefix = '/_next/static/';
const receipt = '.open-next/static-checksums.json';
const ledger = new URL('../../config/schedule-static-ledger.json', import.meta.url);
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const canonical = key => prefix + key.split('/').map(encodeURIComponent).join('/');

function fingerprint(path) {
  const key = decodeURIComponent(path.slice(prefix.length));
  const token = /^css\/([a-f0-9]{16})\.css$/.exec(key)
    ?? /^chunks\/(?:[\w-]+\/)*(?:[\w-]+(?:\.[\w-]+)*|\[[\w-]+\])[-.]([a-f0-9]{16})\.js$/.exec(key);
  if (!token || canonical(key) !== path) throw Error('Unrecognized static asset name: ' + path);
  return token[1];
}

export function verifiedDigest(path, body) {
  const expected = fingerprint(path);
  const { webpack } = require('next/dist/compiled/webpack/webpack');
  if (!body.length || webpack.util.createHash('xxhash64').update(body).digest('hex') !== expected) {
    throw Error('Static asset filename does not match bytes: ' + path);
  }
  return createHash('sha256').update(body).digest('hex');
}

// Keep history separate from the set eligible for a new header grant.
export function retainedDigests(files, retained = readJson(ledger)) {
  const known = new Map();
  for (const entries of [retained, files]) {
    const seen = new Set();
    for (const [path, digest] of entries) {
      fingerprint(path);
      if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid static digest: ' + path);
      if (seen.has(path)) throw Error('Duplicate static path: ' + path);
      if (known.has(path) && known.get(path) !== digest) throw Error('Retained static asset conflict: ' + path);
      known.set(path, digest);
      seen.add(path);
    }
  }
  return [...known].sort();
}

function scan(dir, buildId) {
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid static directory: ' + dir);
  const files = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name);
    const key = relative(dir, file).split(sep).join('/');
    if (!entry.isFile()) throw Error('Non-regular static asset: ' + key);
    if (key === buildId + '/_buildManifest.js' || key === buildId + '/_ssgManifest.js') continue;
    if (!/^(chunks|css)\//.test(key) && !/\.(js|css)$/i.test(key)) continue;
    const path = canonical(key);
    files.push([path, verifiedDigest(path, readFileSync(file))]);
  }
  if (!files.some(([path]) => path.endsWith('.js')) || !files.some(([path]) => path.endsWith('.css'))) {
    throw Error('Missing native scripts or styles');
  }
  return files.sort();
}

function finalFiles(root) {
  // OpenNext copies public last, even if a path already exists in the build.
  if (lstatSync(join(root, 'public/_next'), { throwIfNoEntry: false })) throw Error('public/_next shadows native assets');
  const dir = join(root, '.open-next/assets');
  const buildId = readFileSync(join(dir, 'BUILD_ID'), 'utf8').trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(buildId)) throw Error('Invalid native build ID');
  const files = scan(join(dir, '_next/static'), buildId);
  retainedDigests(files);
  return { buildId, files };
}

export function recordStaticAssets(commit, root = '.') {
  const { buildId, files } = finalFiles(root);
  if (buildId !== readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim()
    || JSON.stringify(files) !== JSON.stringify(scan(join(root, '.next/static'), buildId))) {
    throw Error('OpenNext scripts or styles differ from the Next build');
  }
  writeFileSync(join(root, receipt), JSON.stringify({ commit, buildId, files }));
  return files.length;
}

export function verifyStaticUpload(commit, root = '.') {
  const recorded = readJson(join(root, receipt));
  const { buildId, files } = finalFiles(root);
  if (recorded.commit !== commit || recorded.buildId !== buildId || JSON.stringify(recorded.files) !== JSON.stringify(files)) {
    throw Error('Native scripts or styles changed after assembly');
  }
}
