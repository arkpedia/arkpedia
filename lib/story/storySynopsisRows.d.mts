import type { StoryLanguage } from './storyLanguages';
export type SynopsisFile = {
  version:1; revision:string; language:StoryLanguage; bucket:number;
  rows:Record<string,{ path:string; english:string; text:string }>;
};
export function synopsisBucket(id:string, language:StoryLanguage):number;
export function validSynopsisFile(data:unknown, revision:string, language:StoryLanguage, bucket:number):data is SynopsisFile;
