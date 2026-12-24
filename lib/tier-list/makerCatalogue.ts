import type { TierCatalogue } from './catalogue';
import { indexAt, packIndices, packNames, restoreNames, type Indices, type Names } from './makerLabels';
import { packOperators, restoreOperators, type OperatorRows } from './makerOperators';

const fields = ['enemies', 'factions', 'stories', 'archetypes', 'npcs', 'gamemodes', 'events',
  'efMusic', 'efPatches', 'efStories', 'efCharStories', 'efGamemodes'] as const;
type Field = typeof fields[number];
type Source = TierCatalogue & Required<Pick<TierCatalogue, Field>>;
type Enemy = Source['enemies'][number];
type Event = Source['events'][number];
type NamesWithArt = Source['efGamemodes'][number];
type Album = [title: string, tracks: number, cover?: string];

export interface MakerCatalogue extends Omit<TierCatalogue, Field | 'operators'> {
  operators: OperatorRows;
  enemies: { labels: Names; overrides: Record<number, Enemy | string> };
  factions: Names;
  archetypes: Names;
  npcs: Names;
  events: { labels: Names; prefixes: string[]; positions: Indices; literal: Record<number, Event> };
  stories: (Source['stories'][number] | [id: string, event: number])[];
  gamemodes: [id: string, name: string, art: string | number][];
  efMusic: { ids: string | string[]; titles: Names; albums: Album[] };
  efPatches: (Source['efPatches'][number] | [version: string, title: string])[];
  efStories: (Source['efStories'][number] | [id: string, title: string])[];
  efCharStories: (Source['efCharStories'][number] | string)[];
  efGamemodes: (NamesWithArt | string)[];
}

function supported(source: TierCatalogue): source is Source {
  return source.operators.length >= 10 && fields.every(key => Array.isArray(source[key]));
}

