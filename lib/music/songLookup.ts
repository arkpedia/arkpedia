import type { SongModalLookupEntry } from './albumsDataServer';

type Album = Pick<SongModalLookupEntry, 'albumId' | 'albumName' | 'coverPath'>;
type Track = Omit<SongModalLookupEntry, keyof Album> & { album: number };

export type MusicPageProps =
  | { songLookup: SongModalLookupEntry[]; albumLookup?: never }
  | { songLookup: Track[]; albumLookup: Album[] };

/** Keep every recording in release order, including a track on several albums.
 * Older releases can lack an ID and different editions can give an album separate covers. */
export function indexSongAlbums(songs: SongModalLookupEntry[]) {
  const albumLookup: Album[] = [];
  const indices = new Map<string, number>();
  const songLookup = songs.map(({ albumId, albumName, coverPath, ...track }) => {
    const details = { ...(albumId !== undefined && { albumId }), albumName, coverPath };
    const key = JSON.stringify(details);
    let album = indices.get(key);
    if (album === undefined) {
      album = albumLookup.length;
      indices.set(key, album);
      albumLookup.push(details);
    }
    return { ...track, album };
  });
  return { songLookup, albumLookup };
}

export function restoreSongAlbums(tracks: Track[], albums: Album[]): SongModalLookupEntry[] {
  return tracks.map(({ album, ...track }) => ({ ...track, ...albums[album] }));
}
