import { offlineEventKey, parseOfflineEvent, parseOfflineEventBatch, type OfflineEventDraft } from '@/lib/offline-events/drafts';

const seedEntries: OfflineEventDraft[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    revision: 1,
    publishedAt: null,
    event: {
      name: 'Rhodes Island Pop-Up Cafe Tokyo',
      country: 'Japan',
      lat: 35.6812,
      lng: 139.7671,
      startTime: '2027-02-14T10:00:00+09:00',
      endTime: '2027-02-28T20:00:00+09:00',
      url: 'https://example.com/arknights-tokyo-cafe',
      kind: 'collab',
    },
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    revision: 2,
    publishedAt: Date.parse('2026-12-01T12:00:00Z'),
    event: {
      name: 'Ambience Synesthesia Fan Meetup',
      country: 'United States',
      lat: 34.0407,
      lng: -118.2468,
      startTime: '2027-01-10T13:00:00-08:00',
      endTime: '2027-01-10T21:00:00-08:00',
      url: 'https://example.com/ambience-meetup-la',
      kind: 'fan',
    },
  },
];

export function offlineEventsDemo({ seeded = false }: { seeded?: boolean } = {}): typeof fetch {
  let entries: OfflineEventDraft[] = seeded
    ? seedEntries.map(entry => ({ ...entry, event: { ...entry.event } }))
    : [];
  return async (_input, init) => {
    if (init?.method !== 'POST') return Response.json({ entries });
    const command = JSON.parse(String(init.body));
    try {
      if (command.action === 'import') {
        const events = parseOfflineEventBatch(command.content);
        const keys = new Set(entries.map(entry => offlineEventKey(entry.event)));
        let added = 0;
        for (const event of events) {
          const key = offlineEventKey(event);
          if (keys.has(key)) continue;
          keys.add(key);
          entries.push({ id: crypto.randomUUID(), event, revision: 1, publishedAt: null });
          added++;
        }
        return Response.json({ entries, added, skipped: events.length - added });
      }
      const expectsPublished = command.action === 'update' || command.action === 'unpublish';
      const entry = entries.find(
        draft => draft.id === command.id && draft.revision === command.revision && (draft.publishedAt !== null) === expectsPublished,
      );
      if (!entry) return Response.json({ error: 'This event changed.' }, { status: 409 });
      if (command.action === 'save' || command.action === 'update') {
        const event = parseOfflineEvent(command.content);
        const key = offlineEventKey(event);
        if (entries.some(other => other !== entry && offlineEventKey(other.event) === key)) {
          return Response.json({ error: 'This event matches another entry.' }, { status: 409 });
        }
        entry.event = event;
      }
      if (command.action === 'publish') entry.publishedAt = Date.now();
      if (command.action === 'discard' || command.action === 'unpublish') {
        entries = entries.filter(draft => draft.id !== entry.id);
      } else {
        entry.revision++;
      }
      return Response.json({ entries, refreshed: true });
    } catch (error) {
      return Response.json({ error: (error as Error).message }, { status: 400 });
    }
  };
}
