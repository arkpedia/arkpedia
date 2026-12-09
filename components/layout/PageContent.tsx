import type { ReactNode } from 'react';
import { useMusicPlayerPlacement } from '@/components/music/MusicPlayer';

/** The page's wrapper, and the skip link's target: a plain focusable element rather than
    a <main>, because many pages render their own <main> inside it.

    It also carries the music player's clearance marker. The floating player is rendered
    after the page, so a rule keyed on the player itself (it was
    `body:has([data-music-widget]) main`) matched only once the streamed HTML reached the
    end of the document: until then every page's <main> lacked its 76px of bottom room,
    and a page bounded to the viewport (/operators/<name>) drew its workspace 84px taller,
    then shrank it, moving the artwork caption and outfit picker up under the reader. The
    marker opens before any page content, so the room is there from the first paint. */
export default function PageContent({ siteChrome, children }: { siteChrome: boolean; children: ReactNode }) {
  const { floating } = useMusicPlayerPlacement();
  return (
    <div id="page-content" tabIndex={-1} style={{ outline: 'none' }} data-music-clearance={siteChrome && floating ? '' : undefined}>
      {children}
    </div>
  );
}
