import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import XButton from '@/components/ui/XButton';
import TransportIcon from './TransportIcons';
import { PlaylistOptions } from './SongPlaylistPicker';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/** A song's actions on a phone, where its row has room for its title, its heart and this one More
 *  button: every other action as a written item (Favourite is the row's heart, one press, so it
 *  is not listed here too). Library and Discover rows pass the three queue actions
 *  (onPlayNow, onQueueNext, onQueueLast); queue rows reorder and remove instead. The song playing
 *  (isActive) offers none of those -- left out rather than shown disabled. */
export default function SongActionsMenu({ song, isActive, canMoveUp, canMoveDown, onPlayNext, onMoveUp, onMoveDown, onRemove, onPlayNow, onQueueNext, onQueueLast, noAutoplay }: {
  song: { id: string; title: string }; isActive?: boolean;
  canMoveUp?: boolean; canMoveDown?: boolean;
  onPlayNext?: () => void; onMoveUp?: () => void; onMoveDown?: () => void; onRemove?: () => void;
  onPlayNow?: () => void; onQueueNext?: () => void; onQueueLast?: () => void;
  noAutoplay?: { on: boolean; toggle: () => void };
}) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { open, setOpen, close, buttonRef, menuRef, menuStyle } = useAnchoredPopover(320);
  const [section, setSection] = useState<'actions' | 'playlists' | 'reorder'>('actions');
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open && section !== 'playlists') closeRef.current?.focus({ preventScroll: true }); }, [open, section]);
  function dismiss() { close(); buttonRef.current?.focus({ preventScroll: true }); }
  function action(run: () => void) { run(); dismiss(); }
  return <>
    <button ref={buttonRef} type="button" className="ghost music-song-more" aria-label={text('menu.more', { title: song.title })}
      title={text('menu.moreShort')} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { setSection('actions'); setOpen(value => !value); }}>
      <TransportIcon name="more" />
    </button>
    {open && createPortal(<div id={id} ref={menuRef} className="music-song-playlists-popover music-song-actions-menu" style={menuStyle}
      role="dialog" aria-label={text(section === 'playlists' ? 'menu.addToPlaylists' : section === 'reorder' ? 'menu.reorderSong' : 'menu.label')}
      onBlur={event => { const next = event.relatedTarget as Node | null; if (next && !event.currentTarget.contains(next) && !buttonRef.current?.contains(next)) close(); }}>
      {section === 'playlists' ? <PlaylistOptions song={song} onClose={dismiss} onBack={() => setSection('actions')} /> : <>
        <div className="music-song-playlist-heading">
          {section === 'reorder' && <button type="button" className="ghost btn-icon btn-sm" aria-label={text('menu.back')} onClick={() => setSection('actions')}><TransportIcon name="back" /></button>}
          <b>{section === 'reorder' ? text('menu.reorderSong') : song.title}</b>
          <XButton ref={closeRef} label={text('menu.close')} onClick={dismiss} />
        </div>
        <div className="music-song-menu-options">
          {section === 'actions' ? <>
            {onPlayNow && !isActive && <button type="button" className="ghost" onClick={() => action(onPlayNow)}><TransportIcon name="play" />{text('action.playNow')}</button>}
            {onQueueNext && !isActive && <button type="button" className="ghost" onClick={() => action(onQueueNext)}><TransportIcon name="playNext" />{text('action.playNext')}</button>}
            {onQueueLast && !isActive && <button type="button" className="ghost" onClick={() => action(onQueueLast)}><TransportIcon name="addToQueue" />{text('action.addToQueue')}</button>}
            <button type="button" className="ghost" onClick={() => setSection('playlists')}><TransportIcon name="plus" />{text('menu.addToPlaylist')}<span aria-hidden="true">›</span></button>
            {noAutoplay && <button type="button" className="ghost" aria-pressed={noAutoplay.on} onClick={() => action(noAutoplay.toggle)}><TransportIcon name="noAutoplay" />{text(noAutoplay.on ? 'action.letAutoplay' : 'action.noAutoplay')}</button>}
            {onMoveUp && onMoveDown && onPlayNext && !isActive && <button type="button" className="ghost" onClick={() => setSection('reorder')}><TransportIcon name="reorder" />{text('menu.reorder')}<span aria-hidden="true">›</span></button>}
            {onRemove && !isActive && <button type="button" className="ghost" onClick={() => action(onRemove)}><TransportIcon name="trash" />{text('menu.remove')}</button>}
          </> : <>
            <button type="button" className="ghost" disabled={!canMoveUp} onClick={() => action(() => onMoveUp?.())}><TransportIcon name="up" />{text('menu.moveUp')}</button>
            <button type="button" className="ghost" disabled={!canMoveDown} onClick={() => action(() => onMoveDown?.())}><TransportIcon name="down" />{text('menu.moveDown')}</button>
            <button type="button" className="ghost" disabled={isActive} onClick={() => action(() => onPlayNext?.())}><TransportIcon name="next" />{text('action.playNext')}</button>
          </>}
        </div>
      </>}
    </div>, document.body)}
  </>;
}
