import type { Props } from '@/components/music/MusicDiscover';
import { packPageProps } from '@/lib/content/pageRows';

type DiscoverWire = Props & { __discoverAlbums: true };
const byId = (albums: Props['albums']) => new Map(albums.map(album => [album.albumId, album]));

/** Discover already sends the browse albums for both games. Only reference
 * one when it supplies the exact label and cover the song would display. */
export function encodeDiscoverProps(props: Props) {
  if (!Array.isArray(props.albums) || props.albums.some(album => !album) ||
      !Array.isArray(props.songs) || props.songs.some(song =>
        !song || typeof song.title !== 'string' || typeof song.albumId !== 'string' ||
        !song.albumName || typeof song.albumName !== 'string' || song.altTitle === '' ||
        (song.altTitle != null && typeof song.altTitle !== 'string'))) {
    return packPageProps(props, ['songs']);
  }

  const albums = byId(props.albums);
  const songs = props.songs.map(song => {
    const album = albums.get(song.albumId);
    const row = { ...song };
    if (album && song.albumName === album.albumAltName && song.coverPath !== undefined && song.coverPath === album.coverPath) {
      row.albumName = '';
      row.coverPath = null;
    }
    if (song.altTitle === song.title) row.altTitle = '';
    return row;
  });
  const wire: DiscoverWire = { ...props, songs, __discoverAlbums: true };
  const packed = packPageProps(wire, ['songs', 'artists', 'characters']);
  return '__rowFields' in packed && packed.__rowFields.includes('songs') ? packed : props;
}

export function restoreDiscoverProps(props: Props | DiscoverWire): Props {
  if (!('__discoverAlbums' in props)) return props;
  const { __discoverAlbums, ...page } = props;
  const albums = byId(page.albums);
  // The encoder only marks packed song lists. These are newly unpacked rows,
  // so filling them does not modify the cached navigation response.
  for (const song of page.songs) {
    if (song.albumName === '') {
      const album = albums.get(song.albumId)!;
      song.albumName = album.albumAltName;
      song.coverPath = album.coverPath;
    }
    if (song.altTitle === '') song.altTitle = song.title;
  }
  return page;
}
