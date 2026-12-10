import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES } from '../../lib/i18n/officialRecordNames';
import { officialEnemyTextPath, officialEnemyTextSlice, type OfficialEnemyTextSource } from '../../lib/i18n/officialEnemyText';

// One file per official language, /official-enemy-text-<lang>.json, from arkpedia-data's
// data/official-enemy-text.json (lib/i18n/officialEnemyText.ts). scripts/content/export.mjs
// publishes them in the release; prebuild and predev write the deployment's own fail-safe copy.
// Data that has no text file yet (a pin from before the import stage) writes empty files, and the
// enemy pages print English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-enemy-text.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialEnemyTextSource : null;
if (!text) console.log('data/official-enemy-text.json is not in this data yet: the official enemy text files are empty, and the enemy pages print English.');
for (const lang of OFFICIAL_NAME_LANGUAGES) {
  const slice = officialEnemyTextSlice(text, lang);
  const destination = path.join(root, 'public', officialEnemyTextPath(lang));
  fs.writeFileSync(destination, `${JSON.stringify(slice)}\n`);
  console.log(`Wrote ${lang} enemy text (${Object.keys(slice.enemies).length} enemies, ${Object.keys(slice.races).length} races) to ${destination}`);
}
