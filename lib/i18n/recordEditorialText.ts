import { sourceHash, textKey } from './siteText';
import type { SiteMessage } from './catalogues';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';
import { offlineEventKey } from '../offline-events/drafts';
import type { CommunityEvent } from '@/lib/schedule/eventTypes';

export const RECORD_EDITORIAL_FILE = 'editorial-record-text.json';

const FEATURES = {
  'record-projects': 'Community project copy',
  'record-community-events': 'Community event display titles',
  'record-stage-guesser': 'Stage Guesser notes',
  'record-selectors': 'Selector ticket copy',
  'record-pack-notes': 'Editorial pack notes',
  'record-dps': 'DPS defense notes',
  'record-sponsors': 'Sponsor image descriptions',
  'record-techniques': 'Technique names and definitions',
  'record-story-map': 'Story map notes',
  'record-manga': 'Manga titles and blurbs',
  'record-support': 'Supporter tier names',
} as const;

export type RecordEditorialFeature = keyof typeof FEATURES;

export const RECORD_EDITORIAL_FEATURES = Object.entries(FEATURES).map(([feature, title]) => ({ feature, title }));

/** A record can be refreshed independently of a cached language pack. Include the exact
 * English source in the address, so the older copy cannot appear on a newer record. */
export function recordEditorialKey(feature: RecordEditorialFeature, id: string, field: string, english: string): string {
  return textKey(feature, `${field}.${sourceHash(id)}.${sourceHash(english)}`);
}

export function recordEditorialMessage(feature: RecordEditorialFeature, id: string, field: string, english?: string | null): SiteMessage[] {
  return english?.trim() ? [{ feature, key: recordEditorialKey(feature, id, field, english), english, hash: sourceHash(english) }] : [];
}

/** Use the record's established identity so an override changes display only. */
export const offlineEditorialId = (event: CommunityEvent) => `offline:${offlineEventKey(event)}`;
export const webEditorialId = (url: string) => `web:${url}`;
/** A story map label (data/story-map.json) has no id: its own words, trimmed, are its identity. */
export const storyMapLabelId = (text: string) => `label:${text.trim()}`;
export const packEditorialId = (name: string, source: string) => JSON.stringify([source, name]);

export function sponsorEditorialMessages(campaigns: readonly SponsorCampaign[]): SiteMessage[] {
  return campaigns.filter(campaign => campaign.status === 'active').flatMap(campaign =>
    [campaign.alt, campaign.mainArtwork?.alt, campaign.mobileArtwork?.alt].flatMap(alt =>
      recordEditorialMessage('record-sponsors', campaign.id, 'alt', alt)));
}
