// The pop-up a phone or tablet shows when the first Arknights: Endfield song starts playing:
// Endfield's songs play only from YouTube, whose player a phone may not keep going reliably once
// the screen locks or another app opens, where Arknights songs play on from Monster Siren's files.
// It can work (an iPhone played one on the lock screen, 2026-10-23), so the words say "may not work
// properly", not "stops". Not on a desktop, whose background tabs keep playing. The reader can tick
// "Don't show again", kept in this browser; otherwise it shows once a document
// (lib/music/musicPlayerContext.tsx). Until 2026-12-15 it came with turning "Include Endfield" on;
// both games' songs play by default since, so the song itself brings it up.

export const ENDFIELD_NOTICE_KEY = 'musicEndfieldNoticeDismissed';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether a song that just started shows the pop-up: an Endfield song (`game`, the catalogue
 *  row's), on a touch screen (`coarse`, the site's `(pointer: coarse)` check), unless the reader
 *  chose not to see it again. Storage that refuses to answer shows it: the reader's choice is lost,
 *  never the warning. */
export function shouldShowEndfieldNotice(storage: Storage | null | undefined, coarse: boolean, game: string | undefined): boolean {
  if (!coarse || game !== 'endfield') return false;
  try {
    return storage?.getItem(ENDFIELD_NOTICE_KEY) !== 'true';
  } catch {
    return true;
  }
}

export function setEndfieldNoticeDismissed(storage: Storage | null | undefined, dismissed: boolean): void {
  try {
    if (dismissed) storage?.setItem(ENDFIELD_NOTICE_KEY, 'true');
    else storage?.removeItem(ENDFIELD_NOTICE_KEY);
  } catch { /* refused: the pop-up shows again next time */ }
}
