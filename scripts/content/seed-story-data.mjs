import fs from 'node:fs';
import path from 'node:path';
import { pullStorySupplement } from './pull-story-supplement.mjs';
import { pullStoryCatalogue } from './pull-story-catalogue.mjs';
import { pullStoryBattle } from './pull-story-battle.mjs';
import { pullStoryLore } from './pull-story-lore.mjs';
import { pullStoryRelated } from './pull-story-related.mjs';
import { pullStoryLanguageTitles } from './pull-story-language-titles.mjs';
import { pullStoryLanguageSynopses } from './pull-story-language-synopses.mjs';
import { pullStoryGuide } from './pull-story-guide.mjs';
import { pullStoryWritings } from './pull-story-writings.mjs';
import { pullStoryTutorials } from './pull-story-tutorials.mjs';
import { projectStoryStages } from './project-story-stages.mjs';

export const storyPins = {
  'story-supplement':pullStorySupplement,
  'story-catalogue-supplement':pullStoryCatalogue,
  'story-battle':pullStoryBattle,
  'story-lore':pullStoryLore,
  'story-related':pullStoryRelated,
  'story-guide':pullStoryGuide,
  'story-language-titles':pullStoryLanguageTitles,
  'story-language-synopses':pullStoryLanguageSynopses,
  'story-writings':pullStoryWritings,
  'story-tutorials':pullStoryTutorials,
};

/** Hydration, normal builds and local review share one projection path.
 * A disposable hydration checkout can predate some of the pin files. */
export async function seedStoryData({ root = process.cwd(), fetchImpl = globalThis.fetch, availableOnly = false } = {}) {
  for (const [name, pull] of Object.entries(storyPins)) {
    if (availableOnly && !fs.existsSync(path.join(root, 'config', name + '.json'))) continue;
    await pull(root, fetchImpl);
  }
  projectStoryStages(root);
}
