import fs from 'node:fs';
import path from 'node:path';
import { STAGE_TEXT_LANGUAGES, officialStageTextPath, officialStageTextSlice, stageDescriptionFiles, stageDescriptionsPath, type OfficialStageTextSource } from '../../lib/i18n/officialStageText';

// Per official language, /official-stage-text-<lang>.json (chapter, event and mode names,
// storyline headings, map tiles, devices) and one /stage-text/<lang>/<content id>.json per
// content with its stages' descriptions, from arkpedia-data's data/official-stage-text.json
// (lib/i18n/officialStageText.ts). scripts/content/export.mjs publishes them in the release;
// prebuild and predev write the deployment's own fail-safe copy. Data that has no text file yet
// (a pin from before the import stage) writes empty names files and no descriptions, and the
// stage pages print English; a file of another shape fails the build.
const root = process.cwd();
const source = path.join(root, 'data/official-stage-text.json');
const text = fs.existsSync(source) ? JSON.parse(fs.readFileSync(source, 'utf8')) as OfficialStageTextSource : null;
if (!text) console.log('data/official-stage-text.json is not in this data yet: the stage text files are empty, and the stage pages print English.');
// The content each stage belongs to, which files its description. The records are the site's.
const stagesDir = path.join(root, 'data/stages');
if (text && !fs.existsSync(stagesDir)) throw new Error('data/official-stage-text.json needs data/stages/ beside it');
const stages = text ? fs.readdirSync(stagesDir).filter(file => file.endsWith('.json')).map(file => {
  const record = JSON.parse(fs.readFileSync(path.join(stagesDir, file), 'utf8')) as { slug?: string; content?: { id?: string } | null };
  return { slug: String(record.slug ?? ''), contentId: record.content?.id ?? null };
}) : [];
// Rewritten whole, so a content the text no longer covers leaves no stale file behind.
fs.rmSync(path.join(root, 'public/stage-text'), { recursive: true, force: true });
for (const lang of STAGE_TEXT_LANGUAGES) {
  const files = stageDescriptionFiles(text, lang, stages);
  // Which contents have a descriptions file, so a stage page asks only for one that exists.
  const slice = { ...officialStageTextSlice(text, lang), described: [...files.keys()].sort() };
  const destination = path.join(root, 'public', officialStageTextPath(lang));
  fs.writeFileSync(destination, `${JSON.stringify(slice)}\n`);
  let described = 0;
  for (const [contentId, file] of files) {
    const at = path.join(root, 'public', decodeURIComponent(stageDescriptionsPath(lang, contentId)));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, `${JSON.stringify(file)}\n`);
    described += Object.keys(file.descriptions).length;
  }
  console.log(`Wrote ${lang} stage text (${Object.keys(slice.contents).length} contents, ${Object.keys(slice.storylines).length} storylines, ${Object.keys(slice.tiles).length} tiles, ${Object.keys(slice.devices).length} devices) to ${destination}, and ${described} descriptions in ${files.size} files to public/stage-text/${lang}/`);
}
