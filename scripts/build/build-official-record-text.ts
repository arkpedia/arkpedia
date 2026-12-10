import fs from 'node:fs';
import path from 'node:path';
import { RECORD_TEXT_LANGUAGES, recordTextFiles, recordTextPath, type OfficialRecordTextSource } from '../../lib/i18n/officialRecordText';

// One file per operator and official language, /record-text/<lang>/<game id>.json, from
// arkpedia-data's data/official-record-text.json (lib/i18n/officialRecordText.ts).
// scripts/content/export.mjs publishes them with the release; they are not part of the
// deployment, so a page without a release prints English. Data with no text file yet (a pin
// from before the import stage) writes none; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-record-text.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialRecordTextSource : null;
// Rewritten whole, so an operator the text no longer covers leaves no stale file behind.
fs.rmSync(path.join(root, 'public/record-text'), { recursive: true, force: true });
if (!text) console.log('data/official-record-text.json is not in this data yet: no record text files, and operator pages print English.');
for (const lang of RECORD_TEXT_LANGUAGES) {
  const files = recordTextFiles(text, lang);
  for (const [id, file] of files) {
    const destination = path.join(root, 'public', recordTextPath(lang, id));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, `${JSON.stringify(file)}\n`);
  }
  if (text) console.log(`Wrote ${lang} record text for ${files.size} operators to public/record-text/${lang}/`);
}
