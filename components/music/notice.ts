import type { Notice } from '@/components/community/notice';
import { SaidError } from '@/lib/i18n/said';
import type { PlaylistProblem } from '@/lib/music/musicPlaylists';
import type { MUSIC_TEXT } from './strings';

type MusicKey = keyof typeof MUSIC_TEXT.messages & string;

/** A line the playlist controls keep in state: one of the player's messages, worded when shown,
 *  or an error's own text as it came. */
export type MusicNote = Notice<MusicKey>;

/** A caught error as a note: a refused playlist by its kind (lib/music/musicPlaylists.ts), another
 *  error's text as it came, or the fallback. */
export function noteOf(error: unknown, fallback: MusicKey): MusicNote {
  if (error instanceof SaidError) return { key: `playlistError.${error.kind as PlaylistProblem}` };
  return error instanceof Error ? { text: error.message } : { key: fallback };
}
