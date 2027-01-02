import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { synopsisBucket, validSynopsisFile } from '../../lib/story/storySynopsisRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

/** Project only verified synopses. Keep the package's existing English text
 * in place and the 14 additional originals out of the client manifest. */
export function projectStorySynopses(data) {
  const languages = ['en','jp','kr','cn','tw'];
  const extras = {}, hashes = {}, missingTW = [], files = new Map();
  const buckets = Object.fromEntries(languages.map(language => [language,
    Array.from({ length:language === 'en' ? 1 : 16 }, (_, bucket) =>
      ({ version:1, revision:data.revision, language, bucket, rows:{} })),
  ]));
  const ids = new Set();
  for (const [key, row] of Object.entries(data.rows)) {
    assert.equal(Object.keys(row).length,4,'Unexpected synopsis fields ' + key);
    const { storyId, path, english, translations } = row;
    assert(typeof storyId === 'string' && /^[a-z0-9_-]+$/i.test(storyId) && !ids.has(storyId), 'Invalid story ID ' + key);
    ids.add(storyId);
    assert(Object.keys(translations).every(name => languages.includes(name)), 'Unknown synopsis language ' + key);
    const id = key.split('/')[0];
    for (const language of languages) {
      const text = translations[language];
      if (language === 'en') {
        if (text === undefined) continue;
        assert.equal(sha256(text), english, 'Wrong English synopsis ' + key);
        extras[key] = { path, english };
      }
      if (language === 'tw' && text === undefined) { missingTW.push(key); continue; }
      buckets[language][synopsisBucket(id,language)].rows[key] = { path, english, text };
    }
  }
  for (const language of languages) {
    hashes[language] = buckets[language].map((file,bucket) => {
      assert(validSynopsisFile(file,data.revision,language,bucket), 'Invalid synopsis file ' + language + '/' + bucket);
      const body = JSON.stringify(file) + '\n';
      assert(Buffer.byteLength(body) <= 96 * 1024, 'Oversized synopsis file ' + language + '/' + bucket);
      files.set(language + '/' + bucket + '.json', body);
      return sha256(body);
    });
  }
  return { extras, missingTW:missingTW.sort(), hashes, files };
}

export async function pullStoryLanguageSynopses(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root,'config/story-language-synopses.json'),'utf8'));
  const { checked, pending, write } = storySource(pin,root,fetchImpl,3 * 1024 * 1024);
  const data = await checked('importer/story-language-synopses.json',pin.sha256);
  if (data.version !== 1 || data.revision !== pin.source || data.package !== pin.package) throw Error('Mismatched synopsis source');
  const { extras, missingTW, hashes, files } = projectStorySynopses(data);
  assert.deepEqual(extras,pin.extras,'Wrong archive synopsis addresses');
  assert.deepEqual(missingTW,pin.missingTW,'Wrong Taiwan synopsis gaps');
  assert.deepEqual(hashes,pin.hashes,'Wrong synopsis file checksums');
  const output = path.join(root,'public/story-reader-supplement',pin.revision,'synopses');
  for (const [name,bytes] of files) pending.set(path.join(output,name),bytes);
  write();
}
