export type WritingKind = 'news' | 'diaries' | 'commissions' | 'representatives' | 'logs' | 'landmarks' | 'encounters'
  | 'notices' | 'profiles' | 'solos' | 'locations' | 'possessions' | 'evidence' | 'reviews' | 'reports' | 'facilities'
  | 'orders' | 'firearms' | 'workshop' | 'recordings' | 'hidden' | 'squads' | 'fronts' | 'objectives' | 'incidents'
  | 'dispatches' | 'clues' | 'terminal';
export type WritingOption = { id: string; title: string; text: string; success?: string; failure?: string };
export type Writing = {
  id: string; text: string; title?: string; subtitle?: string; after?: string; condition?: string; prestige?: string;
  success?: string; failure?: string; outcome?: string; options?: WritingOption[];
  links?: { part: number; path: string; caption: string }[];
};
export type WritingGroups = Partial<Record<WritingKind, Writing[]>>;
export declare const writingSections: Record<string, Partial<Record<WritingKind, number>>>;
export declare function validWritingGroups(id: string, groups: unknown): groups is WritingGroups;
