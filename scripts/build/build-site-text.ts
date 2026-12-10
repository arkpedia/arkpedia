import fs from 'node:fs';
import path from 'node:path';
import { shippedSiteText } from '../../lib/i18n/catalogues';
import { SITE_TEXT_FILE } from '../../lib/i18n/shippedSiteText';

// The English site text as one static file, public/_site-text/en.json, for the API routes
// (lib/i18n/shippedSiteText.ts): they read it instead of compiling every catalogue into the
// Worker bundle a second time. prebuild and predev write it through generate:public.
const destination = path.join(process.cwd(), 'public', SITE_TEXT_FILE);
const text = shippedSiteText();
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, `${JSON.stringify(text)}\n`);
console.log(`Wrote ${text.messages.length} English messages in ${text.features.length} catalogues to ${destination}`);
