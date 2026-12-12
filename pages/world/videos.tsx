import { withSiteTables } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import type { YouTubeVideo } from '@/lib/music/youtube';
import { placedCommunityVideos } from '@/lib/dashboard/readerVideoPlacements';
import { communityVideoSource } from '@/lib/music/communityVideoSource';
import { loadVideoDiscoveryContext } from '@/lib/music/youtubeContextServer';
import type { VideoDiscoveryContext } from '@/lib/music/youtubeRelevance';
import { useReaderClock } from '@/lib/time/readerClock';
import YouTubeVideoGallery from '@/components/community/YouTubeVideoGallery';
import SearchInput from '@/components/ui/SearchInput';
import { useQueryState } from '@/lib/hooks/useQueryState';
import WorldFeedLinks from '@/components/world/WorldFeedLinks';
import PageHeader from '@/components/ui/PageHeader';
import { WORLD_TEXT } from '@/components/world/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Props {
  videos: YouTubeVideo[];
  videoContext: VideoDiscoveryContext;
  now: number;
}

export default function VideosPage({ videos, videoContext, now }: Props) {
  const [query, setQuery] = useQueryState('q');
  const t = useSiteText(WORLD_TEXT);
  const clock = useReaderClock(now, { tickMs: 60_000, onFocus: true });
  return (
    <>
      <PageMeta title={t('videos.title')} description={t('videos.description')} path="/community/videos" />

      <PageHeader actions={<WorldFeedLinks />} trail={[{ href: '/world', label: t('page.heading') }]} title={t('videos.heading')} sub={t('videos.sub', { count: videos.length })} />

      <main className="world-feed">
        {/* In the gallery's toolbar, beside the category select, as on the World page's YouTube
            section: on its own it ran the frame's full width and sat flush on the select. */}
        <YouTubeVideoGallery videos={videos} query={query} now={clock} context={videoContext} grouped={false}
          toolbarStart={<SearchInput label={t('youtube.search')} placeholder={t('youtube.searchPlaceholder')} value={query} onChange={setQuery} />} />
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = async (context) => {
  const now = Date.now();
  const [videos, videoContext] = await Promise.all([
    communityVideoSource(context).then(placedCommunityVideos), loadVideoDiscoveryContext(now),
  ]);
  return { props: await withSiteTables({ videos, videoContext, now }), revalidate: 1500 };
};
