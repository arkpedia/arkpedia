import manifest from '../../.cache/story-supplement/aliases.json';
import { localReader, STORY_REVISION } from './storyPackage';
import type { Section, StoryChapters } from './storyChapters';

// Built only after checking both source paths, the complete English rows
// and all four translations. Keep old IDs in backups, URLs and favorites.
type Alias = [alternate:number, canonical:number, title:string];
const aliases = (!localReader && manifest.package === STORY_REVISION ? manifest.aliases : {}) as unknown as Record<string, Alias[]>;

export function storyAliases(id:string):readonly Alias[] {
  return Object.hasOwn(aliases, id) ? aliases[id] : [];
}

export function canonicalStoryPart(id:string, part:number) {
  return storyAliases(id).find(([alternate]) => alternate === part)?.[1] ?? part;
}

/** Sparse chapter lists can omit an episode. Never remove the only
 * available address of a pair or change the other numeric addresses. */
export function distinctStoryParts(id:string, sections:Section[]):Section[] {
  if (!storyAliases(id).length) return sections;
  return sections.filter(([part]) => {
    const canonical = canonicalStoryPart(id, part);
    return canonical === part || !sections.some(([index]) => canonical === index);
  });
}

export function distinctStoryChapters(chapters:StoryChapters):StoryChapters {
  if (!Object.keys(aliases).length) return chapters;
  const visible = { ...chapters };
  for (const id of Object.keys(aliases)) {
    if (Object.hasOwn(visible, id)) visible[id] = distinctStoryParts(id, visible[id]);
  }
  return visible;
}

export function distinctStorySections<T extends { index:number }>(id:string, sections:T[]):T[] {
  if (!storyAliases(id).length) return sections;
  return sections.filter(({ index }) => {
    const canonical = canonicalStoryPart(id, index);
    return canonical === index || !sections.some(row => canonical === row.index);
  });
}

export function isStoryPartRead(id:string, part:number, read?:readonly number[]) {
  if (!read?.length) return false;
  if (read.includes(part)) return true;
  const canonical = canonicalStoryPart(id, part);
  return storyAliases(id).some(([alternate, target]) =>
    target === canonical && (read.includes(target) || read.includes(alternate)));
}

/** Resume at the first displayed equivalent of a legacy address. */
export function listedStoryPart(id:string, part:number, visible:readonly number[]) {
  const canonical = canonicalStoryPart(id, part);
  return visible.includes(canonical) ? canonical : visible.includes(part) ? part : undefined;
}
