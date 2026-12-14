import type { GetStaticProps } from 'next';
import type { Props } from '@/components/music/MusicDiscover';
import { discoverPageData } from '@/lib/music/albumsDataServer';
import { endfieldAlbums } from '../../lib/music';

export { default } from '@/components/music/MusicDiscover';

export const getStaticProps: GetStaticProps<Props> = () => ({
  props: {
    ...discoverPageData(endfieldAlbums),
    albumPlaylists: Object.fromEntries(endfieldAlbums.filter(album => album.youtubePlaylistId).map(album => [album.albumId, album.youtubePlaylistId!])),
  },
});
