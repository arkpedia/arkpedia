import { fetchAsset } from '@/lib/assets/assetRetry';
import { useEffect, useMemo, useState } from 'react';
import { storyExtensionUrl, storyReaderUrl } from '@/lib/story/storyRelease';
import { storyChapterSnapshot, storyPeopleSnapshot } from './storySnapshot';
import { storyModuleTitle } from './storyModuleTitle';
import type { StoryPeople, StoryStats } from './nativeStory';

// A chapter and its text are separate downloads. Never fetch the global cast for a chapter dialog.
export function useSnapshot<T>(file?: string, attempt = 0) {
  return useSnapshotUrl<T>(file && storyReaderUrl(file), attempt);
}
function useSnapshotUrl<T>(url?: string, attempt = 0) {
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

/** Never let an extension replace an existing episode, People correction,
 * continuation, or another version of the chapter. */
export function extendStoryStats(stats: StoryStats, extra?: StoryStats | null): StoryStats {
  if (!extra || extra.revision !== stats.revision || extra.artRevision !== stats.artRevision ||
      extra.url !== stats.url || extra.title !== stats.title || !Array.isArray(extra.sections) ||
      extra.sections.some(row => stats.sections.some(original => original.index === row.index))) return stats;
  return { ...stats, minutes: stats.minutes + extra.minutes,
    sections: [...stats.sections, ...extra.sections].sort((a, b) => a.index - b.index) };
}

/** Undefined while loading. Null for unavailable scripts or older content releases. */
export function useStoryStats(id?: string) {
  const value = useSnapshot<StoryStats>(id && /^[a-z0-9_-]+$/i.test(id) && id !== 'people' ? id : undefined);
  const extra = useSnapshotUrl<StoryStats>(storyExtensionUrl(id));
  return useMemo(() => {
    if (!value || !id) return value;
    if (extra === undefined) return undefined;
    if (!Array.isArray(value.sections)) return null;
    const stats = extendStoryStats(storyChapterSnapshot(value, id), extra);
    const title = storyModuleTitle(id, stats.title);
    return title === stats.title ? stats : { ...stats, title };
  }, [value, id, extra]);
}
export function useStoryPeople(enabled = true, attempt = 0) {
  const value = useSnapshot<StoryPeople>(enabled ? 'people' : undefined, attempt);
  return useMemo(() => value ? Array.isArray(value.cast) && value.journeys
    ? storyPeopleSnapshot(value) : null : value, [value]);
}
