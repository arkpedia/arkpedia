import PageMeta from '@/components/layout/PageMeta';
import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { closeWallPage } from '@/lib/nav/pageTrail';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import type { GetStaticProps } from 'next';
import type { HomePageProps } from '@/lib/home/useHomePanels';
import Landship from '@/components/landship/Landship';

// Use the homepage loader with its own route key, release, tables and clock.
// Keep those props at the top level for the site's content and sponsor providers.
export const getStaticProps: GetStaticProps<HomePageProps> = async (context) => {
  const { getStaticProps: loadHome } = await import('./index');
  return loadHome(context);
};

export default function LandshipPage(props: HomePageProps) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!router.isReady) return;
    // A link, redirect or stale browser-history entry can reach the lobby
    // from inside a page. Never mount a second room in the existing one.
    if (window !== window.top) {
      closeWallPage();
      return;
    }
    setReady(true);
  }, [router.isReady]);
  const lobby = process.env.NODE_ENV !== 'development' || router.query.scene !== 'bridge';
  const listed = usePageVisibility().includes('landship');
  return (
    <>
      <PageMeta
        title="Rhodes Island Lobby"
        description="Explore Arkpedia’s events, banners, operators and community updates from inside the 3D Rhodes Island lobby."
        path="/landship"
        noindex={!listed || !lobby}
      />
      {ready && <Landship key={lobby ? 'lobby' : 'bridge'} lobby={lobby} pageProps={props} />}
    </>
  );
}
