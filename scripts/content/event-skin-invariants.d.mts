import type { Skin } from '../../lib/skins/skinTypes';

export interface EventSkinReleaseInput {
  skins: Pick<Skin, 'model' | 'name' | 'skinId' | 'release' | 'howToObtain'>[];
  events: { name: string; rewards?: unknown }[];
  eventStores?: { events?: Record<string, { stores?: { name?: string; items?: { type?: string; name?: string; id?: string }[] }[] }> } | null;
  eventRewards?: { events?: Record<string, { groups?: { title?: string; kind?: string; items?: { kind?: string; name?: string; id?: string }[] }[] }> } | null;
  confirmedWindows?: { entries?: { event: string; kind?: string; inventoryComplete?: boolean }[] } | null;
  scheduleEvents?: { name: string; linkedSkinNames?: string[] }[];
  eventPages?: Map<string, { path?: string; skins: Pick<Skin, 'model' | 'name'>[] }>;
}

export declare function findEventSkinReleaseIssues(input: EventSkinReleaseInput): string[];
export declare function assertEventSkinReleaseInvariants(input: EventSkinReleaseInput): void;
