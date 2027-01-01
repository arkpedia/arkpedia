/** Build only opt-in text. The anchor locates a button in an existing
 * chapter, never an additional episode or an account progress address. */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { battleBucket, validBattleRows } from '../../lib/story/storyBattleRows.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

const languages = ['en', 'jp', 'kr', 'cn', 'tw'];
const immutable = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const safe = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(value);

export function battleProjection(data) {
  const { language, revision } = data;
  if (data.version !== 1 || !immutable(revision) || !languages.includes(language)) throw Error('Invalid battle source');
  const index = {}, shapes = {}, buckets = {};
  for (const [id, stages] of Object.entries(data.chapters)) {
    if (!safe(id) || id === 'constructor' || !Array.isArray(stages) || !stages.length) throw Error('Invalid chapter ' + id);
    index[id] = stages.map(({ stageId, code, title, anchor, parts }) => {
      if (!safe(stageId) || stageId === 'constructor' || Object.hasOwn(shapes, stageId) ||
          typeof code !== 'string' || !/^[a-z0-9-]+$/i.test(code) || !title?.trim() || title.length > 160 ||
          !Number.isSafeInteger(anchor) || anchor < 0 || !Array.isArray(parts) || !parts.length) {
        throw Error('Invalid battle stage ' + id);
      }
      const rows = parts.flatMap(part => part.rows);
      if (!validBattleRows(rows)) throw Error('Invalid battle rows ' + stageId);
      shapes[stageId] = parts.map(part => {
        if (!immutable(part.oid) || !/^(?:activities|obt)\/[a-z0-9_/-]+$/.test(part.path) || !part.rows.length) {
          throw Error('Invalid battle path ' + stageId);
        }
        return [part.path, part.rows.map(row => row.choices?.map(option => option.value) ?? !!row.speaker)];
      });
      const bucket = battleBucket(stageId);
      (buckets[bucket] ??= {})[stageId] = { id, rows };
      return [stageId, code, title, anchor];
    });
  }
  const shards = {}, digests = {};
  for (const [number, stages] of Object.entries(buckets)) {
    const body = JSON.stringify({ version:1, revision, language, stages });
    if (Buffer.byteLength(body) > 128 * 1024) throw Error('Battle shard too large ' + language + '/' + number);
    shards[number] = body;
    digests[number] = sha256(body);
  }
  return { index, shapes, shards, digests };
}

export async function pullStoryBattle(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root, 'config/story-battle.json'), 'utf8'));
  if (!immutable(pin.source) || !immutable(pin.package) || !Object.keys(pin.index).length ||
      !isDeepStrictEqual(Object.keys(pin.languages).sort(), [...languages].sort())) throw Error('Invalid battle pin');
  const { checked, pending, write } = storySource(pin, root, fetchImpl, 512 * 1024);
  const output = path.join(root, 'public/story-reader-supplement', pin.revision, 'battle');
  let primary;
  for (const language of languages) {
    const expected = pin.languages[language];
    const data = await checked('importer/story-battle/' + language + '.json', expected.sha256);
    if (data.language !== language || data.revision !== pin.source) throw Error('Invalid battle language ' + language);
    const { index, shapes, shards, digests } = battleProjection(data);
    primary ??= shapes;
    const expectedIndex = { ...pin.index }, expectedShapes = { ...primary };
    // The archived stage has no verified Traditional Chinese text. Only
    // this exact chapter and stage can be absent from a regional set.
    if (expected.missing?.length) {
      if (language !== 'tw' || !isDeepStrictEqual(expected.missing, ['act13mini_s01']) ||
          !isDeepStrictEqual(expectedIndex.act13mini, [['act13mini_s01','BW-S-1','Protect Ah Gen',5]])) {
        throw Error('Unexpected missing battle data ' + language);
      }
      delete expectedIndex.act13mini;
      delete expectedShapes.act13mini_s01;
    }
    if (!isDeepStrictEqual(expectedIndex, index) || !isDeepStrictEqual(expectedShapes, shapes) ||
        !isDeepStrictEqual(expected.digests, digests)) throw Error('Mismatched battle data ' + language);
    for (const [number, body] of Object.entries(shards)) pending.set(path.join(output, language, number + '.json'), body);
  }
  write();
}
