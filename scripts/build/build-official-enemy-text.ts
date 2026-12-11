import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES } from '../../lib/i18n/officialRecordNames';
import { enemyRacesPath, enemyTextPath, officialEnemyTextFiles, type OfficialEnemyTextSource } from '../../lib/i18n/officialEnemyText';

// One file per enemy and official language, /enemy-text/<lang>/<slug>.json, and each language's
// race names, /enemy-text/<lang>.json, from arkpedia-data's data/official-enemy-text.json
// (lib/i18n/officialEnemyText.ts). scripts/content/export.mjs publishes them in the release;
// prebuild and predev write the deployment's own fail-safe copy. Data that has no text file yet (a
// pin from before the import stage) writes no enemy files and empty race files, and the enemy pages
// print English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-enemy-text.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialEnemyTextSource : null;
// Rewritten whole, so an enemy the text no longer covers leaves no stale file behind.
fs.rmSync(path.join(root, 'public/enemy-text'), { recursive: true, force: true });
if (!text) console.log('data/official-enemy-text.json is not in this data yet: no enemy text files, and the enemy pages print English.');
for (const lang of OFFICIAL_NAME_LANGUAGES) {
  const { enemies, races } = officialEnemyTextFiles(text, lang);
  fs.mkdirSync(path.join(root, 'public/enemy-text', lang), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', enemyRacesPath(lang)), `${JSON.stringify(races)}\n`);
  for (const [slug, file] of enemies) fs.writeFileSync(path.join(root, 'public', enemyTextPath(lang, slug)), `${JSON.stringify(file)}\n`);
  console.log(`Wrote ${lang} enemy text for ${enemies.size} enemies and ${Object.keys(races.races).length} races to public/enemy-text/${lang}/`);
}
