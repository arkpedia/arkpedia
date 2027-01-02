export type LoreKind = 'scene' | 'choice' | 'floor' | 'boss' | 'collectible' | 'ending' | 'route' | 'quest' | 'stage' |
  'item' | 'challenge' | 'dialogue' | 'other' | 'message' | 'guide';
export type LoreLine = { speaker?:string; text:string; instruction?:true } |
  { choices:{ label:string; conditional?:true; lines:LoreLine[] }[] };
export type LoreEntry = {
  id:string; title:string; text?:string; detail?:string;
  choices?:string[]; next?:string; entrance?:true;
  lines?:LoreLine[]; aliases?:string[];
};
export type LoreGroups = Partial<Record<LoreKind, LoreEntry[]>>;
export function validLore(id:string, groups:unknown):groups is LoreGroups;
export function validTutorials(data:unknown, revision:string, language:string):
  data is { chapters:Record<'act3fun'|'act4fun',LoreGroups> };
export type LoreRoute = { id:string; title:string; after:number; parts:string[] };
export function validLoreRoutes(id:string, groups:LoreGroups, routes:unknown):routes is LoreRoute[] | undefined;
