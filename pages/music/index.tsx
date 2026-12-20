export { default } from '@/components/music/MusicPage';
import { indexSongAlbums, type MusicPageProps } from '@/lib/music/songLookup';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { getAllSongModalLookup, writeLyricsFilesToPublic, type SongModalLookupEntry } from '@/lib/music/albumsDataServer';
import { withContentPage, withPageRows } from '@/lib/content/server';

export const getStaticProps = withPageRows(withContentPage<MusicPageProps>("/music", async () => {
  // Written exactly once, here -- see writeLyricsFilesToPublic's own
  // comment in albumsDataServer.ts for why this page specifically, and
  // why writing to public/ from within getStaticProps is safe for a
  // static export build.
  //
  // This body only ever runs while prerendering or in local development:
  // withContentPage serves the published release at runtime, and listing the route
  // in this route’s policy excludes data/ and public/ from the function's
  // file trace. So the ISR function neither traces the local data tree nor tries to
  // rewrite public/ on Vercel's read-only filesystem -- the two things the previous
  // plain-static version of this page existed to avoid.
  writeLyricsFilesToPublic();
  const songLookup = getAllSongModalLookup();
  return { props: { songLookup } };
}, { revalidate: 3600, finalize: async props => {
  if (props.albumLookup) return props;
  return { ...props, ...indexSongAlbums(await withAlbumIds(props.songLookup)) };
} }), ['songLookup', 'albumLookup']);

async function withAlbumIds(songs: SongModalLookupEntry[]) {
  if (songs.every(song => song.albumId)) return songs;
  const discover = await readPublishedContentPageProps<Pick<import('@/lib/music/albumsDataServer').DiscoverPageData, 'songs' | 'pendingSongs'>>('/music/discover');
  const rows = [...(Array.isArray(discover?.songs) ? discover.songs : []), ...(Array.isArray(discover?.pendingSongs) ? discover.pendingSongs : [])];
  const albums = new Map(rows.map(song => [('videoId' in song ? song.videoId : 'msr:' + song.songId) + '/' + song.albumName, song.albumId]));
  return songs.map(song => {
    const id = albums.get(song.videoId + '/' + song.albumName);
    return id ? { ...song, albumId: id } : song;
  });
}
