import { watchPrivacyWithdrawal } from '@/lib/privacy/preferences';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@/styles/core/shared.css';
import '@/styles/core/arkpedia-theme.css';
import '@/styles/core/nav.css';
import '@/styles/core/account-navigation.css';
import '@/styles/search/search.css';
import '@/styles/operators/roster.css';
import '@/styles/operators/operator-detail.css';
import '@/styles/home/front.css';
import '@/styles/ui/sponsored-slot.css';
import '@/styles/core/motion.css';
import '../theme.css';
import { watchRouteMotion } from '@/lib/nav/routeMotion';
import { watchScrollRestoration } from '@/lib/nav/scrollRestoration';
import { watchImageArrivals } from '@/lib/ui/imageArrival';
import { ContentTablesContext } from '@/lib/content/context';
import { useLiveCampaigns } from '@/lib/sponsors/useLiveCampaigns';
import Navigation, { Footer } from '../components/Navigation';
import { wwwApi } from '../lib/live';

// A fresh visit to the same operator can come from a different filtered list.
// Preserve the exact source for the Back link, including across skill changes.
// A weapon's operators keep the weapon list the same way, across each weapon tried.
interface Return { href: string; label: string }
const operatorSources = {
  key: 'endfield:operator-return',
  enters: (path: string) => path.startsWith('/operators/'),
  lists: new Map([['/', 'Home'], ['/operators', 'Operators'], ['/weapons/operators', 'Compatible operators'], ['/archive', 'Archive']]),
};
const weaponSources = {
  key: 'endfield:weapon-return',
  enters: (path: string) => path === '/weapons/operators',
  lists: new Map([['/weapons', 'Weapons']]),
};

/** Where the page at `url` was opened from, or null when it is not `kind`'s or nobody knows. */
function returnOf({ key, enters, lists }: typeof operatorSources, url: string): Return | null {
  const path = url.split(/[?#]/)[0];
  if (!enters(path)) return null;
  let href = location.pathname + location.search;
  try {
    if (lists.has(location.pathname)) {
      sessionStorage.setItem(key, JSON.stringify({ path, href }));
    } else {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (saved?.path !== path || typeof saved.href !== 'string') return null;
      href = saved.href;
    }
  } catch { /* Without storage, remember the link until reload. */ }
  const label = lists.get(href.split('?')[0]);
  return label ? { href, label } : null;
}

const campaigns = wwwApi('/api/sponsor-campaigns?edition=endfield');

export default function EndfieldApp({ Component, pageProps }: AppProps) {
  const router = useRouter();
  // The banners Admin keeps for this site. None are in the export: a campaign starts and ends on its own.
  const sponsors = useLiveCampaigns(true, campaigns);
  const tables = useMemo(() => sponsors ? { 'sponsor-campaigns': sponsors } : {}, [sponsors]);
  const [operatorReturn, setOperatorReturn] = useState({ href: '/operators', label: 'Operators' });
  const [weaponReturn, setWeaponReturn] = useState({ href: '/weapons', label: 'Weapons' });
  useEffect(() => watchPrivacyWithdrawal(), []);
  useEffect(() => watchImageArrivals(document), []);
  useEffect(() => {
    function entering(url: string) {
      const operator = returnOf(operatorSources, url), weapon = returnOf(weaponSources, url);
      if (operator) setOperatorReturn(operator);
      if (weapon) setWeaponReturn(weapon);
    }
    entering(location.pathname);
    router.events.on('routeChangeStart', entering);
    return () => router.events.off('routeChangeStart', entering);
  }, [router.events]);
  useEffect(() => {
    return watchScrollRestoration(router);
    // The listener persists across navigations and tracks its own current URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.events]);
  // Arkpedia's loading line in the nav for a page slow to come (lib/nav/routeMotion.ts).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => watchRouteMotion(router), [router.events]);

  return <ContentTablesContext.Provider value={tables}>
    <Head>
      {/* The legacy host still transfers saved playlists. Search should list the www pages alone. */}
      <meta key="robots" name="robots" content="noindex" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="description" key="description" content="Browse Arknights: Endfield news, operators, equipment, maps, story artwork and music on Arkpedia." />
    </Head>
      <a className="skip-link" href="#main">Skip to content</a>
      <Navigation />
      {/* The skip link's target, as Arkpedia's PageContent is. No music player here since
          2026-12-15: Endfield's music plays in the one Sound Archive on www (pages/music.tsx). */}
      <div id="page-content" tabIndex={-1} style={{ outline: 'none' }}>
        <Component {...pageProps} operatorReturn={operatorReturn} weaponReturn={weaponReturn} />
      </div>
      <Footer />
  </ContentTablesContext.Provider>;
}
