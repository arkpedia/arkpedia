import Head from 'next/head';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { EDITION_URL } from '@/lib/edition/editions';
import { collectEndfieldLists, handoverUrl, type Handover } from '@/lib/music/musicHandover';
import { formatPlaylistFile } from '@/lib/music/musicPlaylists';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_HANDOVER_TEXT } from '@/components/music/handoverStrings';

/** The Sound Archive on www, before this visit's address is read: the static page's link. */
const ARCHIVE = new URL('/music?game=endfield', EDITION_URL.arknights).href;

/**
 * The Endfield site's /music and /music/discover since 2026-12-15: one Sound Archive holds both
 * games' music on www, and this site has no player. Every way into music here (the nav, the home
 * page's Music panel, the search's albums) still lands on these pages, which gather the lists this
 * site's player kept (lib/music/musicHandover.ts) and send the reader on with them, to the same
 * view, search, album or artist, with the Endfield game choice. Nothing here is deleted or marked
 * sent: the lists are frozen, and the next visit sends them again (www asks only once for the same
 * ones). Lists too large for an address are offered as a playlist file instead, which the Sound
 * Archive's Playlists imports. Without scripts, the page is the link.
 */
export default function MusicHandoverPage() {
  const text = useSiteText(MUSIC_HANDOVER_TEXT);
  const [handover, setHandover] = useState<Handover | null>(null);
  useEffect(() => {
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { /* Refused: nothing to carry, the link still leads on. */ }
    let next: Handover;
    try {
      next = handoverUrl(EDITION_URL.arknights, window.location.pathname, window.location.search, storage ? collectEndfieldLists(storage) : []);
    } catch {
      next = handoverUrl(EDITION_URL.arknights, window.location.pathname, window.location.search, []);
    }
    setHandover(next);
    // Replace, not push: Back from the Sound Archive leads to the page before this one.
    if (next.kind === 'redirect') window.location.replace(next.url);
  }, []);
  return <>
    <Head><title>{`${text('handover.pageTitle')} | Endfield | Arkpedia`}</title></Head>
    <PageHeader eyebrow="Endfield // Sound Archive" title={text('handover.pageTitle')} />
    <main id="main">
      {handover?.kind === 'tooLarge' ? <p className="hint">{text('handover.tooLarge')}</p>
        : <p className="hint" role="status">{handover ? text('handover.moving') : '\u00a0'}</p>}
      <div className="error-page-links">
        {handover?.kind === 'tooLarge' && <button type="button" className="primary btn-sm" onClick={() => downloadBlob(new Blob([formatPlaylistFile(handover.lists)],
          { type: 'application/json' }), `arkpedia-endfield-playlists-${new Date().toISOString().slice(0, 10)}.json`)}>{text('handover.download')}</button>}
        {handover && <a className="ghost" href={handover.url} data-music-handover-link="">{text('handover.open')}</a>}
        <noscript><a className="ghost" href={ARCHIVE}>{text('handover.open')}</a></noscript>
      </div>
    </main>
  </>;
}
