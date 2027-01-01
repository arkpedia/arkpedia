import { sceneImage, type StoryLine } from './nativeStory';
import type { ReaderOptions } from './readerSettings';

/** Resolve each new still on the chosen route. A change of cast,
 * a moving camera or a colour matte doesn't need another illustration. */
export function scriptPictures(lines:StoryLine[], revision?:string) {
  let previous:string | undefined;
  return lines.map(({ frame }) => {
    if (!frame) return;
    const tiles = frame.panorama?.files;
    const file = tiles ? tiles[0] : frame.bg;
    const identity = tiles?.join('|') ?? file;
    const changed = previous !== identity;
    previous = identity;
    if (!changed || !file || /\/bg_(black|white)\.png$/i.test(file)) return;
    if (tiles?.some(tile => !sceneImage(revision, tile))) return;
    return sceneImage(revision, file);
  });
}

/** Long paragraphs and replies should start at their first readable line. */
export function currentLineInset(height:number, rowHeight:number, placement:ReaderOptions['currentLine']) {
  const space = Math.max(0, height - rowHeight);
  return placement === 'lineBottom' ? space : placement === 'lineMiddle' ? space / 2 : 0;
}

export function currentLineScroll(pane:HTMLElement, target:Element, placement:ReaderOptions['currentLine']) {
  // Keep a new still with its first line. On a short screen, a tall
  // translation or choice takes precedence over showing the illustration.
  const picture = target.previousElementSibling;
  const group = picture?.hasAttribute('data-script-picture') && target.parentElement?.getBoundingClientRect();
  const rect = group && group.height <= pane.clientHeight ? group : target.getBoundingClientRect();
  const inset = currentLineInset(pane.clientHeight, rect.height, placement);
  return Math.max(0, Math.round(pane.scrollTop + rect.top - pane.getBoundingClientRect().top - pane.clientTop - inset));
}
