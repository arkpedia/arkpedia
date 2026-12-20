import type { Props } from '@/components/music/MusicDiscover';
import { packPageProps } from '@/lib/content/pageRows';
import { getOperatorIconPath, rarityFromIconPath } from '@/lib/operators/operatorIcon';

type Album = Props['albums'][number];
type Recent = Props['recentAlbums'][number];
type Character = Props['characters'][number];
type Song = Props['songs'][number];
type Pending = Props['pendingSongs'][number];
type Reference = string | number;
type TrackRow<T> = Omit<T, 'albumId' | 'characters' | 'origin' | 'artist' | 'linkedArtists'> & {
  albumId: Reference;
  characters: Reference[] | 0;
  origin: string[] | 0;
  artist: Reference | null;
  linkedArtists?: Reference[];
};

interface DiscoverWire extends Omit<Props, 'songs' | 'pendingSongs' | 'albums' | 'characters' | 'recentAlbums' | 'lyricIds'> {
  __discoverAlbums: 2;
  songs: TrackRow<Song>[];
  pendingSongs: TrackRow<Pending>[];
  albums: (Omit<Album, 'albumAltName' | 'coverPath'> & { albumAltName: string | null; coverPath: string | null | 0 })[];
  characters: (Omit<Character, 'artPath'> & { artPath: Reference | null })[];
  recentAlbums: (Recent | [album: number, playable: boolean])[];
  lyricIds: Reference[];
}

function albumCover({ albumId, albumName, game }: Pick<Album, 'albumId' | 'albumName' | 'game'>) {
  return '/album-covers/' + (game === 'endfield' ? albumId : albumName.replaceAll(' ', '_')) + '_cover.webp';
}

function recentAlbum({ albumId, albumName, albumAltName, game, coverPath, releaseDate }: Album, playable: boolean): Recent {
  return { albumId, albumName, albumAltName, ...(game ? { game } : {}), coverPath, releaseDate, playable };
}

function portrait({ name, artPath }: Character) {
  if (artPath?.includes('-star-icons/')) {
    try {
      const rarity = rarityFromIconPath(artPath);
      if (rarity && getOperatorIconPath({ name, rarity }) === artPath) return rarity;
    } catch { /* Keep custom folders and legacy names that cannot be URI encoded. */ }
  }
  return artPath;
}

const text = (value: unknown): value is string => typeof value === 'string';
const path = (value: unknown) => value === null || text(value);
const labels = (values: unknown): values is string[] => Array.isArray(values) && values.every(text);
const track = (song: Song | Pending) => song && text(song.albumId) && text(song.title) && text(song.albumName)
  && path(song.coverPath) && path(song.altTitle) && song.altTitle !== '' && path(song.artist)
  && labels(song.characters) && labels(song.origin) && (song.linkedArtists === undefined || labels(song.linkedArtists));

/** Keep the combined catalogue in release order for search and the player in either edition.
 * References use the same page's lists. Unmatched IDs, spellings and art stay literal. */
