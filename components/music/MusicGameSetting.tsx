import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import MusicSetting from './MusicSetting';

/**
 * The player's Endfield music setting (lib/music/musicPlayerContext.tsx, setIncludeEndfield): a
 * real checkbox and an ⓘ, drawn as Data saver is (components/music/MusicSetting.tsx). Under
 * Playlists in the music pages' sidebar (the menu on a phone), and in the player bar's ⋯ menu with Data saver, so the
 * corner player on any page reaches it too. Off until the reader turns it on; their choice is
 * kept in this browser (lib/music/songFilter.ts). On a touch screen, turning it on also opens
 * the player's pop-up about background play (components/music/EndfieldNoticeDialog.tsx).
 */
export default function MusicGameSetting() {
  const { includeEndfield, setIncludeEndfield } = useMusicPlayer();
  // What its ⓘ says (`setting.endfield.about`): Endfield's songs have only YouTube uploads
  // (scripts/sync/sync-endfield-albums.mjs), and a phone may not keep YouTube's player going
  // reliably when the page is hidden, where Monster Siren's files play on (lib/music/endfieldNotice.ts).
  return <MusicSetting setting="endfield" checked={includeEndfield} onChange={setIncludeEndfield} />;
}
