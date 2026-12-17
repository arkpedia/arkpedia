import { forwardRef } from 'react';
import { ContentImg, type ContentImgProps } from '@/components/content/ContentImage';
import { useContentUrl } from '@/lib/content/context';
import { SITE_EDITION } from '@/lib/edition/editions';

/* The Endfield site stages the pictures it shows beside its pages; the main app shows the page's
   data release's own, so a new operator's portrait is there before the app is deployed again. */
const STAGED = SITE_EDITION === 'endfield';

/** A picture of the edition, by its path in the image repository. */
const GameArt = forwardRef<HTMLImageElement, Omit<ContentImgProps, 'alreadyPinned'>>(function GameArt(props, ref) {
  return <ContentImg {...props} alreadyPinned={STAGED} ref={ref} />;
});
export default GameArt;

/** The same address, for a link to the picture or a stylesheet. */
export function useGameArt(): (path: string) => string {
  const pinned = useContentUrl();
  return STAGED ? path => path : pinned;
}
