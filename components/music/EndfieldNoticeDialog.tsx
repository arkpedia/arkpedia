import { useState } from 'react';
import RecordDialog from '@/components/ui/RecordDialog';
import { setEndfieldNoticeDismissed } from '@/lib/music/endfieldNotice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

function localStore(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/**
 * The pop-up a touch screen shows when Endfield music is turned on, from any control that turns
 * it on: a checkbox beside Playlists or in the ⋯ menu, or Discover's or the Library's "Include
 * Endfield music" (lib/music/musicPlayerContext.tsx opens it). It only informs: closing it any
 * way leaves Endfield music on. "Don't show again" is kept in this browser as soon as it is
 * ticked (lib/music/endfieldNotice.ts), so it holds however the pop-up is then closed.
 */
export default function EndfieldNoticeDialog({ onClose }: { onClose: () => void }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const [hide, setHide] = useState(false);
  return (
    <RecordDialog label={text('endfieldNotice.title')} onClose={onClose} className="music-endfield-dialog">
      <h2 className="section-title">{text('endfieldNotice.title')}</h2>
      <p>{text('endfieldNotice.text')}</p>
      <div className="music-endfield-dialog-actions">
        <label className="check"><input type="checkbox" checked={hide}
          onChange={event => { setHide(event.target.checked); setEndfieldNoticeDismissed(localStore(), event.target.checked); }} />{text('endfieldNotice.hide')}</label>
        <button type="button" className="primary btn-sm" onClick={onClose}>{text('endfieldNotice.ok')}</button>
      </div>
    </RecordDialog>
  );
}
