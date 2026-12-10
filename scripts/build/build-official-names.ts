import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES, officialNameSlice, officialNamesPath, officialRecordsPath, officialRecordsSlice, type OfficialNamesSource, type SiteOutfit } from '../../lib/i18n/officialRecordNames';
import type { RegionalSchedules } from '../../lib/time/regional';

// Two files per official language, /official-names-<lang>.json and the enemies' and stages'
// /official-names-<lang>-records.json, from arkpedia-data's
// data/official-names.json (lib/i18n/officialRecordNames.ts). scripts/content/export.mjs
// publishes them in the release; prebuild and predev write the deployment's own fail-safe copy.
// Data that has no names file yet (a pin from before the import stage) writes empty files, and
// the site prints English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-names.json');
const names = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialNamesSource : null;
if (!names) console.log('data/official-names.json is not in this data yet: the official names files are empty, and the site prints English.');
// The site's own outfit records key the names by "Model / Outfit"; names without them would miss
// every outfit whose site name differs from the client's, so their absence fails the build.
const skinsFile = path.join(root, 'data/skins.json');
if (names && !fs.existsSync(skinsFile)) throw new Error('data/official-names.json needs data/skins.json beside it');
const siteOutfits = names ? JSON.parse(fs.readFileSync(skinsFile, 'utf8')) as SiteOutfit[] : [];
if (!Array.isArray(siteOutfits)) throw new Error('data/skins.json is not a list of outfits');
// Event and banner names come from the regional table; data without one has none.
const regionalFile = path.join(root, 'data/regional-schedules.json');
const regional = fs.existsSync(regionalFile) ? JSON.parse(fs.readFileSync(regionalFile, 'utf8')) as RegionalSchedules : null;
if (regional && (typeof regional !== 'object' || typeof regional.servers !== 'object')) throw new Error('data/regional-schedules.json has no servers');
for (const lang of OFFICIAL_NAME_LANGUAGES) {
  const slice = officialNameSlice(names, lang, siteOutfits, regional);
  const destination = path.join(root, 'public', officialNamesPath(lang));
  fs.writeFileSync(destination, `${JSON.stringify(slice)}\n`);
  console.log(`Wrote ${lang} official names (${Object.keys(slice.operators).length} operators, ${Object.keys(slice.outfits).length} outfits, ${Object.keys(slice.branches).length} branches, ${Object.keys(slice.items ?? {}).length} materials, ${Object.keys(slice.events ?? {}).length} events, ${Object.keys(slice.banners ?? {}).length} banners) to ${destination}`);
  const records = officialRecordsSlice(names, lang);
  const recordsDestination = path.join(root, 'public', officialRecordsPath(lang));
  fs.writeFileSync(recordsDestination, `${JSON.stringify(records)}\n`);
  console.log(`Wrote ${lang} enemy and stage names (${Object.keys(records.enemies).length} enemies, ${Object.keys(records.stages).length} stages) to ${recordsDestination}`);
}