const slug = (name: string) => name.match(/[a-zA-Z0-9]+/g)?.join('-').toLowerCase() ?? '';
const enemyId = (name: string) => name.replaceAll("'", '').match(/[a-zA-Z0-9]+/g)?.join('_').toLowerCase() ?? '';
const gameId = (name: string) => slug(name.replaceAll("'", ''));
const coverFile = (title: string) => 'endfield-' + slug(title) + '_cover.webp';
const patchPath = (version: string, title: string) => '/endfield/patches/' + version + '-' + slug(title) + '.webp';
const eventFolder = '/event-poster/';
const eventFile = (name: string) => name.replace(/[#:]/g, '') + '.webp';
const storyPoster = (path: string) => eventFolder + encodeURIComponent(path.slice(eventFolder.length));

function packEnemies(enemies: Enemy[]): MakerCatalogue['enemies'] {
  const overrides: MakerCatalogue['enemies']['overrides'] = {};
  const labels = enemies.map((row, i) => {
    const [id, name] = row;
    const base = enemyId(name);
    if (row.length !== 2) overrides[i] = row;
    else if (id !== base) {
      const prefix = base + '_enemy_';
      overrides[i] = id.startsWith(prefix) ? id.slice(prefix.length) : row;
    }
    return name;
  });
  return { labels: packNames(labels), overrides };
}

function restoreEnemies({ labels, overrides }: MakerCatalogue['enemies']): Enemy[] {
  return restoreNames(labels).map((name, i) => {
    const code = overrides[i];
    if (Array.isArray(code)) return code;
    const id = enemyId(name);
    return [code === undefined ? id : id + '_enemy_' + code, name];
  });
}

function packEvents(events: Event[]): MakerCatalogue['events'] {
  const prefixes: string[] = [], positions: number[] = [];
  const literal: Record<number, Event> = {};
  const labels = events.map((event, i) => {
    const [id, name, path] = event;
    const file = eventFile(name);
    if (id !== slug(name) || !path.startsWith(eventFolder) || !path.endsWith(file)) {
      literal[i] = event;
      positions.push(0);
      return '';
    }
    const prefix = path.slice(eventFolder.length, -file.length);
    if (!prefixes.includes(prefix)) prefixes.push(prefix);
    positions.push(prefixes.indexOf(prefix));
    return name;
  });
  return { labels: packNames(labels), prefixes, positions: packIndices(positions), literal };
}

function restoreEvents({ labels, prefixes, positions, literal }: MakerCatalogue['events']): Event[] {
  return restoreNames(labels).map((name, i) => literal[i] ??
    [slug(name), name, eventFolder + prefixes[indexAt(positions, i)] + eventFile(name)]);
}

/** Only adjacent tracks share an album run. Preserve alternate covers and non-video IDs. */
function packMusic(songs: Source['efMusic']): MakerCatalogue['efMusic'] {
  const albums: Album[] = [];
  const ids = songs.map(([id]) => id);
  const titles = songs.map(([, title, album, cover]) => {
    const last = albums.at(-1);
    if (last && last[0] === album && (last[2] ?? coverFile(album)) === cover) last[1]++;
    else albums.push(cover === coverFile(album) ? [album, 1] : [album, 1, cover]);
    return title;
  });
  return {
    ids: ids.every(id => /^endfield-[\w-]{11}$/.test(id)) ? ids.map(id => id.slice(9)).join('') : ids,
    titles: packNames(titles), albums,
  };
}

function restoreMusic({ ids, titles, albums }: MakerCatalogue['efMusic']): Source['efMusic'] {
  const labels = restoreNames(titles);
  const songs = new Array<Source['efMusic'][number]>(labels.length);
  let i = 0;
  for (const [album, count, file] of albums) {
    const cover = file ?? coverFile(album);
    for (let j = 0; j < count; j++, i++) {
      const id = Array.isArray(ids) ? ids[i] : ['endfield-', ids.slice(i * 11, i * 11 + 11)].join('');
      songs[i] = [id, labels[i], album, cover];
    }
  }
  return songs;
}

export function restoreMakerCatalogue(data: MakerCatalogue): Source {
  const events = restoreEvents(data.events);
  return {
    ...data,
    operators: restoreOperators(data.operators),
    enemies: restoreEnemies(data.enemies),
    factions: restoreNames(data.factions), archetypes: restoreNames(data.archetypes), npcs: restoreNames(data.npcs),
    events,
    stories: data.stories.map(row => {
      if (typeof row[1] === 'string') return row as Source['stories'][number];
      const [, name, path] = events[row[1]];
      return [row[0], name, storyPoster(path)];
    }),
    gamemodes: data.gamemodes.map(([id, name, art]) => [id, name, typeof art === 'number' ? events[art][2] : art]),
    efMusic: restoreMusic(data.efMusic),
    efPatches: data.efPatches.map(row => row.length === 2 ? [row[0], row[0], row[1], patchPath(row[0], row[1])] : row),
    efStories: data.efStories.map(row => row.length === 2 ? [row[0], row[1], '/endfield/stories/' + row[0] + '.webp'] : row),
    efCharStories: data.efCharStories.map(row => typeof row === 'string' ? ['story-' + slug(row), row] : row),
    efGamemodes: data.efGamemodes.map(row => typeof row === 'string' ? [gameId(row), row] : row),
  };
}

function compact(source: Source): MakerCatalogue {
  const posters = new Map(source.events.map(([, , path], i) => [path, i]));
  const stories = new Map<string, number>();
  for (const [path, i] of posters) {
    if (path.startsWith(eventFolder) && path.isWellFormed()) stories.set(storyPoster(path), i);
  }
  return {
    ...source,
    operators: packOperators(source.operators),
    enemies: packEnemies(source.enemies),
    factions: packNames(source.factions), archetypes: packNames(source.archetypes), npcs: packNames(source.npcs),
    events: packEvents(source.events),
    stories: source.stories.map(row => {
      const [id, name, path] = row;
      const i = path ? stories.get(path) : undefined;
      return i !== undefined && source.events[i][1] === name ? [id, i] : row;
    }),
    gamemodes: source.gamemodes.map(([id, name, path]) => [id, name, posters.get(path) ?? path]),
    efMusic: packMusic(source.efMusic),
    efPatches: source.efPatches.map(row => {
      const [id, version, title, path] = row;
      return id === version && path === patchPath(version, title) ? [version, title] : row;
    }),
    efStories: source.efStories.map(row => row[2] === '/endfield/stories/' + row[0] + '.webp' ? [row[0], row[1]] : row),
    efCharStories: source.efCharStories.map(row => row.length === 2 && row[0] === 'story-' + slug(row[1]) ? row[1] : row),
    efGamemodes: source.efGamemodes.map(row => row.length === 2 && row[0] === gameId(row[1]) ? row[1] : row),
  };
}

/** Confirm the whole catalogue, including tuple widths, order and future fields, before using
 * references. Never trim entries to meet a size budget: shared boards can use either game. */
export function packMakerCatalogue(source: TierCatalogue): MakerCatalogue | undefined {
  if (!supported(source)) return;
  try {
    const result = compact(source);
    if (JSON.stringify(restoreMakerCatalogue(result)) === JSON.stringify(source)) return result;
  } catch { /* Incompatible older shapes keep the previous transport. */ }
}
