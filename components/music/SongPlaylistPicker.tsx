import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import XButton from '@/components/ui/XButton';
import TransportIcon from './TransportIcons';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { MUSIC_FAVORITES_EVENT, musicFavoritesKey } from '@/lib/music/musicFavorites';
import { addSongToPlaylists, MUSIC_PLAYLISTS_EVENT, musicPlaylistsKey, readPlaylists, writePlaylists, isFavoritesPlaylistName, FAVORITES_PLAYLIST_ID, type MusicPlaylist } from '@/lib/music/musicPlaylists';
import { useNoticeText } from '@/components/community/notice';
import { noteOf, type PlayerNote } from './notice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';
import { PLAYER_LIBRARY } from '@/lib/music/edition';

type Song = { id: string; title: string };

/** `row`: a song row's icon action (components/music/SongRow.tsx), named and with the rows'
 *  hover/focus tooltip, so it reads apart from Add to queue; the player bar keeps its square +
 *  (`player`). */
export default function SongPlaylistPicker({ song, player = false, row = false }: { song: Song; player?: boolean; row?: boolean }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { open, setOpen, close, buttonRef, menuRef, menuStyle } = useAnchoredPopover(320);
  const id = useId();
  useEffect(() => { close(); }, [song.id, close]);
  function dismiss() {
    close();
    buttonRef.current?.focus({ preventScroll: true });
  }
  return <>
    <button ref={buttonRef} type="button" className={player ? "filter-chip music-playlist-add-btn" : row ? "ghost music-song-action" : "ghost"} disabled={!song.id} onClick={() => setOpen(value => !value)}
      aria-label={row ? text('picker.addTo', { title: song.title }) : text('picker.addSong', { title: song.title })} title={row ? undefined : text('menu.addToPlaylist')} data-tip={row ? text('menu.addToPlaylist') : undefined}
      aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}>
      <TransportIcon name="plus" size={18} />
    </button>
    {open && createPortal(<div id={id} ref={menuRef} role="dialog" aria-label={text('menu.addToPlaylists')}
      data-music-player-popover={player ? "" : undefined} className="music-song-playlists-popover" style={menuStyle}
      onBlur={event => {
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next) && !buttonRef.current?.contains(next)) close();
      }}>
      <PlaylistOptions song={song} onClose={dismiss} />
    </div>, document.body)}
  </>;
}

export function PlaylistOptions({ song, onClose, onBack }: { song: Song; onClose: () => void; onBack?: () => void }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { playingPlaylistId } = useMusicPlayer();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, []);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [selected, setSelected] = useState<string[]>(() => playingPlaylistId ? [playingPlaylistId] : []);
  const [name, setName] = useState('');
  const [note, setNote] = useState<PlayerNote | null>(null);
  const noteText = useNoticeText(MUSIC_PLAYER_TEXT);
  useEffect(() => {
    const read = () => { try { setPlaylists(readPlaylists(window.localStorage, PLAYER_LIBRARY)); } catch { setNote({ key: 'picker.couldNotLoad' }); } };
    const storage = (event: StorageEvent) => { if (event.key === musicPlaylistsKey(PLAYER_LIBRARY) || event.key === musicFavoritesKey(PLAYER_LIBRARY) || event.key === null) read(); };
    read();
    window.addEventListener(MUSIC_PLAYLISTS_EVENT, read);
    window.addEventListener(MUSIC_FAVORITES_EVENT, read);
    window.addEventListener('storage', storage);
    return () => { window.removeEventListener(MUSIC_PLAYLISTS_EVENT, read); window.removeEventListener(MUSIC_FAVORITES_EVENT, read); window.removeEventListener('storage', storage); };
  }, []);
  const pending = selected.filter(id => playlists.some(p => p.id === id && !p.tracks.includes(song.id)));
  function store(next: MusicPlaylist[]) {
    writePlaylists(window.localStorage, PLAYER_LIBRARY, next);
    window.dispatchEvent(new Event(MUSIC_FAVORITES_EVENT));
    window.dispatchEvent(new Event(MUSIC_PLAYLISTS_EVENT));
  }
  function add() {
    try {
      // Preserve edits made in other tabs while this picker was open.
      store(addSongToPlaylists(readPlaylists(window.localStorage, PLAYER_LIBRARY), pending, song.id));
      setSelected([]);
      setNote({ key: 'picker.addedTo', params: { count: pending.length } });
    } catch (error) { setNote(noteOf(error, 'picker.couldNotSave')); }
  }
  function create() {
    try {
      const title = name.trim();
      if (!title) { setNote({ key: 'playlists.enterName' }); return; }
      const latest = readPlaylists(window.localStorage, PLAYER_LIBRARY);
      if (isFavoritesPlaylistName(title) || latest.some(p => p.name === title)) { setNote({ key: 'playlists.differentName' }); return; }
      store([...latest, { id: crypto.randomUUID(), name: title, tracks: [song.id] }]);
      setName('');
      setNote({ key: 'picker.created', params: { name: title } });
    } catch (error) { setNote(noteOf(error, 'picker.couldNotSave')); }
  }
  return <>
    <div className="music-song-playlist-heading">
      {onBack && <button type="button" className="ghost btn-icon btn-sm" aria-label={text('menu.back')} onClick={onBack}><TransportIcon name="back" /></button>}
      <b>{text('menu.addToPlaylists')}</b>
      <XButton ref={closeRef} label={text('picker.close')} onClick={onClose} />
    </div>
    <p className="music-song-playlist-title">{song.title}</p>
    <div className="music-song-playlist-options">
      {playlists.length ? playlists.map(p => {
        const added = p.tracks.includes(song.id);
        return <label key={p.id} className="check music-song-playlist-option">
          <input type="checkbox" checked={added || selected.includes(p.id)} disabled={added} onChange={event => setSelected(ids => event.target.checked ? [...ids, p.id] : ids.filter(id => id !== p.id))} />
          <span>{p.id === FAVORITES_PLAYLIST_ID ? text('nav.favourites') : p.name}</span>
          {added && <small className="hint">{text('picker.added')}</small>}
        </label>;
      }) : <p className="hint">{text('picker.none')}</p>}
    </div>
    <div className="music-song-playlist-add">
      <button type="button" className="primary btn-sm" disabled={!pending.length} onClick={add}>{text('menu.addToPlaylists')}</button>
    </div>
    <form className="music-song-playlist-create" onSubmit={event => { event.preventDefault(); create(); }}>
      <input type="text" aria-label={text('playlists.newName')} placeholder={text('playlists.namePlaceholder')} maxLength={100} value={name} onChange={event => setName(event.target.value)} />
      <button type="submit" className="ghost btn-sm">{text('picker.create')}</button>
    </form>
    <p className="music-playlist-status hint" role="status">{noteText(note) || '\u00a0'}</p>
  </>;
}
