import fs from 'node:fs';
import path from 'node:path';
import { OPERATOR_STORY_LANGUAGES, operatorStoryFiles, operatorStoryPath, type OfficialOperatorStorySource } from '../../lib/i18n/officialOperatorStory';

// One file per operator and official language, /operator-story/<lang>/<game id>.json, from
// arkpedia-data's data/official-operator-story.json (lib/i18n/officialOperatorStory.ts).
// scripts/content/export.mjs publishes them with the release; they are not part of the
// deployment, so a page without a release prints English. Data with no story file yet (a pin
// from before the import stage) writes none; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-operator-story.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialOperatorStorySource : null;
// Rewritten whole, so an operator the text no longer covers leaves no stale file behind.
fs.rmSync(path.join(root, 'public/operator-story'), { recursive: true, force: true });
if (!text) console.log('data/official-operator-story.json is not in this data yet: no operator story files, and operator pages print English.');
for (const lang of OPERATOR_STORY_LANGUAGES) {
  const files = operatorStoryFiles(text, lang);
  for (const [id, file] of files) {
    const destination = path.join(root, 'public', operatorStoryPath(lang, id));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, `${JSON.stringify(file)}\n`);
  }
  if (text) console.log(`Wrote ${lang} story text for ${files.size} operators to public/operator-story/${lang}/`);
}
