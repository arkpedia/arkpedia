import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_NAME_LANGUAGES } from '../../lib/i18n/officialRecordNames';
import { officialMedalTextPath, validMedalText } from '../../lib/account/officialMedalText';

const source = 'data/official-medal-text.json';
const exists = fs.existsSync(source);
const data = exists ? JSON.parse(fs.readFileSync(source, 'utf8')) : undefined;
const publications = OFFICIAL_NAME_LANGUAGES.map(lang => {
  const file = path.join('public', officialMedalTextPath(lang));
  if (!exists) return { file, payload: null };
  const slice = data?.text?.[lang];
  if (data?.version !== 1 || !validMedalText(slice)) throw new Error(`${source}: invalid ${lang} medal text`);
  return { file, payload: { version: 1, lang, medals: slice.medals, sets: slice.sets, categories: slice.categories } };
});

for (const { file, payload } of publications) {
  if (payload) fs.writeFileSync(file, `${JSON.stringify(payload)}\n`);
  else fs.rmSync(file, { force: true });
}
