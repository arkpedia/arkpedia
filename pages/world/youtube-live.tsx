import { withSiteTables } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { enrichWithLiveStatus, YouTubeVideo } from '@/lib/music/youtube';
import { getLatestVideos } from '@/lib/music/youtubeFeedsServer';
import { resolvedYouTubeChannels, VIDEOS_PER_CHANNEL } from '@/lib/music/youtubeConfig';
import { filterArknightsVideos } from '@/lib/music/contentFilter';
import { VideoCard } from '@/components/community/StreamCards';
import WorldFeedLinks from '@/components/world/WorldFeedLinks';
import PageHeader from '@/components/ui/PageHeader';
import { WORLD_TEXT } from '@/components/world/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Props {
  liveNow: YouTubeVideo[];
  hasYouTubeApiKey: boolean;
}

export default function YouTubeLivePage({ liveNow, hasYouTubeApiKey }: Props) {
  const t = useSiteText(WORLD_TEXT);
  return (
    <>
      <PageMeta title={t('youtubeLive.title')} description={t('youtubeLive.description')} path="/community/youtube-live" />

      <PageHeader actions={<WorldFeedLinks />} trail={[{ href: '/world', label: t('page.heading') }]} title={t('youtubeLive.heading')}
        sub={hasYouTubeApiKey ? t('youtubeLive.live', { count: liveNow.length }) : t('youtubeLive.fallback')} />

      <main className="world-feed">
        {liveNow.length === 0 ? (
          <div className="waiting-box world-feed-empty">
            <div>
              <h2>{t(hasYouTubeApiKey ? 'youtubeLive.none' : 'live.unavailable')}</h2>
              {!hasYouTubeApiKey && <p className="hint">{t('live.unavailableNote')}</p>}
            </div>
            <Link href="/world/videos" className="ghost">{t('youtubeLive.browse')}</Link>
          </div>
        ) : (
          <div className="video-grid">
            {liveNow.map((v) => (
              <VideoCard key={v.videoId} v={v} live />
            ))}
          </div>
        )}
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = async (context) => {
  const rawVideos = await getLatestVideos(await resolvedYouTubeChannels(), VIDEOS_PER_CHANNEL, context);
  const youtubeApiKey = process.env.YOUTUBE_API_KEY;
  const enriched = await enrichWithLiveStatus(rawVideos, youtubeApiKey);
  const liveNow = filterArknightsVideos(enriched.filter((v) => v.liveStatus === 'live'));

  return {
    props: await withSiteTables({ liveNow, hasYouTubeApiKey: Boolean(youtubeApiKey) }),
    revalidate: 1500,
  };
};
