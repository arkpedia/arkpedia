/** Add missing English episodes to the pinned reader. Keep live source,
 * exported runtime data and the public package completely separate. */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { storySource } from './story-pinned-source.mjs';
import { companionBucket, companionTextRows } from '../../lib/story/companionBucket.mjs';
import { estimateMinutes, storyWords } from '../../lib/story/storyWordCount.mjs';

const file = 'importer/story-catalogue-supplement.json';
const locales = ['cn', 'jp', 'kr', 'tw'];
const maxSourceBytes = 5 * 1024 * 1024;
const mixed = new Set(['main_9', 'main_10', 'main_11', 'main_12', 'main_13', 'act12side', 'act21side', 'act29side', 'act42side']);

// Only these historical addresses were confirmed as duplicates. A
// shared title, filename or part number alone never collapses a story.
const repeatedIntroductions = new Set(['act1lock','act6fun','act5fun','act4fun','act3fun','act17d7','act1vautochess']);
export function storyAliasPairs(id, sections) {
  const pairs = id === 'rogue_1' ? [[5,0],[6,1],[7,2],[8,3],[9,4]] : repeatedIntroductions.has(id) ? [[1,0]] : [];
  return pairs.map(([alias, target]) => {
    const a = sections.find(row => row.index === alias), b = sections.find(row => row.index === target);
    if (!a?.path || a.path !== b?.path || !a.lines?.length || !isDeepStrictEqual(a.lines, b.lines)) {
      throw Error('Story alias no longer matches ' + id + '/' + alias);
    }
    return [alias, target, a.title];
  });
}

// The client needs just these addresses. Do not put text, images or cast
// projections on the initial page or fetch a master index in the browser.
export function catalogueRoutes(entries) {
  const modules = [];
  const standalone = {};
  const extensions = {};
  for (const { id, category, sections } of entries) {
    if (!/^[a-z0-9][a-z0-9_]*$/.test(id) || ['people', 'npcs', 'sandbox_2'].includes(id)) {
      throw Error('Invalid catalogue group ' + id);
    }
    if (category === 'module') {
      if (!/^uniequip_\d{3}_[a-z0-9_]+$/.test(id) || sections.length !== 1 || sections[0].index !== 0) {
        throw Error('Invalid module story ' + id);
      }
      modules.push(id.slice('uniequip_'.length));
    } else {
      const routes = mixed.has(id) ? extensions : standalone;
      routes[id] = sections.map(section => section.index);
    }
  }
  return { modules: modules.sort(), standalone, extensions };
}

function writeLanguage(pin, language, source, english, aliases, output, pending) {
  const { missing } = pin.languages[language];
  if (source.language !== language || source.english !== pin.sha256 || source.version !== 1 ||
      source.package !== pin.package || source.revision !== pin.source || !Array.isArray(missing)) {
    throw Error('Mismatched Story language ' + language);
  }
  const present = Object.keys(source.episodes);
  const absent = [...english.keys()].filter(key => !Object.hasOwn(source.episodes, key)).sort();
  if (!isDeepStrictEqual(missing, absent) || present.length + missing.length !== english.size) {
    throw Error('Mismatched Story language routes for ' + language);
  }
  const buckets = new Map();
  for (const [id, pairs] of Object.entries(aliases)) for (const [alias, target] of pairs) {
    const original = source.episodes[id + '/' + target];
    if (!original || !isDeepStrictEqual(original, source.episodes[id + '/' + alias])) {
      throw Error('Regional Story alias no longer matches ' + language + '/' + id + '/' + alias);
    }
  }
  for (const key of present) {
    const entry = source.episodes[key];
    const { id, section, archive } = english.get(key);
    const { index, lines } = section;
    const mini = archive === pin.miniRevision;
    const localizedArchive = archive && (language === 'cn' ? pin.archiveChinaRevision :
      language === 'tw' ? (mini ? pin.archiveTaiwanRevision : pin.source) : archive);
    if (entry.archiveRevision !== localizedArchive ||
        entry.path !== section.path || !companionTextRows(entry.rows) || entry.rows.length !== lines.length ||
        (entry.reflowed !== undefined && (entry.reflowed !== true || !id.startsWith('uniequip_'))) ||
        entry.rows.some((row, i) => row.kind !== lines[i].kind || !!row.speaker !== !!lines[i].speaker ||
          !isDeepStrictEqual(row.branch, lines[i].branch) || row.join !== lines[i].join ||
          !isDeepStrictEqual(row.decision?.map(reply => reply.value), lines[i].decision?.map(reply => reply.value)))) {
      throw Error('Mismatched Story text ' + language + '/' + key);
    }
    const number = companionBucket(id, index);
    if (!buckets.has(number)) buckets.set(number, {});
    buckets.get(number)[key] = entry;
  }
  for (const [number, episodes] of buckets) {
    const body = JSON.stringify({ version:1, package:pin.package, revision:pin.source, language, episodes });
    if (Buffer.byteLength(body) > 512 * 1024) throw Error('Story language bucket too large ' + language + '/' + number);
    pending.set(path.join(output, language, number + '.json'), body);
  }
}

