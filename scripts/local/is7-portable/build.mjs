// See docs/development/is7-windows-handoff.md for the two sparse source checkouts.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defaultOutput, iconFile, root, table } from './sources.mjs';
import sharp from 'sharp';
import { build } from 'esbuild';
import { parts } from './parts.mjs';
import { operatorIndex } from './operators.mjs';

const output = resolve(process.argv[2] ?? defaultOutput);
const read = path => readFileSync(resolve(root, path), 'utf8');
const { nodes, encounters, bosses, beginner, floor2, floorLayouts, floorLayoutSource, season } = table('guide-7.json');
const run = table('runs-7.json');
const squads = run.squads.map(({ id, name, description }) => ({ id, name, description }));
const operations = table('stages-7.json').stages.map(({ id, name, floors, kind, variants }) => ({
  id, name, floors, kind, description: variants[0]?.description,
  threats: [...new Set(variants.flatMap(v => v.enemies.filter(e => e.rank === 'Boss').map(e => e.name)))],
}));
for (const scene of encounters) {
  if (!scene.art) continue;
  const thumb = await sharp(iconFile(scene.art)).resize(240, 135).webp({ quality: 65 }).toBuffer();
  scene.art = 'data:image/webp;base64,' + thumb.toString('base64');
}
if (season !== 7 || run.season !== season || !floor2?.layouts.length || !floor2.source.license ||
    !floor2.source.notice || !floor2.source.url.startsWith('https://github.com/')) throw Error('Missing IS7 data or attribution');
const boards = [1, 2, 3, 4, 5, 6].map(floor => floor === 2 ? floor2.layouts : floorLayouts?.[floor]);
if (!boards.every(rows => Array.isArray(rows) && rows.length) || boards.flat().length !== 44 ||
    !floorLayoutSource?.credit || !floorLayoutSource.url.startsWith('https://github.com/') ||
    !floorLayoutSource.observationsUrl.startsWith('https://github.com/')) throw Error('Incomplete IS7 floors or attribution');
for (const row of [...nodes, ...floor2.artifacts, ...parts]) {
  if (!row.icon) continue;
  const image = readFileSync(iconFile(row.icon));
  if (image.toString('ascii', 8, 12) !== 'WEBP') throw Error('Missing WebP for ' + row.id);
  row.icon = 'data:image/webp;base64,' + image.toString('base64');
}
// Several variants share an icon. Ship each local WebP only once and keep
// the individual collectible IDs for the ending checklist.
const icons = {};
const artifacts = run.artifacts.map(({ id, name, icon, description }) => {
  if (!/^\/content-art\/integrated-strategies\/itempic\/[\w-]+\.webp$/.test(icon)) throw Error('Unexpected collectible icon');
  if (!icons[icon]) {
    const image = readFileSync(iconFile(icon));
    if (image.toString('ascii', 8, 12) !== 'WEBP') throw Error('Missing WebP for ' + id);
    icons[icon] = 'data:image/webp;base64,' + image.toString('base64');
  }
  return { id, name, icon, description };
});
if (new Set(artifacts.map(item => item.id)).size !== 272) throw Error('Incomplete IS7 inventory');
const endings = run.endings.map(({ id, name, steps, stepKeys, stepItems, source }) => ({ id, name, steps, stepKeys, stepItems, source }));
const packages = ['react', 'react-dom', 'scheduler', '@fontsource-variable/inter', '@fontsource-variable/jetbrains-mono', '@fontsource/rajdhani'];
const licenses = packages.map(pkg => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE')).join('\n');
const operators = await operatorIndex();
const data = JSON.stringify({ guide: { season, nodes, encounters, bosses: bosses.map(({ stageId, endingId, tip }) => ({ stageId, endingId, tip })), beginner, floor2, floorLayouts, floorLayoutSource }, endings, artifacts, icons, licenses, operators, parts, squads, operations })
  .replaceAll('<', '\\u003c');

const { outputFiles } = await build({
  absWorkingDir: root, entryPoints: ['scripts/local/is7-portable/main.tsx'],
  bundle: true, minify: true, write: false, outfile: 'portable.js', target: 'chrome110',
  define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'inline',
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
  // Icons have already been resolved above. Never run Next's CDN loader or retries.
  plugins: [{
    name: 'inline-images',
    setup(builder) {
      builder.onResolve({ filter: /^@\/components\/content\/ContentImage$/ }, args => ({ path: args.path, namespace: 'local' }));
      builder.onLoad({ filter: /.*/, namespace: 'local' }, () => ({ contents: "export const ContentImg = 'img'" }));
    },
  }],
});
const js = outputFiles.find(file => file.path.endsWith('.js')).text;
const css = outputFiles.find(file => file.path.endsWith('.css')).text;
if (/<\/script/i.test(js) || /<\/style/i.test(css) || outputFiles.length !== 2) throw Error('Unexpected embedded markup or asset');
const hash = createHash('sha256').update(js).digest('base64');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src blob:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IS7 · Floor maps | Arkpedia offline v5</title>
<style>${css}</style></head>
<body><div id="root"><noscript>Open this file in Chrome or Edge with JavaScript enabled.</noscript></div>
<script type="application/json" id="data">${data}</script>
<script>${js}</script></body></html>`;
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, html);
console.log(output, Buffer.byteLength(html), 'bytes', createHash('sha256').update(html).digest('hex'));
