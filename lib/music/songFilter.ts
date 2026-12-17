/**
 * Which songs the player offers: one rule for every list that draws from the catalogue -- the
 * queue, shuffle, autoplay, Play all, PageAudio, the Library, Discover and a resumed song -- so a
 * setting hides a song everywhere at once or nowhere (lib/music/musicPlayerContext.tsx).
 *
 * Two settings, each the reader's own (localStorage, per browser, carried by the cloud save):
 * - Stream-safe (musicExcludeCopyrighted) leaves out the few copyrighted songs.
 * - The game choice (MUSIC_GAMES_KEY): both games' songs, Arknights' alone or Arknights:
 *   Endfield's alone. Both until the reader picks one: one Sound Archive holds both games since
 *   2026-12-15 (docs/features/endfield.md). It replaced "Include Endfield" (musicIncludeEndfield),
 *   which nothing reads now; the cloud save still accepts it, for the snapshots that hold it.
 */

import { BUILT_IN_RULES_ONLY, hasMusicClaimRisk, type ClaimRiskSong, type StreamSafeOverrides } from './claimRisk';

/** The game a song is from. A catalogue row with no game is Arknights, as every song was before
 *  Endfield's were added, so a release published before the field reads the same. */
export type MusicGame = 'arknights' | 'endfield';

/** The reader's game choice: every game's songs, or one game's. */
export type MusicGames = 'all' | MusicGame;
export const MUSIC_GAMES: readonly MusicGames[] = ['all', 'arknights', 'endfield'];
export const MUSIC_GAMES_KEY = 'musicGames';
/** A stored or linked choice (?game=), or null for anything else. */
export function parseMusicGames(value: unknown): MusicGames | null {
  return typeof value === 'string' && (MUSIC_GAMES as readonly string[]).includes(value) ? value as MusicGames : null;
}

/** The names an Endfield song or album answers to in a search, besides its own: "endfield" and
 *  "arknights endfield" find the game's music in the site search (lib/search/siteSearchIndex.ts)
 *  and in the music pages' own search boxes (gameSearchNames). */
export const ENDFIELD_SEARCH_NAMES: readonly string[] = ['Endfield', 'Arknights: Endfield'];

/** A song's extra search names for its game, for createSongIndex's `extra` (lib/music/songSearch.ts),
 *  which ranks them under its title, album and artist. Arknights' own songs have none. */
export function gameSearchNames(game: string | undefined): readonly string[] {
  return game === 'endfield' ? ENDFIELD_SEARCH_NAMES : [];
}
/**
 * The games a music page lists. Arkpedia Endfield's pages list Endfield's songs alone, whatever the
 * reader's choice, which is the player's and stays theirs: applying it on the way in would stop an
 * Arknights song that is playing and cut the reader's queue. The reader's own lists (Favourites, a
 * saved playlist) are the same lists in both editions, so there they show whole.
 */
export function listedGames(edition: 'arknights' | 'endfield', chosen: MusicGames, ownList = false): MusicGames {
  return edition !== 'endfield' ? chosen : ownList ? 'all' : 'endfield';
}
/** The games autoplay goes on with. On Arkpedia Endfield's pages its own, except after an Arknights
 *  song for a reader who chose Arknights alone: nothing there was asked for, so nothing changes. */
export function autoplayGames(edition: 'arknights' | 'endfield', chosen: MusicGames, playing: FilterableSong | undefined): MusicGames {
  return chosen === 'arknights' && playing && gameAllowed('arknights', playing) ? 'arknights' : listedGames(edition, chosen);
}
export const MUSIC_EXCLUDE_COPYRIGHTED_KEY = 'musicExcludeCopyrighted';

export interface SongFilter {
  excludeCopyrighted: boolean;
  games: MusicGames;
  /** The editors' Stream-safe verdicts (lib/music/streamSafeOverrides.ts), not a reader setting:
   *  required, so no list can filter by the rules alone and disagree with the queue. */
  streamSafe: StreamSafeOverrides;
}

