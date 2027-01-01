import { fetchAsset } from '@/lib/assets/assetRetry';
import { useEffect, useMemo, useState } from 'react';
import { storyReaderUrl } from '@/lib/story/storyRelease';
import { storyChapterSnapshot, storyPeopleSnapshot } from './storySnapshot';
import type { StoryPeople, StoryStats } from './nativeStory';

// A chapter and its text are separate downloads. Never fetch the global cast for a chapter dialog.
export function useSnapshot<T>(file?: string, attempt = 0) {
  const url = file && storyReaderUrl(file);
  const [record, setRecord] = useState<{ url: string; value: T | null }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let current = true;
    fetchAsset(url, { signal: controller.signal, cache:attempt ? 'reload' : 'default' })
      .then(response => response.ok ? response.json() : null)
      .then(value => { if (current) setRecord({ url, value }); })
      .catch(() => { if (current) setRecord({ url, value: null }); })
      .finally(() => clearTimeout(timer));
    return () => { current = false; clearTimeout(timer); controller.abort(); };
  }, [url, attempt]);
  return !url ? null : record?.url === url ? record.value : undefined;
}

/** Undefined while loading. Null for unavailable scripts or older content releases. */
export function useStoryStats(id?: string) {
  const value = useSnapshot<StoryStats>(id && /^[a-z0-9_-]+$/i.test(id) && id !== 'people' ? id : undefined);
  return useMemo(() => value && id ? Array.isArray(value.sections)
    ? storyChapterSnapshot(value, id) : null : value, [value, id]);
}
export function useStoryPeople(enabled = true, attempt = 0) {
  const value = useSnapshot<StoryPeople>(enabled ? 'people' : undefined, attempt);
  return useMemo(() => value ? Array.isArray(value.cast) && value.journeys
    ? storyPeopleSnapshot(value) : null : value, [value]);
}
