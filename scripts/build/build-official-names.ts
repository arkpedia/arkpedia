import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES, officialNameSlice, officialNamesPath, type OfficialNamesSource } from '../../lib/i18n/officialRecordNames';

// One file per official language, /official-names-<lang>.json, from arkpedia-data's
// data/official-names.json (lib/i18n/officialRecordNames.ts). scripts/content/export.mjs
// publishes them in the release; prebuild and predev write the deployment's own fail-safe copy.
// Data that has no names file yet (a pin from before the import stage) writes empty files, and
// the site prints English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-names.json');
const names = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialNamesSource : null;
if (!names) console.log('data/official-names.json is not in this data yet: the official names files are empty, and the site prints English.');
for (const lang of OFFICIAL_NAME_LANGUAGES) {
  const slice = officialNameSlice(names, lang);
  const destination = path.join(root, 'public', officialNamesPath(lang));
  fs.writeFileSync(destination, `${JSON.stringify(slice)}\n`);
  console.log(`Wrote ${lang} official names (${Object.keys(slice.operators).length} operators, ${Object.keys(slice.outfits).length} outfits, ${Object.keys(slice.branches).length} branches) to ${destination}`);
}
