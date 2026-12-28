/**
 * Local-only companion to sync-story-terra.ts. Import the reviewed gallery without
 * loading its scripts or adding the study pool to the app or a content release.
 * NEXT_PUBLIC_LOCAL_TERRA_ART=1 node scripts/build/sync-terra-references.mjs /path/to/Terra-References.html [path/to/arkpedia-image-assets]
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import html from 'next/dist/compiled/node-html-parser/index.js';
import sharp from 'sharp';

assert(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1' && !process.env.CI && !process.env.ARKPEDIA_WORKER,
  'Run only for the local Terra review with NEXT_PUBLIC_LOCAL_TERRA_ART=1');
assert(process.argv[2], 'Pass the path to Terra-References.html');
const app = fileURLToPath(new URL('../../', import.meta.url));
const target = path.join(app, 'public/local-terra-v50/references');
const gallery = path.resolve(process.argv[2]);
const media = path.join(path.dirname(gallery), path.parse(gallery).name);
const assets = process.argv[3] || path.resolve(app, '../../../../arkpedia-image-assets/.claude/worktrees/story-terra-map');
const { models } = JSON.parse(fs.readFileSync(path.join(assets, 'sources/story-terra-geography.json'), 'utf8'));
const sites = JSON.parse(fs.readFileSync(path.join(app, 'lib/story/terraSites.json'), 'utf8'));
const preview = JSON.parse(fs.readFileSync(path.join(app, 'lib/story/terraPreviews.json'), 'utf8'));
const root = html.parse(fs.readFileSync(gallery, 'utf8'));
const records = JSON.parse(root.querySelector('script#gallery')?.rawText || '{}');
const hash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 20);
const cutaways = JSON.parse(fs.readFileSync(new URL('./terra-cutaways.json', import.meta.url), 'utf8'));
const planned = new Map();
const index = [];
const versions = new Map();
// Brief labels for the comparison panel. Also index the full reviewed setting.
const places = {
  'abandoned-mine': 'Lungmen outskirts',
  'crimson-castle': 'Victoria · Calais-Blason',
  'castle-of-dreams': 'Victoria · Dream scene',
  'crossing-cellar': 'Siracusa',
  'azure-dream': 'Sargon to Houei',
  'caerula-arbor': 'Southern sea',
  'joklumarkar-gate': 'Infy Icefield',
};
const names = {
  'joklumarkar-gate': 'The Stargate',
  higashi: 'Mitsukue after dark',
  sargon: 'The river at Menat-Ha’mait',
};

async function add(file, width, height, siteFile) {
  if (!versions.has(file)) {
    const bytes = fs.readFileSync(siteFile ? path.join(target, '..', siteFile) : path.join(media, file));
    if (siteFile) assert.equal(hash(bytes), preview.versions[siteFile], 'Stale miniature ' + siteFile);
    const info = await sharp(bytes).metadata();
    assert.equal(info.format, 'webp', file);
    assert(info.width > 0 && info.height > 0, file);
    if (width) assert.deepEqual([info.width, info.height], [width, height], file);
    planned.set(file, bytes);
    versions.set(file, hash(bytes));
  }
  return file + '?v=' + versions.get(file);
}

assert.equal(sites.length, 97, 'Expected the reviewed 97-site atlas');
assert.equal(root.querySelectorAll('article').length, sites.length);
assert.deepEqual(Object.keys(records).sort(), sites.map(site => site.key).sort());
assert.deepEqual(Object.keys(models).sort(), Object.keys(records).sort());
for (const { key, story } of sites) {
  const article = root.querySelector('article#' + key);
  assert(article && /^[a-z0-9-]+$/.test(key), key);
  const text = selector => article.querySelector(selector)?.text.trim() || '';
  const title = text('.story');
  const context = text('.sub');
  const gate = key === 'joklumarkar-gate';
  const original = text('h2 a');
  // The English slate names Mitsukue. Preserve Jinda as a filename/search alias.
  const name = names[key] ?? original;
  const region = places[key] ?? text('.links span');
  const caption = gate ? 'A ring of fractured stone encloses a spiral of stars. The pale shards on either side echo the ice around the Stargate.' : cutaways[key] ?? text('.notes p');
  const setting = models[key];
  assert(setting.story === story && setting.title === title && setting.setting, key);
  const terms = article.getAttribute('data-search')?.replace(original, name).replace(text('.notes p'), caption)
    .replace(' ' + text('.links span') + ' ', ' ' + region + ' ');
  assert(title && caption && original && name && region && terms?.split(' ')[1] === story, key);
  const images = [];
  const refs = records[key];
  assert(refs.length >= 3 && refs[2].file === 'models/' + key + '.webp', key);
  for (const [i, { file, name: filename, kind, credit, alt, width, height }] of refs.entries()) {
    assert(/^(art|models)\/[\w.-]+\.webp$/.test(file) && filename && credit && alt, key);
    assert(i === 2 ? kind === 'Miniature' : ['Background', 'Illustration', 'Cover'].includes(kind), key);
    // The gallery miniature and thumbnail must use the current map projection.
    const local = i === 2;
    const full = await add(file, width, height, local && 'sites/' + key + '.webp');
    const thumb = await add('thumb/' + file, local && 576, 576, local && 'sites/medium/' + key + '.webp');
    const description = i === 2 ? 'Arkpedia miniature. ' + name + '. ' + caption : alt.replace(original, name);
    images.push({ full, thumb, kind, credit, filename, alt: description, width, height });
  }
  const row = { key, story, title, name, region, context };
  index.push({ ...row, terms: terms + ' ' + setting.setting });
  planned.set(key + '.json', Buffer.from(JSON.stringify({ ...row, revision: preview.revision, caption, images })));
}
index.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
planned.set('index.json', Buffer.from(JSON.stringify({ revision: preview.revision, index })));

function write(file, bytes) {
  const output = path.join(target, file);
  if (fs.existsSync(output) && fs.readFileSync(output).equals(bytes)) return 0;
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const tmp = output + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, output);
  return 1;
}

// Validate the entire input before replacing any part of the last review.
write('.gitignore', Buffer.from('# Generated by the private Terra reference importer\n*\n'));
let changed = 0;
for (const [file, bytes] of planned) changed += write(file, bytes);
console.log(index.length, 'scenes,', versions.size, 'images including thumbnails,', changed, 'files updated for', preview.revision);
