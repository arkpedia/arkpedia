import type { GetStaticPropsContext } from 'next';
import { loadVideoArchive } from './youtubeArchiveServer';
import { enrichWithLiveStatus } from './youtube';
import { resolvedYouTubeChannels, VIDEOS_PER_CHANNEL } from './youtubeConfig';
import { filterDiscoveryVideos } from './youtubeDiscovery';
import { getLatestVideos } from './youtubeFeedsServer';

export async function communityVideoSource(context?: Pick<GetStaticPropsContext, 'revalidateReason'>) {
  const [raw, archive] = await Promise.all([getLatestVideos(await resolvedYouTubeChannels(), VIDEOS_PER_CHANNEL, context), loadVideoArchive()]);
  const enriched = await enrichWithLiveStatus(raw, process.env.YOUTUBE_API_KEY);
  return filterDiscoveryVideos([...enriched, ...archive].filter(video => !video.isLivestream));
}
