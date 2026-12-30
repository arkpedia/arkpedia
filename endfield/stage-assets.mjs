import { writeFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { tsImport } from 'tsx/esm/api';

const here = dirname(fileURLToPath(import.meta.url));
const source = process.env.ENDFIELD_ASSET_ROOT || resolve(here, '../../arkpedia-image-assets');
const read = name => JSON.parse(readFileSync(resolve(here, '../data', name), 'utf8'));
const catalogue = read('endfield-tier-list.json');
const { endfieldAlbums: albums } = await tsImport('./lib/music.ts', import.meta.url);
const reference = existsSync(resolve(here, '../data/endfield-reference.json')) ? read('endfield-reference.json') : null;
const output = resolve(here, 'public');
const { captionLocales, captionsData, searchIndex } = await tsImport('./lib/pageData.ts', import.meta.url);
const { snapshotRecords } = await tsImport('./lib/files.ts', import.meta.url);
const { oroberylIcon, previewPath, previewSlide, previewTile, rewardIcon } = await tsImport('./lib/versions.ts', import.meta.url);
const { artAt, noticeArt } = await tsImport('./lib/noticeArt.ts', import.meta.url);
const { officialArt, readCalendar } = await tsImport('./lib/calendar.ts', import.meta.url);
const calendar = readCalendar(await snapshotRecords.read('endfield-events.json'));

// Only bundle files referenced by this snapshot. Do not import the main app's public/ tree.
const files = new Set([
  '/essential-icons/Arkpedia.webp',
  ...Object.values(catalogue).filter(Array.isArray).flatMap(records => records.map(record => record.image)),
  ...(reference?.weapons ?? []).map(weapon => weapon.image),
  ...albums.map(album => `/album-covers/${album.coverFilename}`),
]);
// The static edition exposes only the gear catalogue. The operator planner
// and its potential, material and upgrade icons belong to the gated main app.
const builds = await snapshotRecords.read('endfield-builds.json');
for (const { image } of builds?.gear ?? []) files.add(image);
// Include current covers for first paint and offline use. Newer live replies
// carry an absolute R2 URL pinned by the API.
const news = await snapshotRecords.read('endfield-news.json');
for (const row of [...(news?.posts ?? []), ...(calendar?.versions ?? []).flatMap(version => [version, ...version.entries])]) {
  const cover = noticeArt(row.coverPath);
  if (!cover.startsWith('/')) continue;
  files.add(cover);
  files.add(artAt(cover, 640));
}
// Preview broadcasts can arrive before a version's key art. The homepage
// already uses the broadcast thumbnail for these unreleased versions.
const patches = await snapshotRecords.read('endfield-patches.json');
for (const { id, image, artwork } of patches?.skins ?? []) {
  if (!/^[a-z0-9_-]+$/.test(id)) continue;
  if (image === `/endfield/skins/${id}.webp` && existsSync(resolve(source, image.slice(1)))) files.add(image);
  if (artwork === `/endfield/skins/${id}-artwork.webp` && existsSync(resolve(source, artwork.slice(1)))) files.add(artwork);
}
for (const patch of [...(patches?.versions ?? []), ...(patches?.previews ?? [])]) {
  const announced = Object.values(patch.announced ?? {}).flat();
  const art = announced.map(item => previewTile(patch.version, item.image));
  if (patch.registration) art.push(oroberylIcon(patch.version));
  for (const tile of art) {
    if (previewSlide(patch.version, tile) && existsSync(resolve(source, tile.slice(1)))) files.add(tile);
  }
  const rewards = patch.rewards ?? [];
  const registration = patch.registration ? [patch.registration] : [];
  const activities = [...patch.stories, ...patch.highlights, ...(patch.program ?? [])];
  const rows = [...activities, ...activities.flatMap(item => item.rewardRows ?? []), ...rewards, ...registration];
  for (const { icon } of rows.flatMap(row => row.items ?? [])) {
    if (rewardIcon(icon) && existsSync(resolve(source, icon.slice(1)))) files.add(icon);
  }
  for (const { image } of [...announced, ...patch.stories, ...patch.highlights, ...(patch.program ?? []), ...rewards, ...registration]) {
    if (previewSlide(patch.version, image) && existsSync(resolve(source, image.slice(1)))) files.add(image);
  }
}
for (const video of patches?.videos ?? []) {
  if (!/^[\w-]{11}$/.test(video.youtubeId) || !existsSync(resolve(source, previewPath(video).slice(1)))) continue;
  files.add(previewPath(video));
  const patch = catalogue.patches.find(row => row.version === video.version);
  if (patch && !patches.versions.some(guide => guide.version === video.version) &&
      !existsSync(resolve(source, patch.image.slice(1)))) files.delete(patch.image);
}
const missing = [];
for (const path of files) {
  if ((!/^\/(?:essential-icons|endfield|album-covers)\/[^\\]+\.webp$/.test(path) && !/^\/content-art\/endfield-[a-f0-9]{64}(?:-thumb)?\.webp$/.test(path)) || path.split('/').includes('..')) {
    throw new Error(`Invalid Endfield asset path ${path}`);
  }
  if (!existsSync(resolve(source, path.slice(1)))) missing.push(path);
}
if (missing.length) {
  throw new Error(`Missing ${missing.length} required Endfield images in ${source}. Set ENDFIELD_ASSET_ROOT to the image checkout. First missing file: ${missing[0]}`);
}

// Artwork may lag new records. The media panel and the banners fall back to the portrait.
for (const { entries } of calendar?.versions ?? []) {
  for (const { cover } of entries) {
    if (cover?.startsWith('/endfield/events/') && existsSync(resolve(source, cover.slice(1)))) files.add(cover);
  }
}
// Launch narrative events predate the calendar.
for (const { cover } of patches?.operatorStories ?? []) {
  if (officialArt(cover).startsWith('/endfield/events/') && existsSync(resolve(source, cover.slice(1)))) files.add(cover);
}
for (const { id } of catalogue.operators) {
  if (!/^chr_[a-z0-9_]+$/.test(id)) throw new Error(`Invalid operator id ${id}`);
  for (const folder of ['splash', 'gacha']) {
    const path = `/endfield/${folder}/${id}.webp`;
    if (existsSync(resolve(source, path.slice(1)))) files.add(path);
  }
}
for (const { id } of catalogue.operators.flatMap(operator => operator.details.skills)) {
  if (!/^[A-Za-z0-9_]+$/.test(id)) throw new Error(`Invalid skill id ${id}`);
  const path = `/endfield/skill/${id}.webp`;
  if (existsSync(resolve(source, path.slice(1)))) files.add(path);
}
for (const [operator, profile] of Object.entries(reference?.operators ?? {})) {
  for (const art of profile.potentialArt ?? []) {
    if (!/^item_pic_\d+_(?:ex\d+_)?chr_[a-z0-9_]+$/.test(art.id) || !art.id.endsWith('_' + operator)) {
      throw new Error(`Invalid potential artwork id ${art.id}`);
    }
    const full = `/endfield/potential/${art.id}.webp`;
    if (!existsSync(resolve(source, full.slice(1)))) continue;
    files.add(full);
    const thumbnail = `/endfield/potential/thumb/${art.id}.webp`;
    if (existsSync(resolve(source, thumbnail.slice(1)))) files.add(thumbnail);
  }
}
const icons = {
  brand: ['endfield'],
  gear: ['armor', 'gloves', 'kit', 'weapon', 'essence'],
  nav: ['operators', 'weapons', 'archive', 'music', 'news', 'maps', 'versions'],
  stat: ['hp', 'atk', 'def', 'strength', 'agility', 'intellect', 'will'],
  profession: catalogue.operators.map(op => op.details.profession),
  element: catalogue.operators.map(op => op.details.element),
  weapon: (reference?.weapons ?? []).map(weapon => weapon.type),
};
for (const [kind, values] of Object.entries(icons)) {
  for (const value of new Set(values)) {
    const name = value.toLowerCase().replace(/[^a-z]/g, '');
    const path = `/endfield/icon/${kind}-${name}.webp`;
    if (existsSync(resolve(source, path.slice(1)))) files.add(path);
  }
}
// Inputs were checked above. Only prune obsolete generated images in this app's ignored output.
if (existsSync(output)) {
  for (const file of readdirSync(output, { recursive: true })) {
    const path = '/' + file.replaceAll('\\', '/');
    if (/^\/(?:endfield|album-covers|essential-icons|content-art)\/.+\.webp$/.test(path) && !files.has(path)) {
      unlinkSync(resolve(output, file));
    }
  }
}
for (const path of files) {
  const target = resolve(output, path.slice(1));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(resolve(source, path.slice(1)), target);
}
copyFileSync(resolve(here, '_headers'), resolve(output, '_headers'));
// No music catalogue: the songs play in the one Sound Archive on www since 2026-12-15 (pages/music.tsx
// hands over). A copy an earlier build staged is removed, so the site stops serving it.
rmSync(resolve(output, 'music-catalogue.json'), { force: true });
writeFileSync(resolve(output, 'endfield-search.json'), JSON.stringify(await searchIndex(snapshotRecords)));

// Optional transcripts are read only when their language pack is selected.
const captions = resolve(output, 'endfield/captions');
mkdirSync(captions, { recursive: true });
const locales = new Set();
for (const { id } of catalogue.operators) {
  for (const locale of Object.keys(captionLocales)) {
    const lines = await captionsData(snapshotRecords, { id, locale });
    if (!lines) continue;
    const name = `${id}-${locale}.json`;
    locales.add(name);
    writeFileSync(resolve(captions, name), JSON.stringify(lines));
  }
}
for (const name of readdirSync(captions)) {
  if (/^chr_[a-z0-9_]+-(cn|jp|kr)\.json$/.test(name) && !locales.has(name)) unlinkSync(resolve(captions, name));
}
console.log(`Staged ${files.size} Endfield site images.`);
const short = catalogue.operators.filter(({ id }) => !files.has(`/endfield/gacha/${id}.webp`)).length;
if (short) console.warn(`${short} of ${catalogue.operators.length} operators have no tall portrait in this image checkout; their cards show the roster portrait. The images pin in endfield/inputs.json may be older than the art.`);
