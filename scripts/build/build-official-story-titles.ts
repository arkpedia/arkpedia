import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES } from '../../lib/i18n/officialRecordNames';
import { officialStoryTitlePath, validStoryTitleGroups } from '../../lib/story/officialStoryTitles';

const source = 'data/official-story-titles.json';
const exists = fs.existsSync(source);
const data = exists ? JSON.parse(fs.readFileSync(source, 'utf8')) : undefined;
const publications = OFFICIAL_NAME_LANGUAGES.map(lang => {
  const file = path.join('public', officialStoryTitlePath(lang));
  if (!exists) return { file, payload: null };
  const groups = data?.text?.[lang];
  if (data?.version !== 1 || !validStoryTitleGroups(groups)) throw new Error(`${source}: invalid ${lang} story titles`);
  return { file, payload: { version: 1, lang, groups } };
});

for (const { file, payload } of publications) {
  if (payload) fs.writeFileSync(file, `${JSON.stringify(payload)}\n`);
  else fs.rmSync(file, { force: true });
}
