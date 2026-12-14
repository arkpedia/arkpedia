import type { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import MusicPage, { type Props } from '@/components/music/MusicPage';
import { songLookup } from '../lib/music';

export const getStaticProps: GetStaticProps<Props> = () => ({ props: { songLookup } });

export default function Music(props: Props) {
  const router = useRouter();
  // Bookmarks from the former album grid and tracks tab use the same recording IDs.
  useEffect(() => {
    if (!router.isReady) return;
    const { album, q, view } = router.query;
    if (typeof album === 'string' || view === 'albums') {
      const facet = typeof album === 'string' ? { facet: 'album:' + album } : {};
      void router.replace({ pathname: '/music/discover', query: { ...facet, ...(!album && q ? { q } : {}) } });
    } else if (view === 'tracks') {
      void router.replace({ pathname: '/music', query: { ...router.query, view: 'library' } }, undefined, { shallow: true });
    }
  }, [router]);
  return <MusicPage {...props} />;
}
