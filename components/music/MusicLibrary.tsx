import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { FAVORITES_PLAYLIST_ID, MUSIC_PLAYLISTS_EVENT, readPlaylists } from '@/lib/music/musicPlaylists';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { useContentUrl } from '@/lib/content/context';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { createSongIndex } from '@/lib/music/songSearch';
import { gameSearchNames, listedGames, songAllowed } from '@/lib/music/songFilter';
import MusicGameChoice from './MusicGameChoice';
import MusicGameHiddenNote from './MusicGameHiddenNote';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SongRow from './SongRow';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_TEXT } from '@/components/music/strings';

// A search belongs to the library collection where the listener typed it.
function libraryScope(url: string) {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  return JSON.stringify([pathname, searchParams.get('view'), searchParams.get('scope'), searchParams.get('playlist')]);
}

/** Start at this row in the visible collection, or add it to the active queue. */
function LibraryRow({ song, play }: { song: MusicCatalogueSong; play: () => void }) {
  const { favorites, toggleFavorite, noAutoplay, toggleNoAutoplay, videoId, queued, queueSong } = useMusicPlayer();
  const playing = videoId === song.id;
  return <SongRow marker="music-library-row" song={{ id: song.id, title: song.title, altTitle: song.altTitle, artist: song.artist, album: song.album, cover: song.cover }}
    active={playing} queued={queued.has(song.id)} onPlay={play}
    actions={{
      playNow: play,
      playNext: playing ? undefined : () => void queueSong(song.id, 'next'),
      addToQueue: playing ? undefined : () => void queueSong(song.id, 'last'),
      favorite: { on: favorites.has(song.id), toggle: () => toggleFavorite(song.id) },
      noAutoplay: { on: noAutoplay.has(song.id), toggle: () => toggleNoAutoplay(song.id) },
      playlist: true,
    }} />;
}

/**
 * Every song in the release's catalogue, searchable, apart from the queue: browsing and searching
 * here never change what plays. Loaded the first time the Library is opened, then kept (the view
 * stays mounted, hidden, so its search and scroll survive a trip to the queue and back).
 */
