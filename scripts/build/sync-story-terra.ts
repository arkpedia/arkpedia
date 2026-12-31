/**
 * Local Terra art review. Run in the app worktree after a terrain bake:
 *   node --import tsx scripts/build/sync-story-terra.ts [path/to/arkpedia-image-assets]
 * The --ready-only option skips local models with a missing tier. Use
 * --wave=seventh to match a completed set of measurements during a bake.
 * For V50 run build_story_terrain.cjs --measure .scratch/v50-sites.json
 * in the asset repo first. Use --models=/path/to/local-terra-v50 for
 * the matching orbit models and projected motion crops.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { bundledStoryLibrary, bundledStoryMap } from '../../lib/story/storyMapData';
import { TERRA_FALLBACK_ROOT, TERRA_REVIEW_ROOT } from '../../lib/story/terraReview';
import { requiresMapBacking, unpackMapMotion } from '../../lib/story/terraMotion';
import { unpackModel } from '../../lib/story/terraOrbit';
import { buildTerraGraph } from '../../lib/story/terraGraph';
import { planLabels, type Outline } from './plan-story-terra';
import { terraYaw, TERRA_YAW, TERRA_EFFECTS, TERRA_LIBRARY_PLACES, type TerraSite } from '../../lib/story/terraAtlas';

const args = process.argv.slice(2);
const partial = args.includes('--ready-only');
const wave = args.find(arg => arg.startsWith('--wave='))?.split('=')[1];
assert(!wave || /^[a-z0-9-]+$/.test(wave), 'Invalid wave name');
const assets = path.resolve(args.find(arg => !arg.startsWith('--')) ??
  '../../../../arkpedia-image-assets/.claude/worktrees/story-terra-map');
const target = wave ? 'public/local-terra-v11' : 'public' + TERRA_REVIEW_ROOT;
const models = args.find(arg => arg.startsWith('--models='))?.slice('--models='.length) ?? target;
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(assets, file), 'utf8'));
const snapshot = `.scratch/v10-${wave}-source.json`;
interface LocalGrid { columns: number; rows: number; tilePixels: number; tileSpan: number; keys: string[] }
interface Kinematics {
  train: { key: string; distance: number };
  gear: { key: string; mapPivot: number[]; orbitPivot: number[] };
}
const source: { landmarks: { key: string; story: string; x: number; y: number; localOnly?: boolean; tileSpan?: number; scale: number; mapFit?: number; yaw: number }[];
  render: { mapYaw: number; mapScale: number; kinematics: Kinematics; atlasViewBox: number[]; localGrid?: LocalGrid }; outputs: string[] } = read(wave && fs.existsSync(path.join(assets, snapshot)) ? snapshot : 'sources/story-terra.json');
const measurements: TerraSite[] = read(wave ? `.scratch/v10-${wave}-sites.json` : '.scratch/v50-sites.json');
const metrics: Outline[] = read(wave ? `.scratch/v10-${wave}-metrics.json` : '.scratch/v50-sites-metrics.json');
const graph = buildTerraGraph(bundledStoryMap());
const stories = new Set(graph.nodes.map(node => node.link?.story));
const extra = new Set(bundledStoryLibrary().filter(entry => Object.hasOwn(TERRA_LIBRARY_PLACES, entry.id)).map(entry => entry.id));
const keys = new Set<string>(), seen = new Set<string>();
const ready: TerraSite[] = [], pending: string[] = [];
const files = new Map<string, Buffer>();
const occupied = new Map<string, string>();
const versions: Record<string, string> = {};
const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex').slice(0, 20);

async function image(file: string, width: number, height: number) {
  assert(source.outputs.includes('story-map/' + file), 'Undeclared output ' + file);
  const bytes = fs.readFileSync(path.join(assets, 'story-map', file));
  const info = await sharp(bytes).metadata();
  assert.deepEqual([info.format, info.width, info.height], ['webp', width, height], file);
  versions[file] = digest(bytes);
  files.set(path.join(target, file), bytes);
}

function registerModel(site: TerraSite, { hull }: Outline) {
  const { key, size, x, y, ground } = site;
  assert(ground && Number.isFinite(ground.z), 'Missing ground elevation for ' + key);
  // Validate the actual pieces of the floor. On a six-wide row the origin
  // lies on a seam, so checking only the origin against the lattice is wrong.
  const rows = new Map<number, number[]>();
  const corners = [[0, -6.5], [7.5, -3.25], [7.5, 3.25], [0, 6.5], [-7.5, 3.25], [-7.5, -3.25]];
  let sumX = 0, sumY = 0;
  for (const [cx, cy, cz] of ground.cells) {
    const logical = terraYaw(cx, cy, true);
    const row = Math.round(logical.y / 9.75);
    const col = Math.round(logical.x / 15 - (row % 2) / 2);
    assert(Math.abs(logical.y - row * 9.75) < 1e-6 &&
      Math.abs(logical.x - (col + (row % 2) / 2) * 15) < 1e-6 && Number.isFinite(cz), 'Off-grid tile at ' + key);
    const cell = col + ':' + row;
    assert(!occupied.has(cell), key + ' shares a tile with ' + occupied.get(cell));
    occupied.set(cell, key);
    rows.set(row, [...(rows.get(row) ?? []), col * 15]);
    sumX += cx;
    sumY += cy;
    for (const [u, v] of corners) {
      const corner = terraYaw(logical.x + u, logical.y + v);
      const px = corner.x, py = corner.y + 7 - cz;
      assert(Math.abs(px - x) < size / 2 && Math.abs(py - y) < size / 2, 'Clipped support tile at ' + key);
      assert(hull.every((a, i): boolean => {
        const b = hull[(i + 1) % hull.length];
        return (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x) >= -1e-6;
      }), 'Tile corner outside the projected silhouette of ' + key);
    }
  }
  const footprint = site.localOnly ? [2, 3, 2] : [3, 5, 6, 5, 3];
  assert.equal(rows.size, footprint.length, key);
  const first = Math.min(...rows.keys());
  footprint.forEach((count, i) => {
    const row = rows.get(first + i)?.sort((a, b) => a - b);
    assert(row && row.length === count && row.every((v, j) => v === row[0] + 15 * j), 'Invalid row at ' + key);
  });
  assert(Math.hypot(sumX / ground.cells.length - ground.x, sumY / ground.cells.length - ground.y) < 1e-6, 'Uncentred base at ' + key);
  const readModel = (folder: string) => {
    const file = folder + '/' + key + '.bin';
    const bytes = fs.readFileSync(path.join(models, file));
    files.set(path.join(target, file), bytes);
    versions[file] = digest(bytes);
    return new Uint8Array(bytes).buffer;
  };
  const crop = unpackMapMotion(readModel('map-motion-v17'), size);
  const lens = unpackModel(readModel('models3d-v16'));
  const map = unpackModel(crop.mesh);
  assert.equal(map.fps, lens.fps, key);
  assert.equal(map.part?.rate, lens.part?.rate, key);
  assert.equal(map.part?.amplitude, lens.part?.amplitude, key);
  for (const effect of ['train', 'gear'] as const) {
    const expected = source.render.kinematics[effect].key === key;
    assert.equal(map.effects.includes(effect), expected, key);
    assert.equal(lens.effects.includes(effect), expected, key);
    if (expected && effect === 'train') {
      for (const mesh of [map, lens]) assert(mesh.stacks.length === 1 && mesh.stacks[0].steam, 'Expected a single engine vent');
    }
  }
  assert.equal(requiresMapBacking(map.effects), !!crop.backing, key);
  // Reproject the mesh origin. The camera target can be many hexes above
  // the foot of a tall building, and must never be used for registration.
  const [dx, dy] = crop.projection;
  const u = x - size / 2 + crop.left + crop.width * (dx + 1) / 2;
  const v = y - size / 2 + crop.top + crop.height * (1 - dy) / 2;
  assert(Math.abs(u - ground.x) < .002 && Math.abs(v - (ground.y + 7 - ground.z)) < .002,
    'Stale motion or ground projection for ' + key);
}

function writeChanged(file: string, bytes: Buffer) {
  if (fs.existsSync(file) && bytes.equals(fs.readFileSync(file))) return 0;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(next, bytes);
  fs.renameSync(next, file);
  return 1;
}

// Precompute both coordinate frames. The map has its own foundation,
// projection and spacing, while the orbit keeps the authored model yaw.
function motionFrames() {
  const { train, gear } = source.render.kinematics;
  const rail = source.landmarks.find(site => site.key === train.key);
  const wheel = source.landmarks.find(site => site.key === gear.key);
  assert(rail && wheel && train.distance > 0 && train.distance < 20);
  const frame = (map: boolean) => {
    const scale = map ? source.render.mapScale * (rail.mapFit ?? 1) : 1;
    const yaw = map ? source.render.mapYaw : rail.yaw;
    const axis = map ? source.render.mapYaw : wheel.yaw;
    const distance = train.distance * rail.scale * scale;
    const pivot = map ? gear.mapPivot : gear.orbitPivot;
    const travel = [Math.cos(yaw) * distance, Math.sin(yaw) * distance];
    const axle = [-Math.sin(axis), Math.cos(axis), 0];
    assert(pivot.length === 3 && [...pivot, ...travel, ...axle].every(Number.isFinite));
    return { travel, axle, pivot };
  };
  return { map: frame(true), orbit: frame(false) };
}

async function sync() {
  assert.deepEqual(source.render.atlasViewBox, [0, -400, 1200, 1600]);
  if (!wave) assert.equal(source.render.mapYaw, TERRA_YAW, 'Mismatched map yaw');
  await image('terra.webp', 3000, 4000);
  await image('terra-small.webp', 1800, 2400);
  if (!wave) {
    // An independent backup URL must still show the current orientation and relief.
    const backup = 'public' + TERRA_FALLBACK_ROOT;
    files.set(path.join(backup, '.gitignore'), Buffer.from('# Local artwork only\n*\n'));
    for (const file of ['terra.webp', 'terra-small.webp']) {
      files.set(path.join(backup, file), files.get(path.join(target, file))!);
    }
  }
  const grid = source.render.localGrid;
  assert.equal(source.outputs.includes('story-map/terra-local.webp'), !!grid, 'Missing local sprite metadata or output');
  if (grid) {
    const sites = measurements.filter(site => site.localOnly);
    assert.deepEqual([grid.columns, grid.rows, grid.tilePixels, grid.tileSpan], [8, Math.ceil(sites.length / 8), 192, 64]);
    assert.deepEqual(grid.keys, sites.map(site => site.key), 'Local sprite order');
    assert(sites.every(site => site.size === grid.tileSpan), 'Local sprite projection');
    await image('terra-local.webp', grid.columns * grid.tilePixels, grid.rows * grid.tilePixels);
  }
  for (let col = 0; col < 6; col++) for (let row = 0; row < 5; row++) {
    await image(`terrain/${col}-${row}.webp`, 1040, 1040);
  }
  for (const site of measurements) {
    const { key, story, localOnly, focus, x, y, size, effects } = site;
    const record = source.landmarks.find(item => item.key === key);
    assert(record && /^[a-z0-9-]+$/.test(key) && key !== 'yan' && !keys.has(key), key);
    assert((stories.has(story) || (localOnly && extra.has(story))) && !seen.has(story), story);
    keys.add(key);
    seen.add(story);
    assert.deepEqual([story, localOnly, size], [record.story, !!record.localOnly, record.tileSpan ?? 96], key);
    // Empty corners of the circular reticle can extend beyond a square
    // crop. Every visible point must still fit both the crop and reticle.
    assert(focus.radius > 0 && Math.abs(focus.x - x) < size / 2 && Math.abs(focus.y - y) < size / 2, key);
    for (const effect of effects) {
      assert(TERRA_EFFECTS.includes(effect.kind), key);
      assert(/^#[a-f0-9]{6}$/i.test(effect.color) && Number.isFinite(effect.angle), key);
      assert(effect.width > 0 && effect.height > 0 && Math.max(Math.abs(x - effect.x), Math.abs(y - effect.y)) < size / 2, key);
    }
    const full = 'sites/' + key + '.webp', medium = 'sites/medium/' + key + '.webp';
    if (partial && localOnly && [full, medium].some(file => !fs.existsSync(path.join(assets, 'story-map', file)))) {
      pending.push(key);
      continue;
    }
    await image(full, 1152, 1152);
    await image(medium, 576, 576);
    const metric = metrics.find(m => m.key === key);
    assert(metric && metric.hull.length > 2 && metric.hull.every(p =>
      Math.abs(p.x - x) < size / 2 && Math.abs(p.y - y) < size / 2 &&
      Math.hypot(p.x - focus.x, p.y - focus.y) <= focus.radius + .01),
      'Missing or stale projection hull for ' + key);
    if (!wave) {
      const origin = terraYaw(record.x, record.y);
      assert(site.ground && Math.hypot(site.ground.x - origin.x, site.ground.y - origin.y) < 1e-6, key);
      registerModel(site, metric);
    }
    // Keep exact hull coordinates. Rounding adjacent points on a straight
    // edge can fold it inward and break convex hit testing at the corners.
    const outline: [number, number][] = metric.hull.map(p => [p.x, p.y]);
    ready.push({ key, story, localOnly, x, y, size, ground: site.ground, focus, bounds: metric.bounds, outline, effects });
  }
  for (const item of source.landmarks) {
    if (keys.has(item.key)) continue;
    assert(partial && item.localOnly, 'Missing measurement for ' + item.key);
    pending.push(item.key);
  }
  if (!wave) files.set(path.join(target, '.gitignore'), Buffer.from('# Local artwork only\n*\n'));
  // Publish the index last so a failed validation leaves the prior review intact.
  const index = '[\n' + ready.map(site => '  ' + JSON.stringify(site)).join(',\n') + '\n]\n';
  const previews = { ...planLabels(ready, metrics), localGrid: grid, kinematics: wave ? undefined : motionFrames(), versions, revision: digest(index + JSON.stringify(versions)) };
  files.set('lib/story/terraPreviews.json', Buffer.from(JSON.stringify(previews, null, 2)
    .replace(/\[\s*([\d,\s]+)\]/g, (_, values) => '[' + values.replace(/\s+/g, '') + ']') + '\n'));
  files.set('lib/story/terraSites.json', Buffer.from(index));
  let changed = 0;
  for (const [file, bytes] of files) changed += writeChanged(file, bytes);
  console.log(ready.length, 'sites including', ready.filter(site => site.localOnly).length, 'local previews,',
    files.size - 2, 'assets,', changed, 'files updated.');
  if (pending.length) console.log('Waiting for artwork:', pending.join(', '));
}

sync().catch(error => { console.error(error); process.exitCode = 1; });
