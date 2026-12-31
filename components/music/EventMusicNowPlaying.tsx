import SongPlaylistPicker from './SongPlaylistPicker';
import TransportIcon from './TransportIcons';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { usePagePlayback } from '@/lib/music/pageAudioPlayback';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/** Page audio is visible here without taking over the personal player's controls or queue. */
export default function EventMusicNowPlaying() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const playback = usePagePlayback();
  const { favorites, toggleFavorite, queueSong } = useMusicPlayer();
  if (!playback) return null;
  const { id, title, status } = playback;
  const active = status === 'playing' || status === 'loading';
  const action = text(active ? 'eventMusic.pause' : 'eventMusic.play');
  const favourite = favorites.has(id);
  return <div className="music-widget-background" role="group" aria-label={text('eventMusic.label')}>
    <button type="button" className="ghost filter-chip btn-icon" onClick={active ? playback.pause : playback.play} aria-label={action} title={action}>
      <TransportIcon name={active ? 'pause' : 'play'} size={18} />
    </button>
    <div className="music-widget-text">
      <span className="music-widget-artist">{text('eventMusic.status', { status: text(`eventMusic.${playback.status}`) })}</span>
      <span className="music-widget-title" title={playback.title}>{playback.title}</span>
    </div>
    <button type="button" className="filter-chip btn-icon music-song-favorite" aria-label={text('row.favourite', { title })}
      aria-pressed={favourite} title={text(favourite ? 'action.unfavourite' : 'action.favourite')} onClick={() => toggleFavorite(id)}>
      <TransportIcon name="heart" size={18} />
    </button>
    <SongPlaylistPicker player song={{ id, title }} />
    <button type="button" className="ghost filter-chip btn-icon" title={text('action.addToQueue')}
      aria-label={text('row.addToQueue', { title })} onClick={() => void queueSong(id, 'last')}>
      <TransportIcon name="addToQueue" size={18} />
    </button>
  </div>;
}
