import Head from 'next/head';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { EDITION_URL } from '@/lib/edition/editions';
import { endfieldHandover, handoverPath, handoverUrl, type Handover } from '@/lib/music/musicHandover';
import { formatPlaylistFile, type MusicPlaylist } from '@/lib/music/musicPlaylists';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_HANDOVER_TEXT } from '@/components/music/handoverStrings';

/**
 * The Endfield site's /music and /music/discover since 2026-12-15: one Sound Archive holds both
 * games' music on www, and this site has no player. It has Endfield's own pages there
 * (www /endfield/music, in this site's header and colours), and those are where this leads. Every way into music here (the nav, the home
 * page's Music panel, the search's albums) still lands on these pages, which gather the lists this
 * site's player kept (lib/music/musicHandover.ts) and send the reader on with them, to the same
 * view, search, album or artist. Nothing here is deleted or marked
 * sent: the lists are frozen, and the next visit sends them again (www asks only once for the same
 * ones). Lists too large for an address are offered as a playlist file instead, which the Sound
 * Archive's Playlists imports. Without scripts, the page is the link.
 */
export default function MusicHandoverPage({ path }: { path: '/music' | '/music/discover' }) {
  const text = useSiteText(MUSIC_HANDOVER_TEXT);
  const [handover, setHandover] = useState<Handover | null>(null);
  // The static page's link, before this visit's address is read: the same page on www.
  const archive = new URL(handoverPath(path, ''), EDITION_URL.arknights).href;
  useEffect(() => {
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { /* Refused: nothing to carry, the link still leads on. */ }
    let next: Handover;
    try {
      // Lists over the playlist limits come back as files to offer (endfieldHandover).
      next = endfieldHandover(EDITION_URL.arknights, window.location.pathname, window.location.search, storage);
    } catch {
      next = handoverUrl(EDITION_URL.arknights, window.location.pathname, window.location.search, []);
    }
    setHandover(next);
    // Replace, not push: Back from the Sound Archive leads to the page before this one.
    if (next.kind === 'redirect') window.location.replace(next.url);
  }, []);
  return <>
    <Head><title>{`${text('handover.pageTitle')} | Endfield | Arkpedia`}</title></Head>
    <PageHeader eyebrow={text('handover.eyebrow')} title={text('handover.pageTitle')} />
    <main id="main">
      {handover?.kind === 'tooLarge' ? <p className="hint">{text('handover.tooLarge')}</p>
        : <p className="hint" role="status">{handover ? text('handover.moving') : '\u00a0'}</p>}
      <div className="error-page-links">
        {handover?.kind === 'tooLarge' && <button type="button" className="primary btn-sm" onClick={() => download(handover.files)}>{text('handover.download')}</button>}
        {handover && <a className="ghost" href={handover.url} data-music-handover-link="">{text('handover.open')}</a>}
        <noscript><a className="ghost" href={archive}>{text('handover.open')}</a></noscript>
      </div>
    </main>
  </>;
}

/** Each list set as a playlist file, as the Sound Archive's Playlists imports it: one file, or one
 *  per library when the two together are over the limits. */
function download(files: MusicPlaylist[][]) {
  const day = new Date().toISOString().slice(0, 10);
  files.forEach((lists, index) => {
    let body: string;
    try { body = formatPlaylistFile(lists); } catch { return; }
    const part = files.length > 1 ? `-${index + 1}` : '';
    downloadBlob(new Blob([body], { type: 'application/json' }), `arkpedia-endfield-playlists-${day}${part}.json`);
  });
}
