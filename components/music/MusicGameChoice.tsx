import { usePageEdition } from '@/lib/edition/pageEdition';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { MUSIC_GAMES, type MusicGames } from '@/lib/music/songFilter';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

/**
 * The game choice: All · Arknights · Endfield (lib/music/songFilter.ts). One player-wide rule, not
 * a view's filter: the queue, shuffle, autoplay, Play all, event music, the Library and Discover
 * all follow it (lib/music/musicPlayerContext.tsx setGames). Drawn in the Library's header beside
 * All songs / Favourites, at the top of Discover, under Playlists in the music pages' sidebar, and
 * in the player's ⋯ menu, so the corner player on any page reaches it. A pick-one row at its
 * content width (docs/development/ui-primitives.md rule 13). ?game= on the music pages sets it too
 * (components/music/MusicArrival.tsx).
 */
/* Nowhere on Arkpedia Endfield's pages, which list Endfield's songs (songFilter.ts listedGames). */
export default function MusicGameChoice({ className, onChosen, caption = false }: { className?: string; onChosen?: () => void; caption?: boolean }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { games, setGames } = useMusicPlayer();
  if (usePageEdition() === 'endfield') return null;
  // onChosen: the phone's music menu closes on a choice, as it does on a link.
  const control = <SegmentedControl<MusicGames> label={text('games.label')} value={games} onChange={value => { setGames(value); onChosen?.(); }} className={className}
    options={MUSIC_GAMES.map(value => ({ value, label: text(`games.${value}`) }))} />;
  // caption: where nothing beside the row says what "All" is (the sidebar under Playlists, the ⋯
  // menu under Data saver), its name is drawn above it. The group already has it as its name, so
  // the caption is not read twice.
  if (!caption) return control;
  return <div className="music-game-choice-field">
    <span className="music-game-choice-caption" aria-hidden="true">{text('games.label')}</span>
    {control}
  </div>;
}
