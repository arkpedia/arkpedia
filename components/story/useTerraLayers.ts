import { useEffect, useMemo, useState } from 'react';
import { useSnapshot } from '@/lib/story/nativeStoryHooks';
import type { StoryPeople } from '@/lib/story/nativeStory';
import { terraAppearances, terraCountryMarks, terraLayerMarks, type LayerMark, type TerraStoryType } from '@/lib/story/terraLayers';
import { TERRA_BOOKMARKS_KEY, TERRA_BOOKMARKS_EVENT, parseTerraBookmarks } from '@/lib/story/terraBookmarks';

const LAYERS = 'arkpedia.terra.layers.v1';
export const types: TerraStoryType[] = ['main', 'side', 'intermezzi', 'vignette', 'manga', 'other'];
export type Layer = 'progress' | 'bookmark' | 'character' | 'type';
export const typeNames = {
  main: 'Main Theme', side: 'Side Stories', intermezzi: 'Intermezzi', vignette: 'Vignettes',
  manga: 'Manga', other: 'Other', mixed: 'Multiple story types',
};
const defaults = { progress: false, bookmark: false, character: false, type: false, person: '', types };
const inactive = {
  stories: new Map<string, LayerMark<TerraStoryType>>(),
  sites: new Map<string, LayerMark<TerraStoryType>>(),
  countries: new Map<string, LayerMark>(),
};
const empty = { stories: [] as string[], places: [] as string[] };
function strings(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(v => typeof v === 'string' && v.length < 180))] : [];
}
function readBookmarks() {
  return parseTerraBookmarks(localStorage.getItem(TERRA_BOOKMARKS_KEY)) ?? empty;
}
function readLayers() {
  const data = JSON.parse(sessionStorage.getItem(LAYERS) || '{}');
  const enabled = types.filter(t => strings(data?.types).includes(t));
  return {
    progress: data?.progress === true, bookmark: data?.bookmark === true,
    character: data?.character === true, type: data?.type === true,
    person: typeof data?.person === 'string' ? data.person : '',
    types: enabled.length ? enabled : types,
  };
}

type Inputs = Omit<Parameters<typeof terraLayerMarks>[0], 'appearances' | 'savedStories' | 'savedPlaces'>;
export function useTerraLayers({ nodes, extras, library, chapters }: Inputs) {
  const [saved, setSaved] = useState(empty);
  const [options, setOptions] = useState(defaults);
  const [temporary, setTemporary] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const sync = (e?: Event) => {
      if (e instanceof StorageEvent && e.key && e.key !== TERRA_BOOKMARKS_KEY) return;
      try { setSaved(readBookmarks()); setTemporary(false); } catch { setTemporary(true); }
    };
    sync();
    try { setOptions(readLayers()); } catch { /* Session storage may be disabled. */ }
    window.addEventListener('storage', sync);
    window.addEventListener(TERRA_BOOKMARKS_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(TERRA_BOOKMARKS_EVENT, sync);
    };
  }, []);
  const update = (patch: Partial<typeof defaults>) => {
    const next = { ...options, ...patch };
    setOptions(next);
    try { sessionStorage.setItem(LAYERS, JSON.stringify(next)); } catch { /* Keep this page usable. */ }
  };
  const save = (group: keyof typeof empty, id: string) => {
    let base = saved;
    if (!temporary) { try { base = readBookmarks(); } catch { /* Use current values. */ } }
    const ids = base[group];
    const added = !ids.includes(id);
    const next = { ...base, [group]: added ? [id, ...ids] : ids.filter(v => v !== id) };
    try {
      const raw = JSON.stringify(next);
      if (!parseTerraBookmarks(raw)) throw new Error('Invalid map bookmarks');
      localStorage.setItem(TERRA_BOOKMARKS_KEY, raw);
      window.dispatchEvent(new Event(TERRA_BOOKMARKS_EVENT));
    } catch { setTemporary(true); }
    setSaved(next);
    if (added && !options.bookmark) update({ bookmark: true });
  };
  const snapshot = useSnapshot<StoryPeople>(options.character ? 'people' : undefined, attempt);
  const people = snapshot && (!Array.isArray(snapshot.cast) || !snapshot.journeys) ? null : snapshot;
  const person = useMemo(() => options.person ? people?.cast.find(p =>
    p.id === options.person || p.id === people.redirects?.[options.person]) : undefined, [people, options.person]);
  const active = options.progress || options.bookmark || options.character || options.type;
  const reading = options.progress;
  const all = useMemo(() => {
    if (!active) return inactive;
    return terraLayerMarks({
      nodes, extras, library, chapters: reading ? chapters : { ...chapters, progress: undefined },
      savedStories: new Set(saved.stories), savedPlaces: new Set(saved.places),
      appearances: terraAppearances(people, options.person),
    });
  }, [active, nodes, extras, library, chapters, reading, saved, people, options.person]);
  const marks = useMemo(() => {
    const visible = (marks: ReadonlyMap<string, LayerMark<TerraStoryType>>) => {
      const result = new Map<string, LayerMark<TerraStoryType>>();
      for (const [id, m] of marks) {
        const mark: LayerMark<TerraStoryType> = {};
        if (options.progress && m.progress) mark.progress = m.progress;
        if (options.bookmark && m.bookmark) mark.bookmark = true;
        if (options.character && m.character) mark.character = true;
        if (options.type && m.type && options.types.includes(m.type)) mark.type = m.type;
        result.set(id, mark);
      }
      return result;
    };
    const describe = (mark?: LayerMark, region = false) => {
      if (!mark) return;
      const summary = [
        mark.progress === 'read' ? 'Read' : mark.progress && 'In progress',
        mark.bookmark && 'Bookmarked',
        mark.character && person && person.name + (region ? ' speaks in this region’s stories' : ' speaks in this story'),
        mark.type && typeNames[mark.type],
      ].filter(Boolean).join(' · ');
      return summary || undefined;
    };
    if (!active) return { ...inactive, describe };
    const stories = visible(all.stories), sites = visible(all.sites);
    return { stories, sites, countries: terraCountryMarks(sites, nodes), describe };
  }, [active, all, nodes, options, person]);
  return { active, options, update, clear: () => update(defaults), saved, save, people, person, temporary,
    retry: () => retry(n => n + 1), all, marks };
}
export type TerraLayerState = ReturnType<typeof useTerraLayers>;
