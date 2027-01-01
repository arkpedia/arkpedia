import fs from 'node:fs';
import path from 'node:path';
import { validLanguageTitles } from '../../lib/story/storyLanguageTitleRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

function matchesBattles(groups, index) {
  const chapters = Object.keys(groups).filter(id => groups[id].battles);
  return chapters.length === Object.keys(index).length && chapters.every(id => {
    const rows = groups[id].battles;
    return rows.length === index[id]?.length && rows.every(({ stageId, code, original }, i) => {
      const [address, number, title] = index[id][i];
      return address === stageId && number === code && title === original;
    });
  });
}

/** Keep Story titles separate from both UI language data and regional scripts.
 * The shelf and reader share just one checked file for the chosen language. */
export async function pullStoryLanguageTitles(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root,'config/story-language-titles.json'),'utf8'));
  const battles = JSON.parse(fs.readFileSync(path.join(root,'config/story-battle.json'),'utf8'));
  if (battles.source !== pin.source || battles.package !== pin.package) throw Error('Mismatched Story battle source');
  const { checked, pending, write } = storySource(pin,root,fetchImpl,1536 * 1024);
  const data = await checked('importer/story-language-titles.json',pin.sha256);
  if (data.version !== 1 || data.revision !== pin.source || data.package !== pin.package) throw Error('Mismatched Story title source');
  const output = path.join(root,'public/story-reader-supplement',pin.revision,'titles');
  for (const language of ['jp','kr','cn','tw']) {
    const edition = data.editions?.[language];
    if (!validLanguageTitles(edition,pin.source,language) || !matchesBattles(edition.groups,battles.index)) {
      throw Error('Invalid Story title file ' + language);
    }
    const body = JSON.stringify(edition) + '\n';
    if (Buffer.byteLength(body) > 384 * 1024 || sha256(body) !== pin.hashes[language]) {
      throw Error('Mismatched Story title file ' + language);
    }
    pending.set(path.join(output,language + '.json'),body);
  }
  write();
}
