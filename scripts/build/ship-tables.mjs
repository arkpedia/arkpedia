#!/usr/bin/env node
/**
 * Copies the tables lib/content/shippedTable.ts names from data/ to public/_tables/, so the
 * Worker reads them from its static files (ASSETS) rather than compiling them into handler.mjs.
 * Also copies the guides' AI drafts to public/_guide-drafts/. Run by generate:public (predev,
 * prebuild). Both folders are ignored by git.
 */
import fs from 'node:fs';
import path from 'node:path';

export const SHIPPED = ['event-rewards.json','event-stores.json','event-videos.json','regional-schedules.json','community-operator-catalogue.json','community-stage-catalogue.json','community-poll-catalogue.json','account-catalogue.json','tier-list-catalogue.json','pull-sources.json','pull-first-clears.json','headhunting_banners.json','operator-translations.json','combat-keywords.json','base-skill-glossary.json','color-palettes.json'];

/** The guides' AI drafts (lib/i18n/guideDraftPacks.ts), read the same way: public/_guide-drafts/. */
export const GUIDE_DRAFTS = 'lib/i18n/guide-drafts';

export function shipTables(root = process.cwd()) {
  const out = path.join(root, 'public/_tables');
  fs.mkdirSync(out, { recursive: true });
  for (const file of SHIPPED) {
    const bytes = fs.readFileSync(path.join(root, 'data', file));
    JSON.parse(bytes);
    fs.writeFileSync(path.join(out, file), bytes);
  }
  const drafts = path.join(root, 'public/_guide-drafts');
  fs.rmSync(drafts, { recursive: true, force: true });
  fs.mkdirSync(drafts, { recursive: true });
  const draftFiles = fs.readdirSync(path.join(root, GUIDE_DRAFTS)).filter(file => file.endsWith('.json')).sort();
  for (const file of draftFiles) {
    const bytes = fs.readFileSync(path.join(root, GUIDE_DRAFTS, file));
    JSON.parse(bytes);
    fs.writeFileSync(path.join(drafts, file), bytes);
  }
  return [...SHIPPED.map(file => `public/_tables/${file}`), ...draftFiles.map(file => `public/_guide-drafts/${file}`)];
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  console.log(`Shipped ${shipTables().join(', ')}`);
}
