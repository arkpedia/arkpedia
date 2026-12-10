import fs from 'node:fs';
import path from 'node:path';
import { SKIN_TEXT_LANGUAGES, officialSkinTextPath, officialSkinTextSlice, type OfficialSkinTextSource } from '../../lib/i18n/officialSkinText';

// One file per official language, /official-skin-text-<lang>.json, from arkpedia-data's
// data/official-skin-text.json (lib/i18n/officialSkinText.ts). scripts/content/export.mjs
// publishes them in the release; prebuild and predev write the deployment's own fail-safe copy.
// Data that has no such file yet (a pin from before the import stage) writes empty files, and
// the site prints English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-skin-text.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialSkinTextSource : null;
if (!text) console.log('data/official-skin-text.json is not in this data yet: the official outfit text files are empty, and the site prints English.');
for (const lang of SKIN_TEXT_LANGUAGES) {
  const slice = officialSkinTextSlice(text, lang);
  const destination = path.join(root, 'public', officialSkinTextPath(lang));
  fs.writeFileSync(destination, `${JSON.stringify(slice)}\n`);
  console.log(`Wrote ${lang} official outfit text (${Object.keys(slice.outfits).length} outfits, ${Object.keys(slice.series).length} series) to ${destination}`);
}
