import { usePageEdition } from '@/lib/edition/pageEdition';
import { musicPage } from '@/lib/edition/routes';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import RecordDialog from '@/components/ui/RecordDialog';
import { useContentUrl } from '@/lib/content/context';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH } from '@/lib/music/musicCatalogue';
import {
  decodeHandover, handoverHash, handoverTaken, hasLists, keepCatalogueSongs, readHandoverFragment, recordHandoverTaken,
} from '@/lib/music/musicHandover';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { formatPlaylistFile, planPlaylistImport, readPlaylists, savePlaylists, type MusicPlaylist } from '@/lib/music/musicPlaylists';
import { queuePanelHref } from '@/lib/music/queuePanelHref';
import { parseMusicGames } from '@/lib/music/songFilter';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SaidError } from '@/lib/i18n/said';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useNoticeText } from '@/components/community/notice';
import { MUSIC_HANDOVER_TEXT } from '@/components/music/handoverStrings';
import { MUSIC_TEXT } from '@/components/music/strings';
import type { MusicNote } from '@/components/music/notice';

/** `overLimit`: the carried lists and the reader's own together go over the playlist limits
 *  (200 playlists, 50,000 songs), so they are offered as a file to import after making room. */
interface Offer { hash: string; lists: MusicPlaylist[]; playlists: number; favourites: number; overLimit: boolean }

function localStore(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
const newId = () => crypto.randomUUID();

/**
 * What an address brings to the music pages (/music and /music/discover), read once as the page
 * arrives and then taken out of the address:
 *
 * - `?game=all|arknights|endfield` sets the reader's game choice (lib/music/songFilter.ts), which
 *   lives in storage from then on, so the address does not keep it. Arkpedia Endfield's pages
 *   take it out of the address and leave the choice alone.
 * - `#music-handover=…`, the lists the Endfield site's music pages carry over
 *   (lib/music/musicHandover.ts). Untrusted: capped and parsed by the playlist import's parser, and
 *   only songs in the catalogue kept. If this browser took the same payload before, or it would
 *   add nothing, nothing is said. Otherwise the reader is asked; Add merges it as the playlist
 *   dialog's Import does and remembers the payload; Not now remembers nothing, so the next visit
 *   from the Endfield site asks again.
 *
 * The fragment is taken out of the address at once (history.replaceState, as the edition switch's
 * arrival is), before the catalogue loads, so a reload does not read it twice.
 */
export default function MusicArrival() {
  const text = useSiteText(MUSIC_HANDOVER_TEXT);
  const router = useRouter();
  const edition = usePageEdition();
  const contentUrl = useContentUrl();
  const { setGames } = useMusicPlayer();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [note, setNote] = useState<MusicNote | null>(null);
  const noteText = useNoticeText(MUSIC_TEXT);
  const read = useRef(false);

  useEffect(() => {
    if (!router.isReady || read.current) return;
    read.current = true;
    const encoded = readHandoverFragment(window.location.hash);
    if (encoded !== null) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    const game = parseMusicGames(router.query.game);
    // Arkpedia Endfield's pages list Endfield's songs without it (songFilter.ts listedGames).
    if (game && edition !== 'endfield') setGames(game);
    // One rewrite of the address, from the live one: ?game= and the hand-over fragment out, any
    // other fragment (#music-lyrics) kept, and the old /music?view=queue mapped as MusicPage maps
    // it (which leaves an arrival with ?game= to this). Through the router too, so its asPath
    // forgets the fragment and nothing built from it puts the fragment back.
    if (router.query.game !== undefined || encoded !== null) {
      const { game: _game, ...query } = router.query;
      const hash = window.location.hash.slice(1);
      const href = musicPage(router.pathname) === '/music' && query.view === 'queue'
        ? queuePanelHref({ pathname: router.pathname, query, asPath: router.asPath }, true, hash)
        : { pathname: router.pathname, query, ...(hash ? { hash } : {}) };
      void router.replace(href, undefined, { shallow: true, scroll: false });
    }
    if (encoded === null) return;
    const lists = decodeHandover(encoded);
    const hash = handoverHash(encoded);
    const storage = localStore();
    if (!lists || !storage || handoverTaken(storage, hash)) return;
    // Not cancelled on unmount: the question is the arrival's, and a development build's double
    // effect run must not lose it (the second run finds the address already read).
    loadMusicCatalogue(contentUrl(MUSIC_CATALOGUE_PATH)).then(songs => {
      const known = keepCatalogueSongs(lists, new Set(songs.map(song => song.id)));
      let plan;
      try {
        plan = planPlaylistImport(readPlaylists(storage), known, undefined, newId);
      } catch {
        // Over the limits with the reader's own: said, and offered as a file, never dropped unsaid.
        if (hasLists(known)) setOffer({ hash, lists: known, playlists: 0, favourites: 0, overLimit: true });
        return;
      }
      if (plan.newPlaylists > 0 || plan.newFavourites > 0) {
        setOffer({ hash, lists: known, playlists: plan.newPlaylists, favourites: plan.newFavourites, overLimit: false });
      }
    }, () => { /* No catalogue: ask nothing and remember nothing; the next visit asks. */ });
  // Once, when the address can be read: the choice and the lists are the arrival's.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  if (!offer) return null;
  function close() { setOffer(null); setNote(null); }
  function add() {
    const storage = localStore();
    if (!storage || !offer) { setNote({ key: 'playlists.browserCouldNotSave' }); return; }
    try {
      // Read again: another tab may have saved since the question was asked.
      savePlaylists(storage, planPlaylistImport(readPlaylists(storage), offer.lists, undefined, newId).playlists);
    } catch (error) {
      // Not saved, and nothing remembered: the dialog stays and says why (over the limits now,
      // offered as a file; or the browser refused), and the next visit asks again.
      if (error instanceof SaidError) setOffer({ ...offer, overLimit: true });
      else setNote({ key: 'playlists.browserCouldNotSave' });
      return;
    }
    recordHandoverTaken(storage, offer.hash);
    close();
  }
  function download() {
    if (offer) downloadBlob(new Blob([formatPlaylistFile(offer.lists)], { type: 'application/json' }), `arkpedia-endfield-playlists-${new Date().toISOString().slice(0, 10)}.json`);
  }
  const question = offer.playlists && offer.favourites
    ? text('handover.askBoth', { playlists: offer.playlists, favourites: offer.favourites })
    : offer.playlists ? text('handover.askPlaylists', { count: offer.playlists }) : text('handover.askFavourites', { count: offer.favourites });
  return (
    <RecordDialog label={text('handover.title')} onClose={close} className="music-endfield-dialog music-handover-dialog">
      <h2 className="section-title">{text('handover.title')}</h2>
      {offer.overLimit ? <p>{text('handover.overLimit')}</p> : <>
        <p>{question}</p>
        <p className="hint">{text('handover.about')}</p>
      </>}
      {note && <p className="hint" role="status">{noteText(note)}</p>}
      <div className="music-endfield-dialog-actions">
        <button type="button" className="ghost btn-sm" onClick={close}>{text(offer.overLimit ? 'handover.close' : 'handover.notNow')}</button>
        {offer.overLimit
          ? <button type="button" className="primary btn-sm" onClick={download}>{text('handover.download')}</button>
          : <button type="button" className="primary btn-sm" onClick={add}>{text('handover.add')}</button>}
      </div>
    </RecordDialog>
  );
}
