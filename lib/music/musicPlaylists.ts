import { MUSIC_FAVORITES_EVENT, MUSIC_FAVORITES_KEY, readMusicFavorites } from './musicFavorites';
import { isStoredTrackId } from './trackId';
import { SaidError } from '@/lib/i18n/said';

/** Portable Arkpedia playlists: stable track ids (YouTube video ids, or msr:<cid> for a song that
 *  plays from Monster Siren, lib/music/trackId.ts) in the reader's chosen order. */
export const MUSIC_PLAYLISTS_KEY = 'arkpedia.music-playlists.v1';
export const MUSIC_PLAYLISTS_EVENT = 'arkpediaMusicPlaylistsChanged';
export const FAVORITES_PLAYLIST_ID = 'arkpedia-favourites';
export const FAVORITES_PLAYLIST_NAME = 'Favourites';
export const isFavoritesPlaylistName = (name: string) => /^(favourites|favorites)$/i.test(name.trim());
export const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
export interface MusicPlaylist { id: string; name: string; tracks: string[] }
/** Why a playlist or a playlist file was refused, which the page words (components/music/strings.ts
 *  `playlistError.<kind>`); the error's message stays English for the account backup's own report. */
export type PlaylistProblem = 'tooMany' | 'invalid' | 'tooManySongs' | 'tooLarge' | 'notJson' | 'unsupported' | 'unsavable' | 'missing' | 'favorites';
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function validatePlaylists(value: unknown): MusicPlaylist[] {
  if (!Array.isArray(value) || value.length > 200) throw new SaidError<PlaylistProblem>('tooMany', 'A playlist file can hold up to 200 playlists.');
  const ids = new Set<string>();
  let total = 0;
  return value.map(item => {
    if (!object(item) || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(item.id) || ids.has(item.id)
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100
      || !Array.isArray(item.tracks) || item.tracks.length > 5000
      || !item.tracks.every(isStoredTrackId)) {
      throw new SaidError<PlaylistProblem>('invalid', 'This file contains an invalid playlist.');
    }
    total += item.tracks.length;
    if (total > 50000) throw new SaidError<PlaylistProblem>('tooManySongs', 'Save up to 50,000 songs across your playlists.');
    ids.add(item.id);
    return { id: item.id, name: item.name.trim(), tracks: [...new Set(item.tracks as string[])] };
  });
}
export function parsePlaylistFile(text: string): MusicPlaylist[] {
  if (text.length > MAX_PLAYLIST_BYTES) throw new SaidError<PlaylistProblem>('tooLarge', 'Choose a playlist file smaller than 2 MB.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new SaidError<PlaylistProblem>('notJson', 'Choose an Arkpedia playlist JSON file.'); }
  if (!object(value) || value.kind !== 'arkpedia-music-playlists' || value.version !== 1) {
    throw new SaidError<PlaylistProblem>('unsupported', 'This is not a supported Arkpedia playlist file.');
  }
  return validatePlaylists(value.playlists);
}
export function formatPlaylistFile(playlists: MusicPlaylist[]): string {
  return JSON.stringify({ kind: 'arkpedia-music-playlists', version: 1, playlists: validatePlaylists(playlists) }, null, 2);
}
function readStoredPlaylists(storage: Pick<Storage, 'getItem'>): MusicPlaylist[] {
  try { return validatePlaylists(JSON.parse(storage.getItem(MUSIC_PLAYLISTS_KEY) ?? '[]')); } catch { return []; }
}
/** Favourites is always present and derives its songs from the same storage as the hearts. */
export function readPlaylists(storage: Pick<Storage, 'getItem'>): MusicPlaylist[] {
  return [{ id: FAVORITES_PLAYLIST_ID, name: FAVORITES_PLAYLIST_NAME,
    tracks: [...readMusicFavorites(storage)].filter(isStoredTrackId) },
    ...readStoredPlaylists(storage).filter(p => p.id !== FAVORITES_PLAYLIST_ID)];
}
/** Promote old manually saved favourites once, without losing their songs. */
export function initializeFavoritesPlaylist(storage: Pick<Storage, 'getItem' | 'setItem'>): MusicPlaylist[] {
  let stored: MusicPlaylist[];
  try { stored = validatePlaylists(JSON.parse(storage.getItem(MUSIC_PLAYLISTS_KEY) ?? '[]')); }
  catch { return readPlaylists(storage); } // Never overwrite an unreadable existing store during setup.
  if (stored.some(p => p.id === FAVORITES_PLAYLIST_ID)) return readPlaylists(storage);
  const legacy = stored.filter(p => isFavoritesPlaylistName(p.name));
  const [favorites] = readPlaylists(storage);
  return writePlaylists(storage, [{ ...favorites, tracks: [...new Set([...favorites.tracks, ...legacy.flatMap(p => p.tracks)])] },
    ...stored.filter(p => !isFavoritesPlaylistName(p.name))]);
}
/** Keep the permanent favourites list and hearts together when editing or importing playlists. */
export function writePlaylists(storage: Pick<Storage, 'getItem' | 'setItem'>, next: MusicPlaylist[]): MusicPlaylist[] {
  const lists = validatePlaylists(next);
  const favorites = lists.find(p => p.id === FAVORITES_PLAYLIST_ID) ?? readPlaylists(storage)[0];
  const normalized = validatePlaylists([{ ...favorites, name: FAVORITES_PLAYLIST_NAME }, ...lists.filter(p => p.id !== FAVORITES_PLAYLIST_ID)]);
  storage.setItem(MUSIC_PLAYLISTS_KEY, JSON.stringify(normalized));
  storage.setItem(MUSIC_FAVORITES_KEY, JSON.stringify(favorites.tracks));
  return normalized;
}
/** Append to selected playlists without reordering tracks or adding duplicates. */
export function addSongToPlaylists(existing: MusicPlaylist[], selected: string[], videoId: string): MusicPlaylist[] {
  if (!isStoredTrackId(videoId)) throw new SaidError<PlaylistProblem>('unsavable', 'This song could not be saved.');
  if (selected.some(id => !existing.some(p => p.id === id))) throw new SaidError<PlaylistProblem>('missing', 'A selected playlist no longer exists. Choose another playlist.');
  const ids = new Set(selected);
  return validatePlaylists(existing.map(p => ids.has(p.id) && !p.tracks.includes(videoId) ? { ...p, tracks: [...p.tracks, videoId] } : p));
}
/** Imports are additive. Reimporting the same content is harmless; changed copies get new IDs. */
export function mergePlaylists(existing: MusicPlaylist[], incoming: MusicPlaylist[], newId: () => string): { playlists: MusicPlaylist[]; added: number } {
  const playlists = [...existing];
  let favoritesUpdated = 0;
  for (const item of incoming) {
    if (item.id === FAVORITES_PLAYLIST_ID) {
      const index = playlists.findIndex(p => p.id === FAVORITES_PLAYLIST_ID);
      if (index >= 0) {
        const current = playlists[index];
        const tracks = [...new Set([...current.tracks, ...item.tracks])];
        if (tracks.length !== current.tracks.length) {
          playlists[index] = { ...current, tracks };
          favoritesUpdated = 1;
        }
        continue;
      }
    }
    if (playlists.some(p => (p.name === item.name || (p.name.startsWith(`${item.name.slice(0, 90)} (`) && / \(\d+\)$/.test(p.name))) && JSON.stringify(p.tracks) === JSON.stringify(item.tracks))) continue;
    let id = item.id;
    while (playlists.some(p => p.id === id)) id = newId();
    let name = item.name;
    let suffix = 2;
    while (playlists.some(p => p.name === name)) name = `${item.name.slice(0, 90)} (${suffix++})`;
    playlists.push({ ...item, id, name });
  }
  validatePlaylists(playlists);
  return { playlists, added: playlists.length - existing.length + favoritesUpdated };
}

/** What adding lists to the stored ones makes, without saving it: the playlist dialog's import
 *  (components/music/MusicPlaylists.tsx) and the Endfield hand-over (lib/music/musicHandover.ts)
 *  both merge this way. `favorites` are hearts a file carries apart from its lists (a backup's). */
export interface PlaylistImport {
  playlists: MusicPlaylist[];
  /** mergePlaylists' count: the new lists, plus one if Favourites gained songs. */
  added: number;
  newPlaylists: number;
  newFavourites: number;
}
export function planPlaylistImport(latest: MusicPlaylist[], incoming: MusicPlaylist[], favorites: readonly string[] | undefined,
  newId: () => string): PlaylistImport {
  const before = latest[0]?.id === FAVORITES_PLAYLIST_ID ? latest[0].tracks.length : 0;
  const start = favorites && latest[0]?.id === FAVORITES_PLAYLIST_ID
    ? [{ ...latest[0], tracks: [...new Set([...latest[0].tracks, ...favorites])] }, ...latest.slice(1)] : latest;
  const merged = mergePlaylists(start, incoming, newId);
  const after = merged.playlists.find(p => p.id === FAVORITES_PLAYLIST_ID)?.tracks.length ?? 0;
  return { playlists: merged.playlists, added: merged.added, newPlaylists: merged.playlists.length - latest.length, newFavourites: after - before };
}
/** Store the lists and tell the player (its hearts) and every list on the page: without the
 *  favourites event the player's next ♥ would write its older set back over them. */
export function savePlaylists(storage: Pick<Storage, 'getItem' | 'setItem'>, next: MusicPlaylist[]): MusicPlaylist[] {
  const saved = writePlaylists(storage, next);
  window.dispatchEvent(new Event(MUSIC_FAVORITES_EVENT));
  window.dispatchEvent(new Event(MUSIC_PLAYLISTS_EVENT));
  return saved;
}

export const playlistHref =(id: string) => `/music?view=library&playlist=${encodeURIComponent(id)}`;
