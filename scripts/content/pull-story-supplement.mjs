/**
 * The Story package is immutable and independent of the site's live data.
 * Pull only its missing chapter and date fallbacks. Nothing here enters
 * data/ or public/story-reader/, which the content exporter republishes.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fetchAsset } from '../../lib/assets/githubRetry.mjs';
import { storyWords } from '../../lib/story/storyWordCount.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const chapter = 'sandbox_2';
const files = ['sandbox_2.json', ...Array.from({ length: 7 }, (_, index) => 'sandbox_2/' + index + '.json')];
const folder = 'importer/story-supplement/';

export async function pullStorySupplement(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = read(path.join(root, 'config/story-supplement.json'));
  if (pin.repository !== 'arkpedia/arkpedia-data' || !/^[a-f0-9]{40}$/.test(pin.revision)) {
    throw Error('Invalid Story supplement source');
  }
  const directory = path.join(root, '.cache/story-supplement');
  const pending = new Map();
  async function checked(name, hash) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Missing Story checksum for ' + name);
    const cache = path.join(directory, pin.revision, name);
    if (fs.existsSync(cache)) {
      const bytes = fs.readFileSync(cache);
      if (digest(bytes) === hash) return bytes;
    }
    const url = `https://raw.githubusercontent.com/${pin.repository}/${pin.revision}/${name}`;
    const response = await fetchAsset(url, { signal: AbortSignal.timeout(30000), redirect: 'error' }, { fetcher: fetchImpl });
    if (!response.ok) throw Error(`Story supplement ${name}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== hash) throw Error('Mismatched Story record ' + name);
    pending.set(cache, bytes);
    return bytes;
  }

  // An authored local table, including an empty one, takes precedence over
  // the fallback. Never bring dates removed by a later import back by ID.
  async function dates(name) {
    const current = path.join(root, 'data', name);
    return fs.existsSync(current) ? read(current)
      : JSON.parse((await checked(folder + name, pin.dates[name])).toString('utf8'));
  }
  const [releases, manga, manifestBytes] = await Promise.all([
    dates('story-release-dates.json'), dates('story-manga-dates.json'),
    checked(folder + 'manifest.json', pin.manifest),
  ]);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (manifest.version !== 1 || manifest.package !== pin.package ||
      Object.keys(manifest.files).length !== files.length) throw Error('Invalid Story supplement manifest');
  // Only these eight literal paths may become public, irrespective of fields
  // in the downloaded JSON. Check the whole set before writing any file.
  const [stats, ...sections] = await Promise.all(files.map(async name => {
    const bytes = await checked(folder + name, manifest.files[name]);
    pending.set(path.join(root, 'public/story-reader-supplement', pin.revision, name), bytes);
    return JSON.parse(bytes.toString('utf8'));
  }));
  if (stats.revision !== manifest.revision || stats.artRevision !== manifest.artRevision ||
      stats.sections.length !== sections.length || sections.some((rows, i) =>
        !Array.isArray(rows) || !rows.length || stats.sections[i].index !== i ||
        !stats.sections[i].path.startsWith('obt/sandboxperm/sandbox_2/sandbox_2_'))) {
    throw Error('Mismatched Relaunch Anchor chapter');
  }
  const { title, revision, artRevision, redirects, pairs } = stats;
  const visits = stats.cast.map(({ id: source, name, lines, firstLine }) => {
    const id = redirects[source] ?? source;
    const before = manifest.visits[id];
    const first = stats.sections.find(row => row.cast.some(member => member.id === source));
    if (!first || !before || !Number.isInteger(before.at) || before.at < 0 || before.at > before.chapters) {
      throw Error('Invalid Story profile insertion for ' + source);
    }
    return { id, source, name, lines, firstLine, firstPart: first.index, before };
  });
  // The Worker and browser share these compatibility offsets. Keep them on
  // the immutable pin and check them against the entire verified chapter.
  const reader = { chapter, title, revision, artRevision, redirects, pairs, visits };
  if (!isDeepStrictEqual(pin.reader, reader)) throw Error('Mismatched Story reader projection');
  const counts = { [chapter]: sections.flatMap((lines, index) => [index, storyWords(lines)]) };
  pending.set(path.join(directory, 'anchor-words.json'), JSON.stringify({ package:pin.package, revision:pin.revision, counts }) + '\n');
  pending.set(path.join(directory, 'dates.json'), JSON.stringify({ releases, manga }) + '\n');
  for (const [file, bytes] of pending) {
    if (fs.existsSync(file) && fs.readFileSync(file).equals(Buffer.from(bytes))) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
}
