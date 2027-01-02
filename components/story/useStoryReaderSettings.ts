import { useEffect, useRef, useState } from 'react';
import { currentVisit } from '@/lib/story/storyTrail';
import { migrateLocalReplies } from '@/lib/story/storyReplies';
import { useReaderPreferences } from '@/lib/story/readerSettings';
import { useStoryLanguagePreference } from '@/lib/story/useStoryLanguagePreference';
import { useReaderFocus, useReaderFullscreen } from './StoryReaderTools';

/** The route swaps the section, retaining the current reading session. */
export function useStoryReaderSettings() {
  const preferences = useReaderPreferences();
  const language = useStoryLanguagePreference();
  useEffect(migrateLocalReplies, []);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(''), 5000);
    return () => clearTimeout(id);
  }, [note]);
  const focus = useReaderFocus((preferences.options?.focusBar ?? 'none') !== 'none');
  const fullscreen = useReaderFullscreen();
  // This ref lives on the reader page, beyond a single keyed section.
  // A copied #line-0 address carries no Continue intent.
  const continuation = useRef<string | undefined>(undefined);
  const { setClean } = focus;
  useEffect(() => {
    const saved = currentVisit()?.reader;
    if (saved) setClean(saved.clean);
  }, [setClean]);
  return { ...focus, ...fullscreen, ...preferences, language, note, setNote, continuation };
}