export async function pullStoryCatalogue(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = JSON.parse(fs.readFileSync(path.join(root, 'config/story-catalogue-supplement.json'), 'utf8'));
  if (pin.repository !== 'arkpedia/arkpedia-data' || !/^[a-f0-9]{64}$/.test(pin.sha256) ||
      ![pin.revision, pin.package, pin.source, pin.artRevision, pin.archiveRevision, pin.miniRevision,
        pin.archiveChinaRevision, pin.archiveTaiwanRevision]
        .every(value => /^[a-f0-9]{40}$/.test(value))) {
    throw Error('Invalid Story catalogue source');
  }
  const { checked, pending, directory, write } = storySource(pin, root, fetchImpl, maxSourceBytes);
  const data = await checked(file, pin.sha256);
  if (data.version !== 1 || data.package !== pin.package || data.revision !== pin.source || data.artRevision !== pin.artRevision ||
      new Set(data.entries.map(row => row.id)).size !== data.entries.length ||
      !isDeepStrictEqual(pin.routes, catalogueRoutes(data.entries))) throw Error('Mismatched Story catalogue routes');

  // Validate every path and projection before writing anything. Only the
  // small list of added or untitled rows is needed by the page builder.
  const english = new Map();
  const output = path.join(root, 'public/story-reader-supplement', pin.revision);
  const added = [];
  const labels = {};
  const aliases = {};
  const counts = {};
  for (const { sections, archiveRevision, ...group } of data.entries) {
    const { id, category, title, url } = group;
    const archive = id === 'act13mini' ? pin.miniRevision
      : id === 'act1sandbox' || id === 'act17d1' ? pin.archiveRevision : undefined;
    if (!sections.length || !title || url !== `https://arknights.timo.beer/story.html#${category}&${id}&0` ||
        archiveRevision !== archive) throw Error('Invalid Story group ' + id);
    const pairs = storyAliasPairs(id, sections);
    if (pairs.length) aliases[id] = pairs;
    counts[id] = [];
    const episodes = sections.map(({ lines, ...section }, i) => {
      const { index, path: source } = section;
      if (!Number.isSafeInteger(index) || index < 0 || (i && index <= sections[i - 1].index) || !section.title?.trim() ||
          (category === 'module' ? source !== id : !/^(?:obt|activities)\/[a-z0-9_/-]+$/.test(source)) ||
          (archive && !source.startsWith('activities/' + id + '/')) ||
          !Array.isArray(lines) || !lines.length || lines.some(line => !line.text?.trim())) {
        throw Error('Invalid Story section ' + id + '/' + index);
      }
      pending.set(path.join(output, id, index + '.json'), JSON.stringify(lines));
      english.set(id + '/' + index, { id, archive, section:{ ...section, lines } });
      const words = storyWords(lines);
      if (!pairs.some(([alias]) => alias === index)) counts[id].push(index, words);
      return { ...section, minutes: estimateMinutes(words), cast: [], pairs: [] };
    });
    pending.set(path.join(output, id + '.json'), JSON.stringify({
      title, url, revision: archiveRevision ?? data.revision, artRevision: data.artRevision,
      sections: episodes, minutes: episodes.reduce((sum, row) => sum + row.minutes, 0), cast: [], pairs: [],
    }));
    if (id === 'uniequip_002_mcnist') {
      added.push({ ...group, sections: episodes.map(row => [row.index, row.code, row.title, row.tag]) });
    } else if (mixed.has(id)) {
      labels[id] = Object.fromEntries(episodes.map(row => [row.index, row.title]));
    }
  }
  if (!isDeepStrictEqual(Object.keys(pin.languages ?? {}).sort(), locales)) throw Error('Invalid Story language pins');
  for (const language of locales) {
    const source = await checked('importer/story-catalogue-languages/' + language + '.json', pin.languages[language].sha256);
    writeLanguage(pin, language, source, english, aliases, output, pending);
  }
  pending.set(path.join(directory, 'catalogue.json'), JSON.stringify({ added, labels }) + '\n');
  pending.set(path.join(directory, 'aliases.json'), JSON.stringify({ package:pin.package, aliases }) + '\n');
  pending.set(path.join(directory, 'catalogue-words.json'), JSON.stringify({ package:pin.package, revision:pin.revision, counts }) + '\n');
  write();
}
