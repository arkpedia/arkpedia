import type { Notice } from '@/components/community/notice';
import { SaidError } from '@/lib/i18n/said';
import type { PlaylistProblem } from '@/lib/music/musicPlaylists';
import type { MUSIC_PLAYER_TEXT } from './playerStrings';
import type { MUSIC_TEXT } from './strings';

type MusicKey = keyof typeof MUSIC_TEXT.messages & string;
type PlaylistErrorKey = `playlistError.${PlaylistProblem}`;

/** A line the playlist controls keep in state: one of the music messages, worded when shown,
 *  or an error's own text as it came. */
export type MusicNote = Notice<MusicKey>;
/** The same, in a control the player carries on every page: one of the player's own messages
 *  (playerStrings.ts), since the page's are not loaded there. */
export type PlayerNote = Notice<keyof typeof MUSIC_PLAYER_TEXT.messages & string>;

/** A caught error as a note: a refused playlist by its kind (lib/music/musicPlaylists.ts), another
 *  error's text as it came, or the fallback. */
export function noteOf<F extends MusicKey>(error: unknown, fallback: F): Notice<PlaylistErrorKey | F> {
  if (error instanceof SaidError) return { key: `playlistError.${error.kind as PlaylistProblem}` };
  return error instanceof Error ? { text: error.message } : { key: fallback };
}
