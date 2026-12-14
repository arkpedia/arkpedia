import { endfieldOnly } from '@/lib/music/edition';
import { readPrivacy, savePrivacy } from '@/lib/privacy/preferences';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import XButton from '@/components/ui/XButton';
import { minimizeMusicPlayer, usePlayerVisibility } from '@/lib/music/playerVisibility';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { youtubeWatchUrl } from '@/lib/music/trackId';
import { PlaylistOptions } from './SongPlaylistPicker';
import TransportIcon from './TransportIcons';
import { useCrossFadeTitle } from '@/lib/music/useCrossFadeTitle';
import DataSaverSetting from './DataSaverSetting';
import MusicGameSetting from './MusicGameSetting';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/** Extra player actions and settings that have no dedicated transport control.
 * Escape and Close return focus to More. */
export default function PlayerMoreMenu() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const visibility = usePlayerVisibility();
  const { videoId, title, currentTrack, pausePlayback, ready } = useMusicPlayer();
  const { open, setOpen, close, buttonRef, menuRef, menuStyle } = useAnchoredPopover(300);
  const [section, setSection] = useState<'player' | 'playlists'>('player');
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open && section === 'player') closeRef.current?.focus({ preventScroll: true }); }, [open, section]);
  const { displayName: songTitle } = useCrossFadeTitle(currentTrack?.title || title || text('player.thisSong'), currentTrack?.altTitle);
  function dismiss() { close(); buttonRef.current?.focus({ preventScroll: true }); }
  return <>
    <button ref={buttonRef} type="button" className="ghost filter-chip music-player-more-btn" aria-label={text('more.label')} title={text('more.label')}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { setSection('player'); setOpen(value => !value); }}>
      <TransportIcon name="more" />
    </button>
    {open && createPortal(<div id={id} ref={menuRef} className="music-song-playlists-popover music-song-actions-menu" style={menuStyle}
      role="dialog" aria-label={text(section === 'playlists' ? 'menu.addToPlaylists' : 'more.dialog')}
      onBlur={event => { const next = event.relatedTarget as Node | null; if (next && !event.currentTarget.contains(next) && !buttonRef.current?.contains(next)) close(); }}>
      {section === 'playlists' ? <PlaylistOptions song={{ id: videoId, title: songTitle }} onClose={dismiss} onBack={() => setSection('player')} /> : <>
        <div className="music-song-playlist-heading">
          <b>{videoId ? songTitle : text('more.player')}</b>
          <XButton ref={closeRef} label={text('more.close')} onClick={dismiss} />
        </div>
        <div className="music-song-menu-options">
          <button type="button" className="ghost" disabled={!videoId} onClick={() => setSection('playlists')}>
            <TransportIcon name="plus" />{text('menu.addToPlaylist')}<span aria-hidden="true">›</span>
          </button>
          {videoId && youtubeWatchUrl(videoId) && <a href={youtubeWatchUrl(videoId)!} target="_blank" rel="noreferrer" className="ghost music-player-more-link" onClick={() => close()}>
            <TransportIcon name="youtube" />{text('more.youtube')}
          </a>}
          {endfieldOnly && ready && visibility !== 'minimized' && <button type="button" className="ghost" onClick={() => {
            pausePlayback(); dismiss(); minimizeMusicPlayer();
          }}><TransportIcon name="down" />{text('more.hideVideo')}</button>}
          {endfieldOnly && readPrivacy().externalMedia && <button type="button" className="ghost" onClick={() => {
            dismiss();
            savePrivacy({ ...readPrivacy(), externalMedia: false }, false, true);
          }}>{text('more.disableYouTube')}</button>}
          {!endfieldOnly && <div className="music-settings">
            <DataSaverSetting />
            <MusicGameSetting />
          </div>}
        </div>
      </>}
    </div>, document.body)}
  </>;
}
