import MusicTransportBar from './MusicTransportBar';
import QueuePanel from './QueuePanel';

/** A direct queue link opens the floating bar too. Mount them together so
 * the popup can measure its trigger and return focus there when it closes. */
export default function PlayerControls({ onMusicPage, queueOpen }: { onMusicPage: boolean; queueOpen: boolean }) {
  return <>
    {!onMusicPage && <MusicTransportBar view="library" />}
    {queueOpen && <QueuePanel />}
  </>;
}
