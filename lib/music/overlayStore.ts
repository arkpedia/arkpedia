import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { D1Database } from '@cloudflare/workers-types';
import { OVERLAY_STALE_MS, type OverlayState } from './overlayProtocol';

const LINK_LIFETIME = 30 * 24 * 60 * 60_000;
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const token = () => randomBytes(32).toString('hex');
type Row = { snapshot: string | null; updated_at: number };

// Only next dev and loopback browser tests lack D1. Cap this ephemeral store
// and keep reader and writer credentials out of both storage backends.
type LocalLinks = Map<string, Row & { reader: string; sentAt: number }>;
const devKey = Symbol.for('arkpedia.music-overlay.dev.v1');
const scope = globalThis as typeof globalThis & { [devKey]?: LocalLinks };
// Next dev can reload this module when a viewer first opens the overlay.
// Keep its player alive across recompiles, but isolate ordinary test modules.
const local: LocalLinks = process.env.NODE_ENV === 'development'
  ? (scope[devKey] ??= new Map())
  : new Map();

/** Stricter than the poll limits. Do not persist the network address or an
 * identifier that can be linked across creation windows. */
export async function allowOverlayCreation(db: D1Database, ip: string, secret: string, now: number) {
  const windowMs = 10 * 60_000;
  const expires = (Math.floor(now / windowMs) + 1) * windowMs;
  const bucket = createHmac('sha256', secret).update(`music-overlay:${expires}:${ip}`).digest('hex');
  const [, result] = await db.batch([
    db.prepare('DELETE FROM music_overlay_limits WHERE bucket IN (SELECT bucket FROM music_overlay_limits WHERE expires_at <= ? LIMIT 16)').bind(now),
    db.prepare(`INSERT INTO music_overlay_limits (bucket, expires_at, attempts) VALUES (?, ?, 1)
      ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < 12 RETURNING attempts`).bind(bucket, expires),
  ]);
  return result.results.length > 0;
}

export function overlayStore(db: D1Database | null, now: number) {
  const cutoff = now - LINK_LIFETIME;
  return {
    async start() {
      const reader = token(), writer = token();
      if (db) {
        // Normal stops clear the snapshot immediately. Also scrub abandoned
        // snapshots in bounded batches when new links are created.
        await db.batch([
          db.prepare(`UPDATE music_overlay SET snapshot = NULL WHERE reader_hash IN (
            SELECT reader_hash FROM music_overlay WHERE snapshot IS NOT NULL AND updated_at <= ? LIMIT 16
          )`).bind(now - OVERLAY_STALE_MS),
          db.prepare('DELETE FROM music_overlay WHERE reader_hash IN (SELECT reader_hash FROM music_overlay WHERE updated_at <= ? LIMIT 16)').bind(cutoff),
          db.prepare('INSERT INTO music_overlay (reader_hash, writer_hash, updated_at) VALUES (?, ?, ?)').bind(hash(reader), hash(writer), now),
        ]);
      } else {
        for (const [key, row] of local) {
          if (row.updated_at <= cutoff) local.delete(key);
          else if (row.updated_at <= now - OVERLAY_STALE_MS) row.snapshot = null;
        }
        if (local.size >= 256) throw Error('Local overlay capacity reached');
        local.set(hash(writer), { reader: hash(reader), updated_at: now, sentAt: 0, snapshot: null });
      }
      return { reader, writer };
    },

    async read(reader: string) {
      const key = hash(reader);
      const row = db
        ? await db.prepare('SELECT snapshot, updated_at FROM music_overlay WHERE reader_hash = ?').bind(key).first<Row>()
        : Array.from(local.values()).find(entry => entry.reader === key);
      if (!row || row.updated_at <= cutoff) return null;
      const ageMs = Math.max(0, now - row.updated_at);
      const state: OverlayState | null = ageMs < OVERLAY_STALE_MS && row.snapshot ? JSON.parse(row.snapshot) : null;
      return { state, ageMs };
    },

    // sentAt orders events from this player only. The server clock alone
    // controls the displayed age and expiry, even if a client clock drifts.
    async update(writer: string, state: OverlayState | null, sentAt: number) {
      const key = hash(writer);
      const snapshot = state === null ? null : JSON.stringify(state);
      if (db) {
        const changed = await db.prepare(`UPDATE music_overlay SET snapshot = ?, updated_at = ?, sent_at = ?
          WHERE writer_hash = ? AND updated_at > ? AND sent_at < ? RETURNING 1`)
          .bind(snapshot, now, sentAt, key, cutoff, sentAt).first();
        // An out-of-order heartbeat must neither replace a newer pause nor
        // convince the client the creator needs a new URL.
        return !!changed || !!await db.prepare('SELECT 1 FROM music_overlay WHERE writer_hash = ? AND updated_at > ?')
          .bind(key, cutoff).first();
      }
      const row = local.get(key);
      if (!row || row.updated_at <= cutoff) return false;
      if (row.sentAt < sentAt) Object.assign(row, { snapshot, updated_at: now, sentAt });
      return true;
    },

    async stop(writer: string) {
      const key = hash(writer);
      if (db) await db.prepare('DELETE FROM music_overlay WHERE writer_hash = ?').bind(key).run();
      else local.delete(key);
    },
  };
}
