#!/usr/bin/env node
/**
 * Copies the tables lib/content/shippedTable.ts names from data/ to public/_tables/, so the
 * Worker reads them from its static files (ASSETS) rather than compiling them into handler.mjs.
 * Also copies the AI translations the app ships (SHIPPED_FOLDERS) beside them, for the same
 * reason: they grow with every area put on the text layer. Run by generate:public (predev,
 * prebuild). Every folder written here is ignored by git.
 */
import fs from 'node:fs';
import path from 'node:path';

export const SHIPPED = ['event-rewards.json','event-stores.json','event-videos.json','regional-schedules.json','community-operator-catalogue.json','community-stage-catalogue.json','community-poll-catalogue.json','account-catalogue.json','tier-list-catalogue.json','pull-sources.json','pull-first-clears.json','headhunting_banners.json','operator-translations.json','combat-keywords.json','combat-keyword-supplement.json','base-skill-glossary.json','color-palettes.json','game-terms.json','permanent-rewards.json','free-rewards.json','dps-enemy-presets.json','story-map.json','story-chapters.json','story-library.json'];

/** Tables a data pin may predate: shipped when data/ holds them. */
export const OPTIONAL = new Set(['game-terms.json']);

/** The guides' AI drafts (lib/i18n/guideDraftPacks.ts), read the same way: public/_guide-drafts/. */
export const GUIDE_DRAFTS = 'lib/i18n/guide-drafts';
/** The site text's AI translations (lib/i18n/starterPacks.ts): public/_starter-packs/. */
export const STARTER_PACKS = 'lib/i18n/starter';
/** The written records' AI drafts (lib/i18n/starterPacks.ts, recordDrafts): public/_record-drafts/. */
export const RECORD_DRAFTS = 'lib/i18n/record-drafts';
/** Each source folder of JSON files and the folder of public/ it is served from. */
export const SHIPPED_FOLDERS = { [GUIDE_DRAFTS]: '_guide-drafts', [STARTER_PACKS]: '_starter-packs', [RECORD_DRAFTS]: '_record-drafts' };

export function shipTables(root = process.cwd()) {
  const out = path.join(root, 'public/_tables');
  fs.mkdirSync(out, { recursive: true });
  const shippedTables = [];
  for (const file of SHIPPED) {
    // The glossary is read where it exists and is null before the data's stage (a pin from
    // before 2026-12-08, lib/i18n/gameTerms.ts): absent, it is not shipped.
    if (OPTIONAL.has(file) && !fs.existsSync(path.join(root, 'data', file))) continue;
    shippedTables.push(file);
    const bytes = fs.readFileSync(path.join(root, 'data', file));
    JSON.parse(bytes);
    fs.writeFileSync(path.join(out, file), bytes);
  }
  const shipped = shippedTables.map(file => `public/_tables/${file}`);
  for (const [source, served] of Object.entries(SHIPPED_FOLDERS)) {
    const target = path.join(root, 'public', served);
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });
    for (const file of fs.readdirSync(path.join(root, source)).filter(name => name.endsWith('.json')).sort()) {
      const bytes = fs.readFileSync(path.join(root, source, file));
      JSON.parse(bytes);
      fs.writeFileSync(path.join(target, file), bytes);
      shipped.push(`public/${served}/${file}`);
    }
  }
  // The hidden IS planner loads one season at a time. Keep the paired snapshots out
  // of the Worker bundle and do not carry old files across a change of data pin.
  const planner = 'is-planner';
  const target = path.join(out, planner);
  fs.rmSync(target, { recursive: true, force: true });
  const folder = path.join(root, 'data', planner);
  // Every season with data, not a fixed range: a new theme needs only its records.
  const seasons = fs.existsSync(folder)
    ? fs.readdirSync(folder).map(name => /^stages-(\d+)\.json$/.exec(name)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b)
    : [];
  for (const season of seasons) {
    const files = [`stages-${season}.json`, `runs-${season}.json`];
    if (!files.every(file => fs.existsSync(path.join(folder, file)))) continue;
    const guide = `guide-${season}.json`;
    if (fs.existsSync(path.join(folder, guide))) files.push(guide);
    fs.mkdirSync(target, { recursive: true });
    for (const file of files) {
      const bytes = fs.readFileSync(path.join(folder, file));
      if (JSON.parse(bytes).season !== season) throw new Error(`Wrong season for ${file}`);
      fs.writeFileSync(path.join(target, file), bytes);
      shipped.push(`public/_tables/${planner}/${file}`);
    }
  }
  // Standalone references, independent of the paired playable seasons.
  for (const name of ['themes.json', 'theme-1.json']) {
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    JSON.parse(bytes);
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, name), bytes);
    shipped.push(`public/_tables/${planner}/${name}`);
  }
  return shipped;
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  console.log(`Shipped ${shipTables().join(', ')}`);
}
