import manifest from '../../.cache/story-supplement/aliases.json';
import { localReader, STORY_REVISION } from './storyPackage';
import type { Section, StoryChapters } from './storyChapters';

// These exact part-zero placeholders point to chapter menus, not scripts.
// Other intro rows are readable and keep their original addresses.
const teasers = new Set([
  'main_10','main_11','main_12','act15side','act17side','act20side','act21side','act23side',
  'act25side','act27side','act29side','act31side','act35side','act37side','act38side',
  'act40side','act42side','act44side','act46side','act49side',
]);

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
  const teaser = teasers.has(id);
  if (!teaser && !storyAliases(id).length) return sections;
  return sections.filter(([part, code, name, tag]) => {
    if (teaser && part === 0 && !code && name === 'Intro' && tag === 'intro') return false;
    const canonical = canonicalStoryPart(id, part);
    return canonical === part || !sections.some(([index]) => canonical === index);
  });
}

export function distinctStoryChapters(chapters:StoryChapters):StoryChapters {
  const visible = { ...chapters };
  for (const id of [...Object.keys(aliases), ...teasers]) {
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
