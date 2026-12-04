import { offlineEventKey, parseOfflineEvent, parseOfflineEventBatch, type OfflineEventDraft } from '@/lib/offline-events/drafts';

export function offlineEventsDemo(): typeof fetch {
  let entries: OfflineEventDraft[] = [];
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
      const entry = entries.find(draft => draft.id === command.id && draft.revision === command.revision
        && (draft.publishedAt !== null) === (command.action === 'update'));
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
      if (command.action === 'discard') entries = entries.filter(draft => draft.id !== entry.id);
      entry.revision++;
      return Response.json({ entries, refreshed: true });
    } catch (error) {
      return Response.json({ error: (error as Error).message }, { status: 400 });
    }
  };
}
