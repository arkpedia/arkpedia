import { LANDSHIP_TEXT } from './strings';
import { useEffect, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { HOME_TEXT } from '@/components/home/strings';
import { useLiveTwitchStreams } from '@/lib/community/useLiveTwitchStreams';
import type { HomePanels } from '@/lib/home/useHomePanels';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { featuredChannelVideos } from '@/lib/music/youtubeDiscovery';
import s from './LobbyCommunity.module.css';

const loadDevStreams = (options: RequestInit) => fetch('/api/landship-twitch', options);

type Clip = { id: string; creator: string; title: string; image: string; url: string };
type SlotProps = { platform: 'YouTube' | 'Twitch'; clips: Clip[]; empty: string; browse?: () => void };

function Arrow() {
  return (
    <svg className={s.arrow} viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M4 24 23 5H7M23 5v16" />
    </svg>
  );
}

// Each side runs its own timer. Remember the creator by identity so a change
// in live viewer ranking doesn't replace a stream under the pointer.
function Slot({ platform, clips, empty, browse }: SlotProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [selected, select] = useState<string>();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const [broken, fail] = useState('');
  const index = Math.max(
    0,
    clips.findIndex(({ id }) => id === selected),
  );
  const clip = clips[index];
  const next = clips.length > 1 ? clips[(index + 1) % clips.length].id : undefined;
  const current = clip?.id;
  const live = platform === 'Twitch';
  const t = useSiteText(HOME_TEXT);
  const room = useSiteText(LANDSHIP_TEXT);

  useEffect(() => {
    if (current !== selected) select(current);
    if (!next || hovered || focused) return;
    const timer = window.setInterval(() => {
      // Only check at the six-second turn. The community monitor can be
      // outside the camera's view on a phone or while zoomed into the wall.
      const slot = ref.current;
      if (!slot || document.hidden || slot.closest('[inert]')) return;
      const box = slot.getBoundingClientRect();
      if (box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth) select(next);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [current, selected, next, hovered, focused]);

  const description = clip && [clip.creator, clip.title, platform].join(' · ');
  return (
    <div
      ref={ref}
      className={s.slot}
      data-feed={platform}
      onMouseEnter={() => hover(true)}
      onMouseLeave={() => hover(false)}
      onFocus={() => focus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focus(false);
      }}
    >
      {clip ? (
        <>
          <a href={clip.url} target="_blank" rel="noopener noreferrer" title={description} aria-label={description}>
            {clip.image && broken !== clip.image && (
              <ContentImg key={clip.image} src={clip.image} alt="" onError={() => fail(clip.image)} />
            )}
            <span className={s.creator}>{clip.creator}</span>
          </a>
          <button
            type="button"
            disabled={!browse}
            onClick={browse}
            className={live ? s.live : s.video}
            title={t(live ? 'community.moreTwitch' : 'community.moreVideos')}
            aria-label={t(live ? 'community.moreTwitch' : 'community.moreVideos')}
          >
            {room(live ? 'community.live' : 'community.video')}
          </button>
          {next && (
            <button
              type="button"
              className={s.next}
              aria-label={room(live ? 'community.nextStream' : 'community.nextVideo')}
              onClick={() => select(next)}
            >
              <svg viewBox="0 0 24 24" width="28" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="m9 4 8 8-8 8" />
              </svg>
            </button>
          )}
        </>
      ) : (
        <button type="button" className={s.feedStatus} disabled={!browse} onClick={browse}>
          <b>{platform}</b>
          {empty}
        </button>
      )}
    </div>
  );
}

export default function LobbyCommunity({ open, home }: { open: (href: string) => void; home: HomePanels }) {
  const t = useSiteText(HOME_TEXT);
  const room = useSiteText(LANDSHIP_TEXT);
  const { streams, loading, available } = useLiveTwitchStreams(
    'arknights',
    process.env.NODE_ENV === 'development' ? loadDevStreams : undefined,
  );
  const videos = featuredChannelVideos(home.videos, home.now, home.videoContext);
  const world = home.disclosed('/world');
  const event = home.earliestCommunityEvent;
  return (
    <div className={s.laptop} data-display="community">
      <div className={s.header}>
        <button type="button" disabled={!world} onClick={() => open('/world?section=youtube')}>
          {t('community.title')}
          {world && <Arrow />}
        </button>
        {world && event && (
          <button
            type="button"
            className={s.event}
            title={event.name}
            aria-label={room('community.event', { name: event.name })}
            onClick={() => open('/world?section=offline')}
          >
            <span>{room('community.events')}</span>
            <Arrow />
          </button>
        )}
      </div>
      <div className={s.media}>
        <Slot
          platform="YouTube"
          empty={room('community.noVideos')}
          browse={world ? () => open('/world?section=youtube') : undefined}
          clips={videos.map((v) => ({
            id: v.videoId,
            image: v.thumbnail,
            creator: v.channelLabel,
            title: v.title,
            url: v.url,
          }))}
        />
        <Slot
          platform="Twitch"
          empty={room(loading ? 'community.loading' : available ? 'community.empty' : 'community.unavailable')}
          browse={world ? () => open('/world?section=twitch') : undefined}
          clips={streams.map((v) => ({
            id: v.userLogin,
            image: v.thumbnailUrl,
            creator: v.displayName,
            title: v.title,
            url: v.url,
          }))}
        />
      </div>
      <button type="button" className={s.story} onClick={() => open('/story')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2ZM12 6v15" />
        </svg>
        {room('story')} <Arrow />
      </button>
    </div>
  );
}
