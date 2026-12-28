import { formatChapterTime } from '@/lib/ui/formatSeconds';
import { requestExternalMedia } from '@/lib/privacy/preferences';
import { useEffect, useRef, useState } from 'react';
import Image from '@/components/content/ContentImage';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { packDay } from '@/lib/events/packDay';
import type { EventVideo, EventVideoRun } from '@/lib/events/eventVideos';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

/*
 * The event page's PVs tab: the event's official videos (data/event-videos.json), each a
 * thumbnail until the reader presses it. Only then is YouTube's player put in its place, so
 * opening the tab loads no player and plays nothing. One video plays at a time.
 *
 * The site's music player keeps its own YouTube player (lib/music/musicPlayerContext.tsx, which
 * owns window.YT and onYouTubeIframeAPIReady), so these are plain embeds and never load that
 * API. Pressing a video pauses a song that is playing, through the player's own pausePlayback, so
 * its controls say so; starting the song again pauses the video, by the embed's postMessage
 * command (enablejsapi=1). Neither ever starts the other.
 */

const EMBED_ORIGIN = 'https://www.youtube-nocookie.com';

function embedUrl(videoId: string, startSeconds?: number): string {
  const params = new URLSearchParams({ autoplay: '1', enablejsapi: '1', playsinline: '1', rel: '0', origin: window.location.origin });
  if (startSeconds) params.set('start', String(startSeconds));
  return `${EMBED_ORIGIN}/embed/${videoId}?${params}`;
}

function bilibiliEmbedUrl(bvid: string): string {
  return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&autoplay=0`;
}

function isBilibiliVideo(video: EventVideo): boolean {
  return video.platform === 'bilibili' || (!!video.bvid && video.platform !== 'youtube');
}

/** Prefer Global/EN videos when present; show CN PVs only when no Global PVs exist. */
export function visibleEventVideos<T extends EventVideo>(videos: readonly T[]): T[] {
  const hasGlobalImport = videos.some(video => !video.manuallyAdded && video.region !== 'CN');
  return hasGlobalImport ? videos.filter(video => video.manuallyAdded || video.region !== 'CN') : [...videos];
}

/** `run`: the page's own run. Where the list holds another run's videos too (a rerun's page lists
 *  its launch's trailer, PVs and EPs), each video says which run it was released for. */
export function EventVideos({ videos, run, className = '', large = false }: { videos: (EventVideo & { poster?: string })[]; run: EventVideoRun; className?: string; large?: boolean }) {
  const shown = visibleEventVideos(videos);
  const mixed = shown.some((video) => video.run && video.run !== run);
  const music = useMusicPlayer();
  const text = useSiteText(EVENT_TEXT);
  const locale = useSiteLocale();
  const [playing, setPlaying] = useState<string | null>(null);
  const [smallThumbnail, setSmallThumbnail] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const songOn = music.isPlaying || music.buffering;
  const songWasOn = useRef(songOn);
  useEffect(() => {
    // The song started again (its Play, a media key, the next track) while a video is up.
    if (songOn && !songWasOn.current && playing) {
      frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), EMBED_ORIGIN);
    }
    songWasOn.current = songOn;
  }, [songOn, playing]);

  function play(key: string) {
    requestExternalMedia(() => {
      if (music.isPlaying || music.buffering) music.pausePlayback();
      setPlaying(key);
    });
  }

  return (
    <div className={`event-videos ${className}`}>
      {shown.map((video) => {
        // A kind the page has no word for reads as a plain video, as the tab's list did.
        const label = Object.hasOwn(EVENT_TEXT.messages, `video.kind.${video.kind}`) ? text(`video.kind.${video.kind}`) : text('video.kind.video');
        const bilibili = isBilibiliVideo(video);
        const bvid = video.bvid ?? video.videoId;
        const key = bilibili ? `bili:${bvid}:${video.voice ?? ''}` : video.videoId;
        const watchUrl = video.url ?? (bilibili ? `https://www.bilibili.com/video/${encodeURIComponent(bvid)}` : `https://www.youtube.com/watch?v=${video.videoId}`);
        const voiceLabel = video.voice ? text(`video.voice.${video.voice}`) : null;
        return (
          <figure key={key} className="event-video">
            {/* One box for the picture and the player, 16:9 either way: pressing play changes no height. */}
            <div className="event-video-frame">
              {playing === key ? (
                bilibili ? (
                  <iframe
                    src={bilibiliEmbedUrl(bvid)}
                    title={video.title}
                    allow="fullscreen"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <iframe
                    ref={frameRef}
                    src={embedUrl(video.videoId, video.startSeconds)}
                    title={video.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                )
              ) : bilibili ? (
                <button type="button" className="btn-bare event-video-play event-video-play-bilibili" onClick={() => play(key)} aria-label={text('video.play', { title: video.title })}>
                  <span className="event-video-bili-placeholder" aria-hidden="true">
                    <span className="event-video-bili-source">{text('video.bilibili')}{voiceLabel ? ` · ${voiceLabel}` : ''}</span>
                    <span className="event-video-bili-bvid">{bvid}</span>
                  </span>
                  <span className="event-video-play-icon" aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="btn-bare event-video-play" onClick={() => play(key)} aria-label={text('video.play', { title: video.title })}>
                  <Image src={video.poster ?? `https://i.ytimg.com/vi/${video.videoId}/${large && smallThumbnail !== video.videoId ? 'maxresdefault' : 'hqdefault'}.jpg`}
                    onError={large && !video.poster ? () => setSmallThumbnail(video.videoId) : undefined}
                    alt="" fill sizes={large ? '100vw' : '(max-width: 700px) 100vw, 400px'} style={{ objectFit: 'cover' }} />
                  <span className="event-video-play-icon" aria-hidden="true" />
                </button>
              )}
            </div>
            {!large && <figcaption className="event-video-copy">
              <span className="event-video-meta">
                {label}
                {video.creator ? ` · ${video.creator}` : ''}
                {video.startSeconds ? ` · ${text('video.startsAt', { time: formatChapterTime(video.startSeconds) })}` : ''}
                {voiceLabel && <> · <span className={`event-video-voice event-video-voice-${video.voice}`}>{voiceLabel}</span></>}
                {video.region === 'CN' && !voiceLabel ? ` · ${text('video.cn')}` : ''}
                {mixed ? ` · ${text(`video.run.${video.run ?? run}`)}` : ''}
                {video.published ? ` · ${packDay(video.published, locale)}` : ''}
              </span>
              <a className="event-video-title" href={watchUrl} target="_blank" rel="noopener noreferrer">
                {video.title}{bilibili ? ' ↗' : ''}
              </a>
            </figcaption>}
          </figure>
        );
      })}
    </div>
  );
}
