import { useId, useMemo, useState, type ReactNode } from 'react';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { VIDEO_TOPICS, discoveryVideoTopic } from '@/lib/music/youtubeDiscovery';
import { currentVideoRelevance, officialRelevanceName, rankDiscoveryVideos, EMPTY_VIDEO_CONTEXT, type VideoDiscoveryContext } from '@/lib/music/youtubeRelevance';
import type { YouTubeVideo } from '@/lib/music/youtube';
import InfoPopover from '@/components/ui/InfoPopover';
import StyledSelect from '@/components/ui/StyledSelect';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { VideoCard } from './StreamCards';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialMaterial } from '@/lib/i18n/useOfficialMaterial';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { COMMUNITY_TEXT } from './strings';

const PREVIEW = 4;
const PAGE = 24;

/** The hub and full video directory share topic rules, filtering and deep links. */
export default function YouTubeVideoGallery({ videos, query, now, context = EMPTY_VIDEO_CONTEXT, grouped = true, toolbarStart, afterToolbar }: { videos: YouTubeVideo[]; query: string; now: number; context?: VideoDiscoveryContext; grouped?: boolean; toolbarStart?: ReactNode; afterToolbar?: ReactNode }) {
  const selectId = useId();
  const text = useSiteText(COMMUNITY_TEXT);
  // Why a video is current names an event, an operator or an outfit: in the game's own name for
  // the reader's language, looked up by the record (never by the shortened English label).
  const material = useOfficialMaterial();
  const names = useOfficialRecordNames();
  const [topicQuery, setTopic] = useQueryState('videoTopic', 'all');
  const topic = VIDEO_TOPICS.some(item => item.value === topicQuery) ? topicQuery : 'all';
  const [page, setPage] = useState({ topic, query, shown: PAGE });
  const shown = page.topic === topic && page.query === query ? page.shown : PAGE;
  const needle = query.trim().toLocaleLowerCase();
  const ranked = useMemo(() => rankDiscoveryVideos(videos, context, now), [videos, context, now]);
  const matches = ranked.filter(video => !needle || `${video.title} ${video.channelLabel}`.toLocaleLowerCase().includes(needle));
  const groups = VIDEO_TOPICS.map(item => ({ ...item, videos: matches.filter(video => discoveryVideoTopic(video) === item.value) }));
  const visibleGroups = groups.filter(group => group.videos.length && (topic === 'all' || group.value === topic))
    .sort((a, b) => currentVideoRelevance(b.videos[0], context, now).score - currentVideoRelevance(a.videos[0], context, now).score
      || (Date.parse(b.videos[0].publishedAt) || 0) - (Date.parse(a.videos[0].publishedAt) || 0));
  const relevanceLabel = (video: YouTubeVideo) => {
    const say = currentVideoRelevance(video, context, now).say;
    return say ? text(`videos.relevant.${say.kind}`, { name: officialRelevanceName(say, { event: key => material.event(key)?.name, operator: names.operator, outfit: names.outfit }) }) : '';
  };
  const card = (video: YouTubeVideo) => <VideoCard key={video.videoId} v={video} relevanceLabel={relevanceLabel(video)} />;
  return <>
    <div className="youtube-topic-filters">
      {toolbarStart && <div className="youtube-toolbar-search">{toolbarStart}</div>}
      <div className="youtube-toolbar-select">
        <StyledSelect id={selectId} label={text('videos.category')} value={topic} onChange={setTopic} options={[
          { value: 'all', label: text('videos.allCount', { count: matches.length }) },
          ...groups.map(group => ({ value: group.value, label: text('videos.topicCount', { topic: text(`videos.topic.${group.value}`), count: group.videos.length }) })),
        ]} />
        <InfoPopover label={text('videos.howLabel')}>
          <p>{text('videos.how1')}</p>
          <p>{text('videos.how2')}</p>
        </InfoPopover>
      </div>
    </div>
    {afterToolbar}
    {!grouped && topic === 'all' ? <>
      <div className="video-grid youtube-topic-grid">
        {matches.slice(0, shown).map(card)}
      </div>
      <LoadOnScroll shown={Math.min(shown, matches.length)} total={matches.length} onMore={() => setPage({ topic, query, shown: shown + PAGE })} />
    </> : <div className="youtube-topic-list">
      {visibleGroups.map(group => {
        const limit = topic === 'all' ? PREVIEW : shown;
        return <section key={group.value} aria-label={text(`videos.topic.${group.value}`)}>
          <div className="youtube-topic-heading">
            <h3>{text('videos.topicCount', { topic: text(`videos.topic.${group.value}`), count: group.videos.length })}</h3>
            {topic === 'all' && group.videos.length > PREVIEW && <button className="ghost btn-sm" type="button" aria-label={text(`videos.viewAllLabel.${group.value}`)} onClick={() => { document.getElementById(selectId)?.focus(); setTopic(group.value); }}>{text('videos.viewAll', { count: group.videos.length })}</button>}
          </div>
          <div className="video-grid youtube-topic-grid">
            {group.videos.slice(0, limit).map(card)}
          </div>
          {topic !== 'all' && <LoadOnScroll shown={Math.min(shown, group.videos.length)} total={group.videos.length} onMore={() => setPage({ topic, query, shown: shown + PAGE })} />}
        </section>;
      })}
    </div>}
    {!visibleGroups.length && <p className="hint">{videos.length ? text('videos.noMatch') : text('videos.unavailable')}</p>}
  </>;
}
