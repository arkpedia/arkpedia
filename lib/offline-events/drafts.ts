import type { CommunityEvent } from '@/lib/schedule/eventTypes';

export interface OfflineEventDraft {
  id: string;
  revision: number;
  publishedAt: number | null;
  event: CommunityEvent;
}

const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;
const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

export function offlineEventKey(event: CommunityEvent) {
  return JSON.stringify([normalize(event.name), normalize(event.country), event.startTime.slice(0, 10)]);
}

export function mergeOfflineEvents(catalogue: CommunityEvent[], published: CommunityEvent[]) {
  const keys = new Set(catalogue.map(offlineEventKey));
  return [...catalogue, ...published.filter(event => !keys.has(offlineEventKey(event)))];
}

function exactInstant(value: unknown): value is string {
  if (typeof value !== 'string' || !zoned.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const day = new Date(value.slice(0, 10) + 'T00:00:00Z');
  return day.toISOString().slice(0, 10) === value.slice(0, 10) && Number(value.slice(11, 13)) < 24;
}

export function parseOfflineEvent(value: unknown): CommunityEvent {
  if (!value || typeof value !== 'object') throw Error('Enter an event record.');
  const { name, country, lat, lng, startTime, endTime, url, kind } = value as Partial<CommunityEvent>;
  if (typeof name !== 'string' || !name.trim() || name.length > 160 ||
      typeof country !== 'string' || !country.trim() || country.length > 60) {
    throw Error('Enter an event name and country.');
  }
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    throw Error('Enter valid coordinates for the map pin.');
  }
  if (!exactInstant(startTime) || !exactInstant(endTime) || Date.parse(endTime) <= Date.parse(startTime)) {
    throw Error('Enter start and end times with explicit UTC offsets. The event must end after it starts.');
  }
  const source = typeof url === 'string' && url.length <= 2048 ? URL.parse(url) : null;
  if (!source || source.protocol !== 'https:' || source.username || source.password) {
    throw Error('Enter an HTTPS source link without credentials.');
  }
  if (kind !== undefined && kind !== 'collab' && kind !== 'fan' && kind !== 'guest') {
    throw Error('Use collab, fan, or guest as the kind, or omit it.');
  }
  return { name: name.trim(), country: country.trim(), lat, lng, startTime, endTime, url: source.href, ...(kind && { kind }) };
}

export function parseOfflineEventBatch(value: unknown): CommunityEvent[] {
  if (!value || typeof value !== 'object' || !('events' in value) ||
      !Array.isArray(value.events) || value.events.length < 1 || value.events.length > 25) {
    throw Error('Paste a JSON object with 1–25 events.');
  }
  return value.events.map((event, index) => {
    try { return parseOfflineEvent(event); }
    catch (error) { throw Error(`Event ${index + 1}. ${(error as Error).message}`); }
  });
}
