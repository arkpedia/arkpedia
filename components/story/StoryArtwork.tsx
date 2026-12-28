import type { ReactNode } from 'react';
import { ContentArtworkContext } from '@/lib/content/context';
import { storyArtwork } from '@/lib/story/storyRelease';

export function StoryArtwork({ children }: { children: ReactNode }) {
  return <ContentArtworkContext.Provider value={storyArtwork}>{children}</ContentArtworkContext.Provider>;
}
