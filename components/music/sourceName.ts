import type { MusicSource } from '@/lib/music/musicResume';
import type { SiteText } from '@/lib/i18n/useSiteText';
import type { MUSIC_PLAYER_TEXT } from './playerStrings';

/** The queue source's name in the reader's words: a site word is worded, a record name stays as it is. */
export function sourceName(source: MusicSource, text: SiteText<typeof MUSIC_PLAYER_TEXT.messages>): string {
  if (!source.kind) return source.name;
  if (source.kind === 'mostLiked') return text('source.mostLiked', { source: source.detail ?? '' });
  const name = text(`source.${source.kind}`);
  return source.detail ? text('source.withSearch', { name, search: source.detail }) : name;
}
