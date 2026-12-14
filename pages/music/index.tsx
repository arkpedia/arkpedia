export { default } from '@/components/music/MusicPage';
import type { Props } from '@/components/music/MusicPage';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { GetStaticProps } from 'next';
import { getAllSongModalLookup, writeLyricsFilesToPublic } from '@/lib/music/albumsDataServer';
import { withContentPage } from '@/lib/content/server';

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/music", async () => {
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
  if (props.songLookup.every(song => song.albumId)) return props;
  const discover = await readPublishedContentPageProps<Pick<import('@/lib/music/albumsDataServer').DiscoverPageData, 'songs' | 'pendingSongs'>>('/music/discover');
  const rows = [...(Array.isArray(discover?.songs) ? discover.songs : []), ...(Array.isArray(discover?.pendingSongs) ? discover.pendingSongs : [])];
  const albums = new Map(rows.map(song => [('videoId' in song ? song.videoId : 'msr:' + song.songId) + '/' + song.albumName, song.albumId]));
  return { ...props, songLookup: props.songLookup.map(song => {
    const id = albums.get(song.videoId + '/' + song.albumName);
    return id ? { ...song, albumId: id } : song;
  }) };
} });
