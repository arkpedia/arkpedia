export type GuidePart = {
  path:string; oid:string; rows:{speaker:string; runs:string[]; instruction?:true}[];
};
export type StoryGuide = {
  version:1; revision:string; language:string;
  groups:Record<'first'|'after'|'restart'|'second',GuidePart[]>;
};
export function validGuide(data:unknown, revision:string, language:string):data is StoryGuide;