export function encodeDiscoverProps(props: Props) {
  if (!Array.isArray(props.albums) || !props.albums.every(a => a && text(a.albumId) && text(a.albumName) && text(a.albumAltName) && path(a.coverPath))
    || !Array.isArray(props.songs) || !props.songs.every(s => track(s) && text(s.videoId))
    || !Array.isArray(props.pendingSongs) || !props.pendingSongs.every(track)
    || !Array.isArray(props.characters) || !props.characters.every(c => c && text(c.name) && path(c.artPath))
    || !Array.isArray(props.artists) || !props.artists.every(a => a && text(a.name))
    || !Array.isArray(props.recentAlbums) || !props.recentAlbums.every(a => a && text(a.albumId) && typeof a.playable === 'boolean')
    || !labels(props.lyricIds)) return packPageProps(props, ['songs']);

  const albums = new Map(props.albums.map((a, i) => [a.albumId, i]));
  const characters = new Map(props.characters.map((c, i) => [c.name, i]));
  const artists = new Map(props.artists.map((a, i) => [a.name, i]));
  const videos = new Map(props.songs.map((s, i) => [s.videoId, i]));
  const artist = (name: string) => artists.get(name) ?? name;
  function compact<T extends Song | Pending>(song: T): TrackRow<T> {
    const i = albums.get(song.albumId);
    const shared = i !== undefined && props.albums[i].albumAltName === song.albumName && props.albums[i].coverPath === song.coverPath;
    return {
      ...song,
      ...(shared ? { albumId: i, albumName: '', coverPath: null } : {}),
      altTitle: song.altTitle === song.title ? '' : song.altTitle,
      characters: song.characters.length ? song.characters.map(name => characters.get(name) ?? name) : 0,
      origin: song.origin.length ? song.origin : 0,
      artist: song.artist === null ? null : artist(song.artist),
      ...(song.linkedArtists && { linkedArtists: song.linkedArtists.map(artist) }),
    };
  }

  const wire: DiscoverWire = {
    ...props,
    __discoverAlbums: 2,
    albums: props.albums.map(a => ({
      ...a, albumAltName: a.albumAltName === a.albumName ? null : a.albumAltName,
      coverPath: a.coverPath === albumCover(a) ? 0 : a.coverPath,
    })),
    recentAlbums: props.recentAlbums.map(a => {
      const i = albums.get(a.albumId);
      return i !== undefined && JSON.stringify(recentAlbum(props.albums[i], a.playable)) === JSON.stringify(a) ? [i, a.playable] : a;
    }),
    characters: props.characters.map(c => ({ ...c, artPath: portrait(c) })),
    songs: props.songs.map(compact),
    pendingSongs: props.pendingSongs.map(compact),
    lyricIds: props.lyricIds.map(id => videos.get(id) ?? id),
  };
  const packed = packPageProps(wire, ['songs', 'pendingSongs', 'albums', 'artists', 'characters']);
  return '__rowFields' in packed && packed.__rowFields.includes('songs') ? packed : props;
}

export function restoreDiscoverProps(props: Props | (Props & { __discoverAlbums: true }) | DiscoverWire): Props {
  if (!('__discoverAlbums' in props)) return props;
  if (props.__discoverAlbums === true) {
    // Older Next responses referenced albums by ID and only packed video rows.
    const { __discoverAlbums, ...page } = props;
    const albums = new Map(page.albums.map(album => [album.albumId, album]));
    return { ...page, songs: page.songs.map(song => {
      const album = song.albumName === '' && albums.get(song.albumId);
      return { ...song, ...(album && { albumName: album.albumAltName, coverPath: album.coverPath }),
        altTitle: song.altTitle === '' ? song.title : song.altTitle };
    }) };
  }

  const { __discoverAlbums, ...page } = props;
  const albums = page.albums.map(a => ({
    ...a, albumAltName: a.albumAltName ?? a.albumName, coverPath: a.coverPath === 0 ? albumCover(a) : a.coverPath,
  }));
  const characters = page.characters.map(c => ({
    ...c, artPath: typeof c.artPath === 'number' ? getOperatorIconPath({ name: c.name, rarity: c.artPath }) : c.artPath,
  }));
  const artist = (ref: Reference) => typeof ref === 'number' ? page.artists[ref].name : ref;
  function expand<T extends Song | Pending>(row: TrackRow<T>) {
    const album = typeof row.albumId === 'number' ? albums[row.albumId] : null;
    return {
      ...row,
      ...(album && { albumId: album.albumId, albumName: album.albumAltName, coverPath: album.coverPath }),
      altTitle: row.altTitle === '' ? row.title : row.altTitle,
      characters: row.characters ? row.characters.map(ref => typeof ref === 'number' ? characters[ref].name : ref) : [],
      origin: row.origin || [],
      artist: row.artist === null ? null : artist(row.artist),
      ...(row.linkedArtists && { linkedArtists: row.linkedArtists.map(artist) }),
    } as T;
  }
  return {
    ...page, albums, characters,
    recentAlbums: page.recentAlbums.map(a => Array.isArray(a) ? recentAlbum(albums[a[0]], a[1]) : a),
    songs: page.songs.map(row => expand<Song>(row)),
    pendingSongs: page.pendingSongs.map(row => expand<Pending>(row)),
    lyricIds: page.lyricIds.map(id => typeof id === 'number' ? page.songs[id].videoId : id),
  };
}
