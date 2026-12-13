import type { SiteTextState } from '@/lib/i18n/useSiteText';

// Use the same labels as the banner, stage and rerun controls. The story categories
// need distinct labels here, since the stage browser groups several kinds together.
const kindKeys = new Map([
  ['side story', 'events:kind.sideStory'],
  ['story collection', 'events:kind.storyCollection'],
  ['intermezzo', 'events:kind.intermezzo'],
  ['crossover', 'operators:limited.Crossover'],
  ['celebration', 'operators:limited.Celebration'],
  ['festival', 'operators:limited.Festival'],
  ['carnival', 'operators:limited.Carnival'],
  ['rerun', 'events:video.run.rerun'],
  ['event', 'schedule:panel.event'],
  ['reclamation algorithm', 'stages:mode.reclamation'],
]);

/** Translate the breadcrumb alone. Preserve unknown tags and the original dash in composite tags. */
export function eventKindLabel(name: string, pack: SiteTextState['pack']): string | undefined {
  const tag = /^\[([^\]]+)\]/.exec(name)?.[1];
  if (!tag || !pack) return tag;
  return tag.split(/(\s+[-‐–—]\s+)/).map(part => {
    const key = kindKeys.get(part.toLowerCase());
    return (key && pack[key]) || part;
  }).join('');
}
