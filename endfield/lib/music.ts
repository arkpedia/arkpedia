// Build-time only. Publish exactly the same rows the Arkpedia player reads.
import albums from '@/data/endfield-albums.json';
import { catalogueAlbums, songsFromAlbums } from '@/lib/music/albumsData';
import type { SongModalLookupEntry } from '@/lib/music/albumsDataServer';
import { projectMusicCatalogue } from '@/lib/music/musicCatalogue';

export const endfieldAlbums = catalogueAlbums([], albums);
const songs = songsFromAlbums(endfieldAlbums);
export const musicCatalogue = projectMusicCatalogue(songs);
export const songLookup: SongModalLookupEntry[] = songs.map(({ videoId, title, albumId, albumName, coverPath, credits }) => ({
  videoId, title, albumId, albumName, coverPath, credits, hasLyrics: false,
}));
