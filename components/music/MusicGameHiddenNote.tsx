import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/**
 * What an empty list says when the game choice (MusicGameChoice) is what emptied it: a search, an
 * album or a saved playlist whose songs are all the other game's. The site search's Endfield rows
 * lead here with no game in the address, so a reader on Arknights only would otherwise meet a
 * bare "No songs match". `hidden` is how many songs the choice left out; with none, or with both
 * games chosen, the caller's own empty note stands.
 */
export default function MusicGameHiddenNote({ hidden }: { hidden: number }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { games, setGames } = useMusicPlayer();
  if (games === 'all' || hidden <= 0) return null;
  return <p className="hint" role="status" data-music-game-hidden="">
    {text(games === 'arknights' ? 'games.hiddenEndfield' : 'games.hiddenArknights', { count: hidden })}{' '}
    <button type="button" className="ghost btn-sm" onClick={() => setGames('all')}>{text('games.showAll')}</button>
  </p>;
}
