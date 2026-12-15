import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import RecordDialog from '@/components/ui/RecordDialog';
import { useContentUrl } from '@/lib/content/context';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH } from '@/lib/music/musicCatalogue';
import {
  decodeHandover, handoverHash, handoverTaken, keepCatalogueSongs, readHandoverFragment, recordHandoverTaken,
} from '@/lib/music/musicHandover';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { planPlaylistImport, readPlaylists, savePlaylists, type MusicPlaylist } from '@/lib/music/musicPlaylists';
import { queuePanelHref } from '@/lib/music/queuePanelHref';
import { parseMusicGames } from '@/lib/music/songFilter';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_HANDOVER_TEXT } from '@/components/music/handoverStrings';

interface Offer { hash: string; lists: MusicPlaylist[]; playlists: number; favourites: number }

function localStore(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
const newId = () => crypto.randomUUID();

/**
 * What an address brings to the music pages (/music and /music/discover), read once as the page
 * arrives and then taken out of the address:
 *
 * - `?game=all|arknights|endfield` sets the reader's game choice (lib/music/songFilter.ts), which
 *   lives in storage from then on, so the address does not keep it (a link from the Endfield
 *   site's music pages carries `game=endfield`).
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
  const contentUrl = useContentUrl();
  const { setGames } = useMusicPlayer();
  const [offer, setOffer] = useState<Offer | null>(null);
  const read = useRef(false);

  useEffect(() => {
    if (!router.isReady || read.current) return;
    read.current = true;
    const encoded = readHandoverFragment(window.location.hash);
    if (encoded !== null) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    const game = parseMusicGames(router.query.game);
    if (game) setGames(game);
    // One rewrite of the address, from the live one: ?game= and the hand-over fragment out, any
    // other fragment (#music-lyrics) kept, and the old /music?view=queue mapped as MusicPage maps
    // it (which leaves an arrival with ?game= to this). Through the router too, so its asPath
    // forgets the fragment and nothing built from it puts the fragment back.
    if (router.query.game !== undefined || encoded !== null) {
      const { game: _game, ...query } = router.query;
      const hash = window.location.hash.slice(1);
      const href = router.pathname === '/music' && query.view === 'queue'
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
      const plan = planPlaylistImport(readPlaylists(storage), known, undefined, newId);
      if (plan.newPlaylists > 0 || plan.newFavourites > 0) {
        setOffer({ hash, lists: known, playlists: plan.newPlaylists, favourites: plan.newFavourites });
      }
    }).catch(() => { /* No catalogue: ask nothing and remember nothing; the next visit asks. */ });
  // Once, when the address can be read: the choice and the lists are the arrival's.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  if (!offer) return null;
  function add() {
    const storage = localStore();
    if (storage && offer) {
      try {
        // Read again: another tab may have saved since the question was asked.
        savePlaylists(storage, planPlaylistImport(readPlaylists(storage), offer.lists, undefined, newId).playlists);
        recordHandoverTaken(storage, offer.hash);
      } catch { /* Not saved: nothing remembered, so the next visit asks again. */ }
    }
    setOffer(null);
  }
  const question = offer.playlists && offer.favourites
    ? text('handover.askBoth', { playlists: offer.playlists, favourites: offer.favourites })
    : offer.playlists ? text('handover.askPlaylists', { count: offer.playlists }) : text('handover.askFavourites', { count: offer.favourites });
  return (
    <RecordDialog label={text('handover.title')} onClose={() => setOffer(null)} className="music-endfield-dialog music-handover-dialog">
      <h2 className="section-title">{text('handover.title')}</h2>
      <p>{question}</p>
      <p className="hint">{text('handover.about')}</p>
      <div className="music-endfield-dialog-actions">
        <button type="button" className="ghost btn-sm" onClick={() => setOffer(null)}>{text('handover.notNow')}</button>
        <button type="button" className="primary btn-sm" onClick={add}>{text('handover.add')}</button>
      </div>
    </RecordDialog>
  );
}
