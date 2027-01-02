import fs from 'node:fs';
import path from 'node:path';
import { validTutorials } from '../../lib/story/storyLoreRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

const languages = ['en','jp','kr','cn','tw'];
const limit = 32 * 1024;

export async function pullStoryTutorials(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root, 'config/story-tutorials.json'), 'utf8'));
  if (![pin.package, pin.source].every(value => /^[a-f0-9]{40}$/.test(value)) ||
      Object.keys(pin.hashes ?? {}).length !== languages.length) throw Error('Invalid Story tutorials pin');
  const { checked, pending, write } = storySource(pin, root, fetchImpl, limit);
  const output = path.join(root, 'public/story-reader-supplement', pin.revision, 'tutorials');
  for (const language of languages) {
    const hash = pin.hashes[language];
    const data = await checked('importer/story-tutorials/' + language + '.json', hash);
    const body = JSON.stringify(data) + '\n';
    if (!validTutorials(data, pin.source, language) || sha256(body) !== hash) {
      throw Error('Invalid Story tutorials ' + language);
    }
    pending.set(path.join(output, language + '.json'), body);
  }
  write();
}
