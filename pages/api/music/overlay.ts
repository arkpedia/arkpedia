import type { NextApiRequest, NextApiResponse } from 'next';
import { musicSessionRequest } from '@/lib/music/musicSessionRequest';
import { isOverlayKey, type OverlayState } from '@/lib/music/overlayProtocol';
import { overlayStore } from '@/lib/music/overlayStore';
import { isStoredTrackId } from '@/lib/music/trackId';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

function seconds(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 86400;
}

function validState(state: unknown): state is OverlayState | null {
  if (state === null) return true;
  if (typeof state !== 'object' || Object.keys(state).length !== 4) return false;
  const { id, playing, position, duration } = state as Partial<OverlayState>;
  return isStoredTrackId(id) && typeof playing === 'boolean' && seconds(position) && seconds(duration);
}

function validRequest(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const { action, reader, writer, state, sentAt } = body as Record<string, unknown>;
  const count = Object.keys(body).length;
  return action === 'start' && count === 1 ||
    action === 'read' && count === 2 && isOverlayKey(reader) ||
    action === 'stop' && count === 2 && isOverlayKey(writer) ||
    action === 'update' && count === 4 && isOverlayKey(writer) && validState(state) &&
      typeof sentAt === 'number' && Number.isSafeInteger(sentAt) && sentAt > 0;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  return musicSessionRequest(req, res, 'music-overlay', validRequest, async (db, now) => {
    const { action, reader, writer, state, sentAt } = req.body;
    const store = overlayStore(db, now);
    if (action === 'start') return res.json(await store.start());
    if (action === 'read') {
      const result = await store.read(reader);
      if (!result) return void res.status(404).end();
      return res.json(result);
    }
    if (action === 'stop') await store.stop(writer);
    else if (!await store.update(writer, state, sentAt)) return void res.status(404).end();
    return res.json({ ok: true });
  });
}
