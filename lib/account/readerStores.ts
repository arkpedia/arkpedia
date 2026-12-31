import { storyFileSections } from '@/lib/story/storyProgress';
import { READER_BOOKMARKS_KEY } from '@/lib/story/readerBookmarks';
import { SETTINGS_KEY, parseSettings } from '@/lib/settings/siteSettings';

// Use one schema for the account snapshot, whole-player backup and Story
// transfer file, including validation and same-tab restore notifications.
export const readerStores = storyFileSections.map(({ key, label, event, parse }) => ({
  key, label, event, valid: (raw: string) => parse(raw) !== null,
}));

/** A snapshot from a tab that knows only about the old resume positions
 * cannot safely replace newer Story data, even inside the settings blob. */
export function needsStoryReader(data: Record<string, unknown>) {
  return readerStores.some(({ key }) => key !== READER_BOOKMARKS_KEY && Object.hasOwn(data, key))
    || !!parseSettings(data[SETTINGS_KEY]).values.storyAudio;
}
