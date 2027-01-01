import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { validWritingGroups, writingSections } from '../../lib/story/writingGroups.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

const languages = ['en', 'jp', 'kr', 'cn', 'tw'];
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

export function checkSoloLinks(rows, sections) {
  const positions = new Map(sections.map(row => [row.index, row.path]));
  const links = rows.flatMap(row => row.links ?? []);
  if (links.length !== positions.size || links.some(({ part, path }) => positions.get(part) !== path)) {
    throw Error('Mismatched solo action addresses');
  }
}

export function writingProjection(data, pin) {
  if (data.version !== 1 || data.revision !== pin.source || data.package !== pin.package ||
      !languages.includes(data.language) || !isDeepStrictEqual(Object.keys(data.chapters), Object.keys(writingSections))) {
    throw Error('Mismatched Story writings source');
  }
  const files = {}, hashes = {}, identity = {};
  for (const [id, groups] of Object.entries(data.chapters)) {
    if (!validWritingGroups(id, groups)) throw Error('Invalid Story writings ' + id);
    const body = JSON.stringify({ version: 1, id, language: data.language, source: pin.source, groups });
    if (Buffer.byteLength(body) > 512 * 1024) throw Error('Story writings too large ' + id);
    files[id] = body;
    hashes[id] = sha256(body);
    identity[id] = Object.values(groups).flat().map(row => [row.id, row.after, row.options?.map(option => option.id),
      row.links?.map(route => [route.part, route.path])]);
  }
  return { files, hashes, identity };
}

export async function pullStoryWritings(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = read(path.join(root, 'config/story-writings.json'));
  const { checked, pending, write } = storySource(pin, root, fetchImpl, 1024 * 1024);
  const output = path.join(root, 'public/story-reader-supplement', pin.revision, 'writings');
  const catalogue = read(path.join(root, 'config/story-catalogue-supplement.json'));
  const solo = read(path.join(root, 'public/story-reader-supplement', catalogue.revision, 'act21side.json'));
  let english;
  for (const language of languages) {
    const expected = pin.languages[language];
    const data = await checked('importer/story-writings/' + language + '.json', expected.sha256);
    const { files, hashes, identity } = writingProjection(data, pin);
    checkSoloLinks(data.chapters.act21side.solos, solo.sections);
    if (language === 'en') english = identity;
    if (data.language !== language || !isDeepStrictEqual(expected.hashes, hashes) || !isDeepStrictEqual(identity, english)) {
      throw Error('Mismatched Story writings ' + language);
    }
    for (const [id, contents] of Object.entries(files)) {
      pending.set(path.join(output, language, id + '.json'), contents);
    }
  }
  write();
}
