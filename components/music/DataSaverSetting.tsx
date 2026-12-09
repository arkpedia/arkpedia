import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import MusicSetting from './MusicSetting';

/** The player's Data saver setting (lib/music/musicPlayerContext.tsx, setDataSaver), in the ⋯ menu:
 *  a checkbox and an ⓘ with what it changes (components/music/MusicSetting.tsx). */
export default function DataSaverSetting() {
  const { dataSaver, setDataSaver } = useMusicPlayer();
  return <MusicSetting setting="dataSaver" checked={dataSaver} onChange={setDataSaver} />;
}
