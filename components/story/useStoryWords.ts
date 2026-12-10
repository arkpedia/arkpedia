import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { ChapterStatus } from '@/lib/story/storyProgress';
import { STORY_TEXT } from './strings';

/** The story catalogue, with how far a chapter is read worded ("Unread", "33% read", "Read"). */
export function useStoryWords() {
  const t = useSiteText(STORY_TEXT);
  return useMemo(() => ({
    t,
    progress: (status: ChapterStatus) => status.kind === 'partial' ? t('progress.partial', { percent: status.percent }) : t(`progress.${status.kind}`),
  }), [t]);
}
