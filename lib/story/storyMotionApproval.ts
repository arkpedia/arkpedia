import pin from '../../config/story-motion.json';
import type { StoryMotionInventory } from './storyMotion';
import manifest from './storyMotionManifest.json';

// Keep the media release independent of both the catalogue and page assets.
// A review candidate without a published, immutable asset revision is inert.
export const approvedStoryMotion = pin.revision ? {
  ...manifest, repository:pin.repository, assetRevision:pin.revision,
} as StoryMotionInventory : null;
