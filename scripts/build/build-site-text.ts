import fs from 'node:fs';
import path from 'node:path';
import { shippedSiteText } from '../../lib/i18n/catalogues';
import { ENGLISH_CLIENT_LANGUAGES } from '../../lib/i18n/gameTermCheck';
import type { OperatorLabelPack } from '../../lib/i18n/starterPacks';
import { sourceHash } from '../../lib/i18n/siteText';
import { SITE_TEXT_FILE } from '../../lib/i18n/shippedSiteText';

// The English site text as one static file, public/_site-text/en.json, for the API routes
// (lib/i18n/shippedSiteText.ts): they read it instead of compiling every catalogue into the
// Worker bundle a second time. prebuild and predev write it through generate:public.
const destination = path.join(process.cwd(), 'public', SITE_TEXT_FILE);
const text = shippedSiteText();
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, `${JSON.stringify(text)}\n`);
console.log(`Wrote ${text.messages.length} English messages in ${text.features.length} catalogues to ${destination}`);

// Previously filled languages already have these AI rows. Ship the current wording separately
// so the editor and reader can refresh matching, unreviewed rows without a data migration.
const records = JSON.parse(fs.readFileSync('lib/i18n/record-drafts/sources.json', 'utf8')) as Record<string, string>;
const sources = [...text.messages, ...Object.entries(records).map(([key, english]) => ({ key, english, hash: sourceHash(english) }))];
for (const code of ENGLISH_CLIENT_LANGUAGES) {
  const drafts = (folder: string) => JSON.parse(fs.readFileSync(`lib/i18n/${folder}/${code}.json`, 'utf8')) as Record<string, string>;
  const values = { ...drafts('record-drafts'), ...drafts('starter') };
  const labels: OperatorLabelPack = {};
  for (const { key, english, hash } of sources) {
    const term = /\bmodules?\b/i.test(english) || (code === 'ms' && /\bskills?\b/i.test(english))
      || (code === 'de' && (key === 'operators:group.abilities' || key === 'trends:operators.status.loadingSkillData'));
    if (values[key] && term) labels[key] = { sourceHash: hash, value: values[key] };
  }
  fs.writeFileSync(path.join(path.dirname(destination), `operator-labels-${code}.json`), JSON.stringify(labels));
}
