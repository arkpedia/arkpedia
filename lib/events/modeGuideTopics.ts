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

/** Only the gallery grid uses a smaller copy. Older releases carry X URLs. */
export function guideThumbnail(image: string) {
  if (image.startsWith('/content-art/mode-guides/')) return image.replace(/\.jpg$/, '-thumb.webp');
  return image.startsWith('https://pbs.twimg.com/media/')
    ? image.replace(/([?&])name=orig(?=&|$)/, '$1name=small')
    : image;
}
