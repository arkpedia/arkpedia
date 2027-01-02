import fs from 'node:fs';
import path from 'node:path';
import { validGuide } from '../../lib/story/storyGuideRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

/** A single checked source yields five small on-demand transcripts. Keep
 * reader URLs, progress and the main chapter inventory unchanged. */
export async function pullStoryGuide(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root,'config/story-guide.json'),'utf8'));
  const { checked, pending, write } = storySource(pin,root,fetchImpl,96 * 1024);
  const data = await checked('importer/story-guide.json',pin.sha256);
  if (data.version !== 1 || data.revision !== pin.source) throw Error('Mismatched prologue source');
  const output = path.join(root,'public/story-reader-supplement',pin.revision,'guide');
  for (const language of ['en','jp','kr','cn','tw']) {
    const text = data.editions?.[language];
    if (!validGuide(text,pin.source,language)) throw Error('Invalid prologue transcript ' + language);
    const body = JSON.stringify(text) + '\n';
    if (Buffer.byteLength(body) > 16 * 1024 || sha256(body) !== pin.hashes[language]) {
      throw Error('Mismatched prologue transcript ' + language);
    }
    pending.set(path.join(output,language + '.json'),body);
  }
  write();
}
