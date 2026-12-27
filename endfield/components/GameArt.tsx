import { forwardRef } from 'react';
import { ContentImg, type ContentImgProps } from '@/components/content/ContentImage';
import { noticeArt } from '../lib/noticeArt';
import { useContentUrl } from '@/lib/content/context';
import { EDITION_URL, SITE_EDITION } from '@/lib/edition/editions';

/* The Endfield site stages the pictures it shows beside its pages; the main app shows the page's
   data release's own, so a new operator's portrait is there before the app is deployed again. */
const STAGED = SITE_EDITION === 'endfield';

/** A picture of the edition, by its path in the image repository. */
const GameArt = forwardRef<HTMLImageElement, Omit<ContentImgProps, 'alreadyPinned'>>(function GameArt(props, ref) {
  const live = typeof props.src === 'string' && props.src.startsWith('https:') && !!noticeArt(props.src);
  return <ContentImg {...props} alreadyPinned={STAGED || live} ref={ref} />;
});
export default GameArt;

/** The same address, for a link to the picture or a stylesheet. */
export function useGameArt(): (path: string) => string {
  const pinned = useContentUrl();
  return STAGED ? path => path : pinned;
}

/** The same picture for a share card, which needs a full address on the Endfield site. */
export const shareArt = (path: string) => STAGED ? new URL(path, EDITION_URL.endfield).href : path;
