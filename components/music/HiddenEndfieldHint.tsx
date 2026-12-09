import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_TEXT } from '@/components/music/strings';

/**
 * What a search found and the Endfield music setting hides (lib/music/songFilter.ts): how many
 * Endfield songs matched, and a button that turns the setting on. Discover and the Library show
 * it over their results, so a search for one of those songs (or for "endfield") never reads as
 * finding nothing.
 */
export default function HiddenEndfieldHint({ count, kind = 'song' }: { count: number; kind?: 'song' | 'album' | 'artist' }) {
  const text = useSiteText(MUSIC_TEXT);
  const { setIncludeEndfield } = useMusicPlayer();
  if (count <= 0) return null;
  return (
    <p className="hint music-hidden-endfield-hint" role="status">
      {text(`hiddenEndfield.${kind}`, { count })}{' '}
      <button type="button" className="ghost btn-sm" onClick={() => setIncludeEndfield(true)}>{text('hiddenEndfield.include')}</button>
    </p>
  );
}