export default function MusicLibrary({ shown }: { shown: boolean }) {
  const text = useSiteText(MUSIC_TEXT);
  const router = useRouter();
  const pageHref = useEditionHref();
  const contentUrl = useContentUrl();
  const { excludeCopyrighted, streamSafe, games: chosenGames, favorites, playPlaylist } = useMusicPlayer();
  const edition = usePageEdition();
  const [songs, setSongs] = useState<MusicCatalogueSong[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(50);
  const [search, setSearch] = useQueryState('q', '', libraryScope);
  const [playlists, setPlaylists] = useState<ReturnType<typeof readPlaylists>>([]);
  const playlistId = router.query.playlist;
  useEffect(() => {
    const refresh = () => { try { setPlaylists(readPlaylists(localStorage)); } catch { setPlaylists([]); } };
    refresh();
    window.addEventListener(MUSIC_PLAYLISTS_EVENT, refresh);
    return () => window.removeEventListener(MUSIC_PLAYLISTS_EVENT, refresh);
  }, [playlistId, favorites]);
  const playlist = playlists.find(item => item.id === playlistId);
  const scope = router.query.scope === 'favorites' ? 'favorites' : 'all';
  const games = listedGames(edition, chosenGames, Boolean(playlistId) || scope === 'favorites');
  function setScope(value: 'all' | 'favorites') {
    const query = { view: 'library', ...(value === 'favorites' ? { scope: 'favorites' } : {}) };
    void router.push({ pathname: pageHref('/music'), query }, undefined, { shallow: true, scroll: false });
  }
  const url = contentUrl(MUSIC_CATALOGUE_PATH);
  const [requested, setRequested] = useState(false);
  useEffect(() => { if (shown) setRequested(true); }, [shown]);
  useEffect(() => {
    if (!requested || songs) return;
    const controller = new AbortController();
    setError(false);
    loadMusicCatalogue(url, controller.signal).then(setSongs).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [requested, songs, url, attempt]);
  // Title, album (English and its own name) and artist, typo-tolerant, best match first
  // (lib/music/songSearch.ts); built once per catalogue, not per keystroke.
  // An Endfield song answers to the game's name too ("endfield"), under its title, album and artist.
  const index = useMemo(() => createSongIndex(songs ?? [], song => ({ ...song, extra: gameSearchNames(song.game) })), [songs]);
  // The reader's settings, the game choice among them, hide the same songs here as in the queue
  // (lib/music/songFilter.ts).
  const found = useMemo(() => index.search(search).filter(song => songAllowed({ excludeCopyrighted, games, streamSafe }, song)
    && (scope === 'all' || favorites.has(song.id))), [index, search, excludeCopyrighted, games, streamSafe, scope, favorites]);
  const matches = useMemo(() => {
    if (!playlistId) return found;
    const byId = new Map(found.map(song => [song.id, song]));
    return playlist?.tracks.flatMap(id => byId.get(id) ?? []) ?? [];
  }, [found, playlistId, playlist]);
  // The songs the game choice alone leaves out of an empty list (a search, Favourites or a saved
  // playlist): the list then says so, and offers both games.
  const hiddenByGame = useMemo(() => {
    // On Arkpedia Endfield the list is Endfield's, not a choice there is to undo.
    if (edition === 'endfield' || games === 'all' || matches.length) return 0;
    const inPlaylist = playlistId ? new Set(playlist?.tracks ?? []) : null;
    return index.search(search).filter(song => !songAllowed({ excludeCopyrighted, games, streamSafe }, song)
      && songAllowed({ excludeCopyrighted, games: 'all', streamSafe }, song)
      && (scope === 'all' || favorites.has(song.id)) && (!inPlaylist || inPlaylist.has(song.id))).length;
  }, [edition, games, matches.length, playlistId, playlist, index, search, excludeCopyrighted, streamSafe, scope, favorites]);
  const name = playlistId ? playlist?.name ?? 'Saved playlist' : scope === 'favorites' ? 'Favourites' : 'Library';
  // A site word is worded for the reader (and kept as a kind in the queue's source); a saved playlist's own name is not.
  const kind = playlistId ? (!playlist ? 'savedPlaylist' as const : playlist.id === FAVORITES_PLAYLIST_ID ? 'favourites' as const : undefined)
    : scope === 'favorites' ? 'favourites' as const : 'library' as const;
  const shownName = kind ? text(`source.${kind}`) : name;
  function play(id: string) {
    const params = new URLSearchParams({ view: 'library' });
    if (playlist) params.set('playlist', playlist.id);
    if (scope === 'favorites') params.set('scope', scope);
    if (search.trim()) params.set('q', search.trim());
    void playPlaylist(matches.map(song => song.id), { name: search.trim() ? name + ' · ' + search.trim() : name,
      ...(kind ? { kind } : {}), ...(kind && search.trim() ? { detail: search.trim() } : {}), href: '/music?' + params, playlistId: playlist?.id ?? (scope === 'favorites' ? FAVORITES_PLAYLIST_ID : undefined) }, id);
  }
  useEffect(() => { setVisible(50); }, [search, excludeCopyrighted, games, scope]);
  const total = songs ? songs.filter(song => songAllowed({ excludeCopyrighted, games, streamSafe }, song)
    && (scope === 'all' || favorites.has(song.id))).length : null;
  return <section className={'music-queue-panel music-library' + (playlistId ? ' music-saved-collection' : '')} aria-labelledby="music-library-heading">
    <div className="music-song-list-heading">
      <h2 className="section-title" id="music-library-heading">{shownName}{!playlistId && total !== null && <span className="music-heading-count"> · {text('library.count', { count: total })}</span>}</h2>
      <div className="music-library-choices">
        {playlistId ? <Link href={pageHref('/music?view=library')} shallow className="ghost btn-sm">{text('library.allSongs')}</Link> : <SegmentedControl label={text('library.scope')} value={scope} onChange={setScope}
          options={[{ value: 'all', label: text('library.allSongs') }, { value: 'favorites', label: text('source.favourites') }]} />}
        <MusicGameChoice />
      </div>
    </div>
    <SearchInput label={text('library.search')} name="library-search" placeholder={text('library.searchPlaceholder')} value={search} onChange={setSearch} />
    <div className="music-song-list music-all-songs-list" aria-label={text(scope === 'all' ? 'library.allSongs' : 'library.favouriteSongs')} data-library-list>
      {error ? <p className="hint" role="status">{text('library.loadFailed')} <button type="button" className="ghost btn-sm" onClick={() => setAttempt(n => n + 1)}>{text('library.retry')}</button></p>
        : !songs ? <p className="hint" role="status">{text('library.loading')}</p>
          : !matches.length ? hiddenByGame > 0 ? <MusicGameHiddenNote hidden={hiddenByGame} /> : <p className="hint">{text(playlistId && !playlist ? 'library.notSaved' : playlist && !playlist.tracks.length ? 'library.emptyPlaylist' : scope === 'favorites' && !search.trim() ? 'library.noFavourites' : 'library.noMatch')}</p> : null}
      {matches.slice(0, visible).map(song => <LibraryRow key={song.id} song={song} play={() => play(song.id)} />)}
      {shown && <LoadOnScroll shown={visible} total={matches.length} onMore={() => setVisible(n => n + 50)} />}
    </div>
  </section>;
}
