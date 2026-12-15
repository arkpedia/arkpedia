import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import RecordDialog from '@/components/ui/RecordDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { MUSIC_FAVORITES_EVENT, musicFavoritesKey } from '@/lib/music/musicFavorites';
import { formatPlaylistFile, MAX_PLAYLIST_BYTES, mergePlaylists, MUSIC_PLAYLISTS_EVENT, musicPlaylistsKey, readPlaylists, validatePlaylists, writePlaylists, initializeFavoritesPlaylist, FAVORITES_PLAYLIST_ID, isFavoritesPlaylistName, playlistHref, type MusicPlaylist } from '@/lib/music/musicPlaylists';
import { parseMusicData } from '@/lib/music/musicData';
import SongRow from './SongRow';
import TransportIcon from './TransportIcons';
import InfoPopover from '@/components/ui/InfoPopover';
import { useNoticeText } from '@/components/community/notice';
import { SaidError } from '@/lib/i18n/said';
import { noteOf, type MusicNote } from './notice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_TEXT } from '@/components/music/strings';
import { PLAYER_LIBRARY } from '@/lib/music/edition';

export default function MusicPlaylists({ songs, onClose }: { songs: { videoId: string; title: string }[]; onClose?: () => void }) {
  const text = useSiteText(MUSIC_TEXT);
  /** Favourites is kept under its English name; the reader's own playlists keep theirs. */
  const playlistName = (playlist: MusicPlaylist) => (playlist.id === FAVORITES_PLAYLIST_ID ? text('nav.favourites') : playlist.name);
  const player = useMusicPlayer();
  const [open, setOpen] = useState(false);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState<MusicNote | null>(null);
  const noteText = useNoticeText(MUSIC_TEXT);
  const [undo, setUndo] = useState<MusicPlaylist[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(50);
  const titles = new Map(songs.map(song => [song.videoId, song.title]));
  const tracks = new Map([...player.libraryTracks, ...player.queue].map(track => [track.id, track]));
  const trigger = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const read = () => { try { setPlaylists(readPlaylists(window.localStorage, PLAYER_LIBRARY)); } catch { setPlaylists([]); } };
    const storage = (e: StorageEvent) => { if (e.key === musicPlaylistsKey(PLAYER_LIBRARY) || e.key === musicFavoritesKey(PLAYER_LIBRARY) || e.key === null) read(); };
    try { initializeFavoritesPlaylist(window.localStorage, PLAYER_LIBRARY); window.dispatchEvent(new Event(MUSIC_FAVORITES_EVENT)); } catch { /* Read-only storage still shows the default list. */ }
    read();
    window.addEventListener(MUSIC_PLAYLISTS_EVENT, read);
    window.addEventListener(MUSIC_FAVORITES_EVENT, read);
    window.addEventListener('storage', storage);
    return () => { window.removeEventListener(MUSIC_PLAYLISTS_EVENT, read); window.removeEventListener(MUSIC_FAVORITES_EVENT, read); window.removeEventListener('storage', storage); };
  }, []);
  const chosen = playlists.find(p => p.id === selected) ?? playlists[0];
  const order = player.shuffle && player.shuffleOrder ? player.shuffleOrder.map(i => player.queue[i]).filter(Boolean) : player.queue;
  function store(next: MusicPlaylist[], message: MusicNote) {
    try {
      validatePlaylists(next);
    } catch (error) {
      setNote(noteOf(error, 'playlists.couldNotSave'));
      return false;
    }
    try {
      writePlaylists(window.localStorage, PLAYER_LIBRARY, next);
      window.dispatchEvent(new Event(MUSIC_FAVORITES_EVENT));
      setUndo(playlists);
      window.dispatchEvent(new Event(MUSIC_PLAYLISTS_EVENT));
      setNote(message);
      return true;
    } catch {
      setNote({ key: 'playlists.browserCouldNotSave' });
      return false;
    }
  }
  function create(favorites: boolean) {
    const ordered = order.map(t => t.id);
    const tracks = favorites ? [...new Set([...ordered, ...songs.map(s => s.videoId)])].filter(id => player.favorites.has(id)) : ordered;
    const title = name.trim();
    if (!title) { setNote({ key: 'playlists.enterName' }); return; }
    if (isFavoritesPlaylistName(title) || playlists.some(p => p.name === title)) { setNote({ key: 'playlists.differentName' }); return; }
    const next = { id: crypto.randomUUID(), name: title, tracks };
    if (store([...playlists, next], { key: 'playlists.savedNamed', params: { name: title } })) { setSelected(next.id); setName(''); }
  }
  function close() { setOpen(false); trigger.current?.focus(); onClose?.(); }
  async function importFile(input: File | undefined) {
    if (!input) return;
    setBusy(true);
    try {
      if (input.size > MAX_PLAYLIST_BYTES) throw new SaidError('tooLarge', 'Choose a playlist file smaller than 2 MB.');
      const imported = parseMusicData(await input.text());
      // Read again after the asynchronous file read so an import cannot overwrite a newer tab's save.
      const latest = readPlaylists(window.localStorage, PLAYER_LIBRARY);
      if (imported.favorites) {
        latest[0] = { ...latest[0], tracks: [...new Set([...latest[0].tracks, ...imported.favorites])] };
      }
      const merged = mergePlaylists(latest, imported.playlists, () => crypto.randomUUID());
      validatePlaylists(merged.playlists);
      if (!merged.added && !imported.favorites) setNote({ key: 'playlists.alreadySaved' });
      else store(merged.playlists, merged.added ? { key: 'playlists.imported', params: { count: merged.added } } : { key: 'playlists.importedFavourites' });
    } catch (error) { setNote(noteOf(error, 'playlists.unreadable')); }
    finally { setBusy(false); if (file.current) file.current.value = ''; }
  }
  async function play(all = false, selectedId?: string) {
    if (!all && !chosen) return;
    setBusy(true);
    try {
      const count = await player.playPlaylist(all ? null : chosen.tracks, all ? undefined : { name: chosen.name, ...(chosen.id === FAVORITES_PLAYLIST_ID ? { kind: 'favourites' as const } : {}), href: playlistHref(chosen.id), playlistId: chosen.id }, selectedId);
      setNote(!count ? { key: 'playlists.nothingPlayable' } : all ? { key: 'playlists.playingAll' }
        : { key: count < chosen.tracks.length ? 'playlists.playingSkipped' : 'playlists.playing', params: { name: playlistName(chosen) } });
    } catch { setNote({ key: 'playlists.catalogueFailed' }); }
    finally { setBusy(false); }
  }
  function exportFile(all: boolean) {
    const list = all ? playlists : chosen ? [chosen] : [];
    if (!list.length) return;
    downloadBlob(new Blob([formatPlaylistFile(list)], { type: 'application/json' }), `arkpedia-playlists-${new Date().toISOString().slice(0, 10)}.json`);
    setNote(all ? { key: 'playlists.exportedAll' } : { key: 'playlists.exported', params: { name: chosen ? playlistName(chosen) : '' } });
  }
  return <>
    <button ref={trigger} type="button" className="music-workspace-link" onClick={() => setOpen(true)}><TransportIcon name="list" />{text('playlists.open')}</button>
    <div className="music-playlist-shortcuts">
      {playlists.filter(playlist => playlist.id !== FAVORITES_PLAYLIST_ID).slice(0, 6).map(playlist => (
        <Link key={playlist.id} className="music-workspace-link" title={playlist.name} href={playlistHref(playlist.id)} scroll={false}>
          <TransportIcon name="note" /><span>{playlist.name}</span>
        </Link>
      ))}
    </div>
    {open && createPortal(<RecordDialog label={text('playlists.dialog')} onClose={close} className="music-playlists-dialog">
      <h2 className="section-title">{text('playlists.title')}</h2>
      <div className="music-playlists-toolbar">
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => file.current?.click()}>{text('playlists.import')}</button>
        <InfoPopover label={text('playlists.importAbout')}><p>{text('playlists.importHelp')}</p></InfoPopover>
        <button type="button" className="ghost btn-sm" disabled={!playlists.length || busy} onClick={() => exportFile(true)}>{text('playlists.exportAll')}</button>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void play(true)}>{text('playlists.playAll')}</button>
        {undo && <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => { const previous = undo; if (store(previous, { key: 'playlists.undone' })) setUndo(null); }}>{text('playlists.undo')}</button>}
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => void importFile(e.target.files?.[0])} />
      </div>
      <div className="music-playlists-toolbar">
        <input type="text" aria-label={text('playlists.newName')} placeholder={text('playlists.namePlaceholder')} maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <button type="button" className="ghost btn-sm" disabled={!order.length || busy} onClick={() => create(false)}>{text('playlists.saveQueue')}</button>
        <button type="button" className="ghost btn-sm" disabled={!songs.some(t => player.favorites.has(t.videoId)) && !order.some(t => player.favorites.has(t.id)) || busy} onClick={() => create(true)}>{text('playlists.saveFavorites')}</button>
      </div>
      {chosen ? <>
        <div className="music-playlists-toolbar">
          <StyledSelect label={text('playlists.saved')} value={chosen.id} options={playlists.map(p => ({ value: p.id, label: playlistName(p) }))} onChange={id => { setSelected(id); setVisible(50); }} />
          <button type="button" className="primary btn-sm" disabled={!chosen.tracks.length || busy} onClick={() => void play()}>{text('playlists.play')}</button>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => exportFile(false)}>{text('playlists.export')}</button>
          <button type="button" className="ghost btn-sm" disabled={!player.videoId || busy || chosen.tracks.includes(player.videoId)} onClick={() => store(playlists.map(p => p.id === chosen.id ? { ...p, tracks: [...p.tracks, player.videoId] } : p), { key: 'playlists.addedPlaying', params: { name: playlistName(chosen) } })}>{text('playlists.addPlaying')}</button>
          <button type="button" className="ghost btn-sm" disabled={busy || chosen.id === FAVORITES_PLAYLIST_ID} onClick={() => store(playlists.filter(p => p.id !== chosen.id), { key: 'playlists.removed', params: { name: playlistName(chosen) } })}>{text('playlists.delete')}</button>
        </div>
        <div className="music-playlist-tracks"><ol>
          {chosen.tracks.slice(0, visible).map(id => {
            const track = tracks.get(id);
            // The songs' one row (components/music/SongRow.tsx); a song the catalogue no longer
            // has keeps its place, named by its id, with nothing to play.
            return <li key={id}>{track
              ? <SongRow marker="music-playlist-row" song={track} active={player.videoId === id} queued={player.queued.has(id)} onPlay={() => void play(false, id)}
                actions={{
                  playNow: () => void play(false, id),
                  playNext: player.videoId === id ? undefined : () => void player.queueSong(id, 'next'),
                  addToQueue: player.videoId === id ? undefined : () => void player.queueSong(id, 'last'),
                  favorite: { on: player.favorites.has(id), toggle: () => player.toggleFavorite(id) },
                  playlist: true,
                }} />
              : <SongRow marker="music-playlist-row" song={{ id, title: titles.get(id) ?? text('playlists.unavailableSong', { id }) }} disabled />}</li>;
          })}
        </ol>
        <LoadOnScroll shown={visible} total={chosen.tracks.length} onMore={() => setVisible(n => n + 50)} /></div>
      </> : <p className="hint">{text('playlists.empty')}</p>}
      <p className="music-playlist-status hint" role="status">{noteText(note) || '\u00a0'}</p>
    </RecordDialog>, document.body)}
  </>;
}
