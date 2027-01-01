import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { validLore, validLoreRoutes } from '../../lib/story/storyLoreRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

const languages = ['en','jp','kr','cn','tw'];
const immutable = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);

/** Verify lineage and references before any on-demand theme becomes public. */
export function loreProjection(data, pin) {
  const { language, revision } = data;
  if (data.version !== 1 || !languages.includes(language) || revision !== pin.source || !data.themes) {
    throw Error('Invalid lore source');
  }
  const shards = {}, hashes = {}, menu = {};
  for (const [id, { source, metadata, groups, routes }] of Object.entries(data.themes)) {
    const history = ['en','jp','kr'].includes(language) && Object.hasOwn(pin.archived, id);
    const mirror = id === 'sandbox_2' && ['en','jp','kr'].includes(language);
    if (source !== (history ? pin.archived[id] : pin.source) ||
        (mirror ? !immutable(metadata) || metadata !== pin.v3Metadata : metadata !== undefined) ||
        !validLore(id, groups) || !validLoreRoutes(id, groups, routes) ||
        Boolean(routes) !== (id === 'sandbox_1' || id === 'act1sandbox' && history)) {
      throw Error('Invalid story lore ' + language + '/' + id);
    }
    if (routes) menu[id] = routes.map(({ id, title, after }) => ({ id, title, after }));
    const body = JSON.stringify({ version:1, id, language, source, metadata, groups, routes });
    if (Buffer.byteLength(body) > 1024 * 1024) throw Error('Story lore exceeds file limit ' + id);
    shards[id] = body;
    hashes[id] = sha256(body);
  }
  return { shards, hashes, menu };
}

export async function pullStoryLore(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root, 'config/story-lore.json'), 'utf8'));
  if (![pin.package, pin.source, pin.archived?.rogue_0, pin.archived?.act1sandbox, pin.v3Metadata].every(immutable) ||
      !isDeepStrictEqual(Object.keys(pin.languages).sort(), [...languages].sort())) throw Error('Invalid Story lore pin');
  const { checked, pending, write } = storySource(pin, root, fetchImpl, 4 * 1024 * 1024);
  const output = path.join(root, 'public/story-reader-supplement', pin.revision, 'lore');
  for (const language of languages) {
    const expected = pin.languages[language];
    const data = await checked('importer/story-lore/' + language + '.json', expected.sha256);
    const { shards, hashes, menu } = loreProjection(data, pin);
    if (language !== data.language || !Object.keys(hashes).length || !isDeepStrictEqual(expected.hashes, hashes) ||
        language === 'en' && !isDeepStrictEqual(pin.routes, menu)) {
      throw Error('Mismatched Story lore ' + language);
    }
    for (const [id, contents] of Object.entries(shards)) pending.set(path.join(output, language, id + '.json'), contents);
  }
  write();
}
