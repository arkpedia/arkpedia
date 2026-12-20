import MusicDiscover, { type Props } from '@/components/music/MusicDiscover';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { encodeDiscoverProps, restoreDiscoverProps } from '@/lib/music/discoverPageData';
import { indexDiscoverCredits, type SongModalLookupEntry, discoverForDisplay, discoverFromRelease, getDiscoverPageData, getAllSongModalLookup } from '@/lib/music/albumsDataServer';

export default Object.assign(MusicDiscover, { restorePageProps: restoreDiscoverProps });

export const getStaticProps = withPageTransport(withContentPage<Props>("/music/discover", async () => {
  const data = getDiscoverPageData();
  return { props: { ...data, lyricIds: getAllSongModalLookup().filter(song => song.hasLyrics).map(song => song.videoId) } };
}, {
  // The live release can be one compiled before pendingSongs and playable existed.
  // The artists and the characters' portraits by this code's rules, whichever release it renders.
  finalize: async props => {
    const display = discoverForDisplay(discoverFromRelease(props));
    // Older catalogues preserve the order within each album in the released rows.
    const positions = new Map<string, number>();
    function withPosition<T extends { albumId: string; albumTrack?: number }>(song: T): T {
      const position = song.albumTrack ?? positions.get(song.albumId) ?? 0;
      positions.set(song.albumId, position + 1);
      return song.albumTrack === undefined ? { ...song, albumTrack: position } : song;
    }
    const ordered = { ...display, songs: display.songs.map(withPosition), pendingSongs: display.pendingSongs.map(withPosition) };
    if (props.lyricIds && props.indexedCredits) return ordered;
    const music = await readPublishedContentPageProps<{ songLookup: SongModalLookupEntry[] }>('/music');
    const lookup = music?.songLookup ?? [];
    return {
      ...ordered,
      ...(!props.indexedCredits && indexDiscoverCredits(ordered.songs, ordered.pendingSongs, lookup)),
      lyricIds: props.lyricIds ?? lookup.filter(song => song.hasLyrics).map(song => song.videoId),
    };
  },
}), encodeDiscoverProps);