export const DEFAULT_SONG_FILTER: SongFilter = { excludeCopyrighted: false, games: 'all', streamSafe: BUILT_IN_RULES_ONLY };

/** What the rule reads of a song: a catalogue row, a Discover song or album. */
export interface FilterableSong extends ClaimRiskSong {
  game?: MusicGame | string;
}

export function songAllowed(filter: SongFilter, song: FilterableSong): boolean {
  if (filter.excludeCopyrighted && hasMusicClaimRisk(song, filter.streamSafe)) return false;
  return gameAllowed(filter.games, song);
}

/** Whether the game choice lets a song (or an album) in: a row with no game is Arknights'. */
export function gameAllowed(games: MusicGames, song: FilterableSong): boolean {
  return games === 'all' || games === (song.game === 'endfield' ? 'endfield' : 'arknights');
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** The reader's settings as stored; a storage that refuses (a private window) reads as the default. */
export function readSongFilter(storage: Storage | null | undefined, streamSafe: StreamSafeOverrides): SongFilter {
  try {
    return {
      excludeCopyrighted: storage?.getItem(MUSIC_EXCLUDE_COPYRIGHTED_KEY) === 'true',
      games: parseMusicGames(storage?.getItem(MUSIC_GAMES_KEY)) ?? 'all',
      streamSafe,
    };
  } catch {
    return { ...DEFAULT_SONG_FILTER, streamSafe };
  }
}

export function writeSongFilter(storage: Storage | null | undefined, filter: SongFilter): void {
  try {
    storage?.setItem(MUSIC_EXCLUDE_COPYRIGHTED_KEY, String(filter.excludeCopyrighted));
    storage?.setItem(MUSIC_GAMES_KEY, filter.games);
  } catch { /* refused: the setting lasts this visit */ }
}

export interface FilteredQueue<T extends { id: string }> {
  queue: T[];
  /** Where the song that was current is now; 0 when it left the queue. */
  queueIndex: number;
  /** The shuffle order carried over (null when there was none to carry). */
  shuffleOrder: number[] | null;
}

/**
 * The queue after a setting changed, keeping what the reader arranged: the songs the new rule
 * leaves out are taken out where they stand, and the songs it lets in that the old rule left
 * out go on the end, in the catalogue's order (a saved playlist's own songs only, when one is
 * playing: `playlistIds`). Nothing already in the queue moves, and the shuffle order keeps its
 * order, the songs let in appended to it.
 */
export function refilterQueue<T extends { id: string }, S extends FilterableSong & { id: string }>({
  queue, queueIndex, shuffleOrder, catalogue, before, after, toTrack, playlistIds,
}: {
  queue: readonly T[];
  queueIndex: number;
  shuffleOrder: readonly number[] | null;
  catalogue: readonly S[];
  before: SongFilter;
  after: SongFilter;
  toTrack: (song: S) => T;
  playlistIds: readonly string[] | null;
}): FilteredQueue<T> {
  const byId = new Map(catalogue.map(song => [song.id, song]));
  const currentId = queue[queueIndex]?.id;
  const oldToNew: number[] = [];
  const kept: T[] = [];
  queue.forEach((track, index) => {
    const song = byId.get(track.id);
    if (song && !songAllowed(after, song)) oldToNew[index] = -1;
    else { oldToNew[index] = kept.length; kept.push(track); }
  });
  const present = new Set(kept.map(track => track.id));
  const added = catalogue
    .filter(song => !present.has(song.id) && songAllowed(after, song) && !songAllowed(before, song)
      && (!playlistIds || playlistIds.includes(song.id)))
    .map(toTrack);
  const next = [...kept, ...added];
  const found = currentId ? next.findIndex(track => track.id === currentId) : -1;
  const order = shuffleOrder
    ? [...shuffleOrder.map(index => oldToNew[index]).filter((index): index is number => index !== undefined && index !== -1),
      ...added.map((_, i) => kept.length + i)]
    : null;
  return { queue: next, queueIndex: found === -1 ? 0 : found, shuffleOrder: order };
}
