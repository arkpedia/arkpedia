import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { GAME_PATHS } from '@/lib/minigames/catalogue';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { minimizeMusicPlayer, openMusicPlayer, playerIsVisible, usePlayerVisibility } from '@/lib/music/playerVisibility';
import MusicTransportBar from './MusicTransportBar';
import TransportIcon from './TransportIcons';
import QueuePanel from './QueuePanel';
import { isQueuePanelOpen, queuePanelHref } from '@/lib/music/queuePanelHref';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/** Where the persistent player stands on this route: on the Music pages, collapsed to its
    tile, left out (the music game), and whether its floating widget is drawn over the page.
    One answer for the player itself and for PageContent's clearance marker. */
export function useMusicPlayerPlacement() {
  const { isPlaying, starting, buffering, videoId } = useMusicPlayer();
  const mode = usePlayerVisibility();
  const router = useRouter();
  const onMusicPage = router.pathname === '/music' || router.pathname === '/music/discover';
  const active = Boolean(videoId) && (isPlaying || starting || buffering);
  const collapsed = !playerIsVisible(mode, onMusicPage, active);
  const excluded = router.pathname === GAME_PATHS.music;
  return { onMusicPage, mode, active, collapsed, excluded, floating: (!onMusicPage || collapsed) && !excluded };
}

/** Persistent audio host and entry point for the same transport used throughout Music. */
export default function MusicPlayer() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { ready, videoId, title, currentTrack, initializePlayer, containerRef } = useMusicPlayer();
  const router = useRouter();
  const { onMusicPage, mode, active, collapsed, excluded, floating } = useMusicPlayerPlacement();

  // Once playback exposes the player, pausing and navigating keep it visible.
  // A manual minimize overrides subsequent songs until the reader opens it again.
  useEffect(() => { if (active && mode === 'auto') openMusicPlayer(); }, [active, mode]);

  // Whether sound is coming out, on the root, so the playing song's row can show its level
  // bars moving (motion.css) without every row listening to the player.
  const { isPlaying } = useMusicPlayer();
  useEffect(() => {
    document.documentElement.toggleAttribute('data-music-playing', isPlaying);
    return () => document.documentElement.removeAttribute('data-music-playing');
  }, [isPlaying]);

  /** The song a screen reader hears has started, worded when shown. */
  const [announcement, setAnnouncement] = useState('');
  const announcedTrack = useRef<string | null>(null);
  useEffect(() => {
    if (!videoId) return;
    if (announcedTrack.current && announcedTrack.current !== videoId && !onMusicPage) setAnnouncement(currentTrack?.title || title);
    announcedTrack.current = videoId;
  }, [videoId, currentTrack?.title, title, onMusicPage]);

  const minimize = () => {
    if (isQueuePanelOpen(router)) void router.replace(queuePanelHref(router, false), undefined, { shallow: true, scroll: false }).then(() => minimizeMusicPlayer());
    else minimizeMusicPlayer();
  };

  return <div className={`music-player${collapsed ? ' collapsed' : ''}${onMusicPage && !collapsed ? ' music-player-offstage' : ''}`}
    data-music-widget={floating ? '' : undefined}
    style={excluded ? { display: 'none' } : undefined}
    onKeyDown={event => {
      if (onMusicPage || event.key !== 'Escape' || event.defaultPrevented || collapsed || isQueuePanelOpen(router) || (event.target as Element).closest('[role="dialog"]')) return;
      event.stopPropagation(); minimizeMusicPlayer();
    }}>
    <div ref={containerRef} className="music-hidden-frame" />
    <div className="visually-hidden" aria-live="polite">{announcement && text('player.nowPlaying', { title: announcement })}</div>
    {collapsed && <button type="button" className="btn-bare music-collapse-toggle" aria-label={text('player.expand')}
      onClick={() => {
        if (!ready) initializePlayer(false);
        openMusicPlayer();
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-music-minimize]')?.focus({ preventScroll: true }));
      }}><TransportIcon name="note" size={20} /></button>}
    {!onMusicPage && !excluded && <MusicTransportBar view="library" />}
    {!onMusicPage && !excluded && !collapsed && <button type="button" className="btn-bare music-floating-toggle" data-music-minimize aria-label={text('player.minimize')} title={text('player.minimize')} onClick={minimize}><TransportIcon name="down" size={20} /></button>}
    {!excluded && <QueuePanel />}
  </div>;
}
