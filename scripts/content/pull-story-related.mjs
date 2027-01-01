/** Keep files and event links tied to the app's actual routes. Local offline
 * Story fixtures can seed the text even without the full data checkout. */
import fs from 'node:fs';
import path from 'node:path';
import { furnitureThemeId } from '../../lib/events/furnitureArt.mjs';
import { chapterReferences } from './project-story-references.mjs';
import { sha256, storySource } from './story-pinned-source.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const files = dir => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
const languages = ['en', 'jp', 'kr', 'cn', 'tw'];
const locale = (text, fallback) => {
  const pair = text === null ? fallback : text;
  if (!Array.isArray(pair) || pair.length !== 2 || pair.some(value => typeof value !== 'string' || !value.trim())) {
    throw Error('Invalid Story furniture text');
  }
  return text === null ? [...pair, 1] : pair;
};

// Look up names and descriptions at the same canonical position, even when
// one region has fewer releases. The browser only needs theme IDs.
export function furnitureProjection(data, language) {
  const localized = language === 'en' ? undefined : data.languages[language];
  if (!languages.includes(language) || language !== 'en' &&
      localized?.length !== data.themes.length + data.pieces.length) throw Error('Invalid Story furniture locale');
  const groups = new Map();
  for (const [i, [id, ...english]] of data.themes.entries()) {
    if (!/^furniM?_set_\w+$/.test(id) || groups.has(id)) throw Error('Invalid Story furniture theme ' + id);
    groups.set(id, { id, title: locale(localized ? localized[i] : english, english), items: [] });
  }
  groups.set('', { id: '', title: null, items: [] });
  const seen = new Set();
  for (const [i, [id, parent, ...english]] of data.pieces.entries()) {
    if (!/^\w+$/.test(id) || seen.has(id) || !groups.has(parent)) throw Error('Invalid Story furniture ' + id);
    seen.add(id);
    groups.get(parent).items.push(locale(localized ? localized[data.themes.length + i] : english, english));
  }
  return JSON.stringify({ version: 1, revision: data.revision, language, groups: [...groups.values()] });
}

// Confirm the route will resolve to one operator with visible files. The
// account map is a bundled game-ID index only. No user data is read.
export function operatorRoutes(owners, profiles, characters) {
  const names = new Map(), ids = new Map();
  for (const profile of profiles) {
    const { name, aliases, internalName } = profile;
    for (const route of [name, ...aliases ?? []]) names.set(route, names.has(route) ? null : profile);
    ids.set(internalName, ids.has(internalName) ? null : profile);
  }
  const routes = {};
  for (const [story, id] of Object.entries(owners)) {
    const op = ids.get(id);
    if (!op?.files?.length || names.get(op.name) !== op || characters[id]?.name !== op.name) continue;
    if (story.startsWith('uniequip_') && !Object.hasOwn(characters[id].modules ?? {}, story)) continue;
    routes[story] = op.name;
  }
  return routes;
}

export function eventRoutes(source, eventNames, rewards) {
  const sets = new Map(), titles = new Map();
  const themes = {}, events = {};
  for (const [id, theme] of source.pieces) {
    if (!theme) continue;
    if (!sets.has(theme)) sets.set(theme, new Set());
    sets.get(theme).add(id);
  }
  for (const [name, { groups }] of Object.entries(rewards)) {
    if (!eventNames.has(name)) continue;
    for (const group of groups ?? []) {
      if (group.kind !== 'furniture-set') continue;
      const id = furnitureThemeId(group);
      const expected = sets.get(id);
      const actual = group.pieces?.map(row => row.id);
      if (!expected || actual?.length !== expected.size || new Set(actual).size !== actual.length ||
          actual.some(piece => !expected.has(piece))) continue;
      const linked = themes[id] ??= [];
      if (!linked.includes(name)) linked.push(name);
      // Strip only the category prefix. A rerun or similarly named event
      // cannot stand in for an original event without the exact title.
      const title = name.replace(/^\[[^\]]+\]\s*/, '').toLowerCase();
      if (!titles.has(title)) titles.set(title, new Set());
      titles.get(title).add(name);
    }
  }
  for (const [id, title] of Object.entries(source.events)) {
    const matches = titles.get(title.toLowerCase());
    if (matches?.size === 1) events[id] = [...matches][0];
  }
  return { themes, events };
}

function localLinks(dir, source) {
  const json = file => fs.existsSync(path.join(dir, file)) ? read(path.join(dir, file)) : {};
  const profiles = files(dir).filter(name => /^operators-\dstar$/.test(name))
    .flatMap(folder => files(path.join(dir, folder)).filter(name => name.endsWith('.json'))
      .map(name => json(path.join(folder, name))));
  const calendar = files(path.join(dir, 'events')).filter(name => /^events_\d{4}\.json$/.test(name))
    .flatMap(file => json(path.join('events', file)));
  const names = new Set(calendar.map(event => event.name));
  const rewards = json('event-rewards.json').events ?? {};
  const catalogue = path.join(dir, '..', 'public', 'medal-catalogue.json');
  const chapters = json('story-reader-library.json').entries ?? json('story-library.json').entries ?? [];
  const references = chapterReferences(chapters, calendar, rewards, json('event-videos.json').events ?? {},
    fs.existsSync(catalogue) ? read(catalogue) : null);
  const operators = operatorRoutes(source.operators, profiles, json('game-account-map.json').chars ?? {});
  return { operators, ...eventRoutes(source, names, rewards), references };
}

export async function pullStoryRelated(root = process.cwd(), fetchImpl = globalThis.fetch) {
  const pin = read(path.join(root, 'config/story-related.json'));
  const { checked, pending, directory, write } = storySource(pin, root, fetchImpl, 5 * 1024 * 1024);
  const data = await checked('importer/story-related.json', pin.sha256);
  if (data.version !== 1 || data.revision !== pin.source || data.package !== pin.package ||
      data.themes.length !== 133 || data.pieces.length !== 2730 || Object.keys(data.operators).length !== 869) {
    throw Error('Mismatched Story references');
  }
  const output = path.join(root, 'public/story-reader-supplement', pin.revision, 'furniture');
  for (const language of languages) {
    const body = furnitureProjection(data, language);
    if (Buffer.byteLength(body) > 1024 * 1024 || sha256(body) !== pin.hashes[language]) {
      throw Error('Mismatched Story furniture ' + language);
    }
    pending.set(path.join(output, language + '.json'), body);
  }
  const links = localLinks(path.join(root, 'data'), data);
  pending.set(path.join(directory, 'related-links.json'), JSON.stringify(links) + '\n');
  write();
}
