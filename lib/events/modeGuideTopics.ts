import type { ModeDetails } from './modeDetails';

/** Older records have source links only. Show every panel if the groups are incomplete. */
export function modeGuideTopics({ guides, panels }: ModeDetails) {
  if (!guides?.length || !panels?.length) return [];
  let start = 0;
  const topics = [];
  for (const { label, url, panelCount } of guides) {
    if (!panelCount || !Number.isInteger(panelCount) || panelCount < 1) return [];
    topics.push({ label, url, panels: panels.slice(start, start + panelCount) });
    start += panelCount;
  }
  return start === panels.length ? topics : [];
}

/** X serves smaller copies for the grid. The zoom viewer keeps the original URL. */
export function guideThumbnail(image: string) {
  return image.startsWith('https://pbs.twimg.com/media/')
    ? image.replace(/([?&])name=orig(?=&|$)/, '$1name=small')
    : image;
}
