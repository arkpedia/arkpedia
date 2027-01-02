import type { StoryTitleGroups } from './officialStoryTitles';
export function validLanguageTitles(data:unknown, revision:string, language:string):data is {
  version:1; revision:string; language:string; groups:StoryTitleGroups;
};
