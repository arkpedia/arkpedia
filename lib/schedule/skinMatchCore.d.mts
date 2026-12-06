import type { Skin } from '../skins/skinTypes';

export declare function normalizeEventName(s: string | null | undefined): string;
export declare function matchRank(eventName: string, release: string): number | null;
export declare function isNonShopReward(skin: Pick<Skin, 'howToObtain'>): boolean;
export declare function isNonEventReleaseName(release: string | null | undefined): boolean;
export declare function getSkinsForEvent<T extends Pick<Skin, 'release'>>(eventName: string, skins: T[], allEventNames: string[]): T[];
export declare function findSkinReleaseAmbiguities(eventNames: string[], skins: Pick<Skin, 'name' | 'release'>[]): string[];
export declare function findSkinReleaseHygieneIssues(eventNames: string[], skins: Pick<Skin, 'model' | 'name' | 'release' | 'howToObtain'>[]): string[];
