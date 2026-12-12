import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { WORLD_TEXT } from './strings';

export default function WorldFeedLinks() {
  const { pathname } = useRouter();
  const text = useSiteText(WORLD_TEXT);
  const discovery = usePageDiscovery();
  const feeds = [
    ['/world/videos', text('videos.heading')],
    ['/world/twitch', text('twitchPage.heading')],
    ['/world/youtube-live', text('youtubeLive.heading')],
  ].filter(([href]) => href === pathname || pageIsDisclosed(href, discovery));
  if (feeds.length < 2) return null;
  return <nav className="tabs" aria-label={text('page.sections')}>
    {feeds.map(([href, label]) => <Link prefetch={false} key={href} className="tab" href={href}
      aria-current={href === pathname ? 'page' : undefined}>{label}</Link>)}
  </nav>;
}
