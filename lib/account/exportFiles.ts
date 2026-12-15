import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { BACKUP_STORES, formatBackup, parseBackup, type ParsedBackup } from './backup';
import { MAX_IMPORT_BYTES } from '@/lib/planner/untrusted';
import { MUSIC_PLAYLISTS_EVENT, musicPlaylistsKey, readPlaylists } from '@/lib/music/musicPlaylists';
import { MUSIC_FAVORITES_EVENT, musicFavoritesKey, readMusicFavorites } from '@/lib/music/musicFavorites';
import { formatMusicData, parseMusicData } from '@/lib/music/musicData';
import { formatStoryFile, parseStoryFile, readStoryProgress, STORY_PROGRESS_EVENT, STORY_PROGRESS_KEY } from '@/lib/story/storyProgress';
import { SaidError } from '@/lib/i18n/said';

/** Why an export archive could not be written or read, by kind (the account page words each: components/account). */
export type ExportKind = 'archive.fileTooLarge' | 'archive.tooLarge' | 'archive.wrongFiles' | 'archive.missingFiles' | 'archive.playerDamaged' | 'archive.wrongPlayer';
/** Thrown with one of the kinds above; its text stays the English. */
export class ExportError extends SaidError<ExportKind> {}

export const EXPORT_NAMES = ['arkpedia-player-data.json', 'arkpedia-music-playlists.json', 'arkpedia-story-progress.json'] as const;
export const MAX_ARCHIVE_BYTES = 3 * MAX_IMPORT_BYTES;
export function exportDataFiles(storage: Pick<Storage, 'getItem'>, now = new Date()): Record<string, string> {
  const separate = new Set([musicPlaylistsKey('arknights'), musicFavoritesKey('arknights'), STORY_PROGRESS_KEY]);
  return {
    [EXPORT_NAMES[0]]: formatBackup(storage, now, BACKUP_STORES.filter(store => !separate.has(store.key)).map(store => store.key)),
    [EXPORT_NAMES[1]]: formatMusicData(readPlaylists(storage, 'arknights'), [...readMusicFavorites(storage, 'arknights')]),
    [EXPORT_NAMES[2]]: formatStoryFile(readStoryProgress(storage), now),
  };
}
export function exportDataArchive(storage: Pick<Storage, 'getItem'>, now = new Date()): Uint8Array {
  const files = exportDataFiles(storage, now);
  // Ensure what we offer can be imported with the same size/format limits.
  for (const text of Object.values(files)) if (strToU8(text).length > MAX_IMPORT_BYTES) throw new ExportError('archive.fileTooLarge', 'One of your data files is too large to export.');
  parseBackup(files[EXPORT_NAMES[0]]);
  parseMusicData(files[EXPORT_NAMES[1]]);
  parseStoryFile(files[EXPORT_NAMES[2]]);
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])), { level: 6 });
}
/** All three files validate before any storage write. No arbitrary archive entries are inflated. */
export function parseDataArchive(bytes: Uint8Array): ParsedBackup {
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new ExportError('archive.tooLarge', 'This archive is too large.');
  const seen = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, { filter: file => {
    total += file.originalSize;
    if (!(EXPORT_NAMES as readonly string[]).includes(file.name) || seen.has(file.name) || file.originalSize > MAX_IMPORT_BYTES || total > MAX_ARCHIVE_BYTES) throw new ExportError('archive.wrongFiles', 'Choose an Arkpedia export containing the three JSON data files.');
    seen.add(file.name);
    return true;
  } });
  if (seen.size !== 3) throw new ExportError('archive.missingFiles', 'The archive must contain player, music and story data.');
  const text = (name: string) => strFromU8(files[name]);
  const player = parseBackup(text(EXPORT_NAMES[0]));
  if (!player || player === 'invalid') throw new ExportError('archive.playerDamaged', 'The player data file is damaged or unsupported.');
  const music = parseMusicData(text(EXPORT_NAMES[1]));
  const progress = parseStoryFile(text(EXPORT_NAMES[2]));
  if (player.stores.some(store => [musicPlaylistsKey('arknights'), musicFavoritesKey('arknights'), STORY_PROGRESS_KEY].includes(store.key))) throw new ExportError('archive.wrongPlayer', 'The player file contains data belonging to another file.');
  return { ...player, stores: [...player.stores,
    { key: musicPlaylistsKey('arknights'), label: 'music playlists', raw: JSON.stringify(music.playlists), event: MUSIC_PLAYLISTS_EVENT },
    ...(music.favorites ? [{ key: musicFavoritesKey('arknights'), label: 'music favourites', raw: JSON.stringify(music.favorites), event: MUSIC_FAVORITES_EVENT }] : []),
    { key: STORY_PROGRESS_KEY, label: 'story progress', raw: JSON.stringify(progress), event: STORY_PROGRESS_EVENT },
  ] };
}
